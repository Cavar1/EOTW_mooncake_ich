/** 会话与提问业务逻辑：会话增删查、提问受理（审核 + 落库 + 拉起后台事务）与事务执行 */
import type { ChatPhase, ChatToolCall } from '../store/chatMessage.js'
import { env } from '../config/env.js'
import * as chatMessageStore from '../store/chatMessage.js'
import type { ChatMessageEntity, ChatMessageStatus } from '../store/chatMessage.js'
import * as chatSessionStore from '../store/chatSession.js'
import type { ChatSessionEntity, ChatSessionPage } from '../store/chatSession.js'
import { cacheDel, cacheKeys, rawSet } from '../store/redis.js'
import { isOnTopic } from './chatAudit.js'
import * as chatPromptService from './chatPrompt.js'
import { executeTool, toolDefinitions } from './chatTools.js'
import { BusinessError } from './errors.js'
import type { LlmMessage } from './llm.js'
import { streamRound } from './llm.js'

/** 默认会话标题 */
const DEFAULT_TITLE = '新会话'

/** 自动生成的标题最大字符数 */
const TITLE_MAX_CHARS = 20

/** 单次提问最大字符数 */
const MAX_QUESTION_CHARS = 2000

/** 单轮提问最多允许的工具往返轮次（防止无限循环） */
const MAX_TOOL_ROUNDS = 8

/** 用户视角的会话（不含用户 id） */
export interface ChatSessionView {
  id: number
  title: string
  createTime: Date
  updateTime: Date
}

/** 用户视角的消息（已过滤工具行与思维链） */
export interface ChatMessageView {
  id: number
  sessionId: number
  seq: number
  role: 'user' | 'assistant'
  content: string
  status: ChatMessageStatus
  createTime: Date
}

/** 会话详情 */
export interface ChatSessionDetailView {
  session: ChatSessionView
  messages: ChatMessageView[]
}

/** 提问受理结果 */
export interface AskResult {
  messageId: number
  sessionId: number
}

/** Redis 中进行的累积快照形状 */
export interface ChatSnapshot {
  content: string
  reasoning: string
  phase: ChatPhase
  status: ChatMessageStatus
}

/** 裁剪为前台形状 */
function toSessionView(session: ChatSessionEntity): ChatSessionView {
  return {
    id: session.id,
    title: session.title,
    createTime: session.createTime,
    updateTime: session.updateTime,
  }
}

/** 裁剪为前台消息（丢弃 tool 行与思维链 / 工具调用字段） */
function toMessageView(message: ChatMessageEntity): ChatMessageView {
  return {
    id: message.id,
    sessionId: message.sessionId,
    seq: message.seq,
    role: message.role === 'assistant' ? 'assistant' : 'user',
    content: message.content,
    status: message.status,
    createTime: message.createTime,
  }
}

/** 校验会话归属，不存在或不属于该用户均抛 404 */
async function assertOwnedSession(userId: number, sessionId: number): Promise<ChatSessionEntity> {
  const session = await chatSessionStore.findById(sessionId)
  if (!session || session.userId !== userId) {
    throw new BusinessError(404, '会话不存在')
  }
  return session
}

/** 分页查询我的会话 */
export async function pageSessions(
  userId: number,
  pageNo: number,
  pageSize: number,
): Promise<Omit<ChatSessionPage, 'list'> & { list: ChatSessionView[] }> {
  const page = await chatSessionStore.pageByUser(userId, pageNo, pageSize)
  return { ...page, list: page.list.map(toSessionView) }
}

/** 新建会话 */
export async function createSession(userId: number, title?: string): Promise<ChatSessionView> {
  const finalTitle = title?.trim() || DEFAULT_TITLE
  const id = await chatSessionStore.create(userId, finalTitle)
  const session = await chatSessionStore.findById(id)
  if (!session) {
    throw new Error(`chat session created but not found: ${id}`)
  }
  return toSessionView(session)
}

/** 读会话详情（含消息历史，过滤工具行） */
export async function getSessionDetail(
  userId: number,
  sessionId: number,
): Promise<ChatSessionDetailView> {
  const session = await assertOwnedSession(userId, sessionId)
  const messages = await chatMessageStore.listBySession(sessionId)
  return {
    session: toSessionView(session),
    messages: messages.filter((item) => item.role !== 'tool').map(toMessageView),
  }
}

/** 生成标题：取提问首行的前 TITLE_MAX_CHARS 个字符 */
function makeTitle(question: string): string {
  const firstLine = question.split('\n')[0]?.trim() ?? ''
  const chars = [...firstLine]
  return chars.length > TITLE_MAX_CHARS ? chars.slice(0, TITLE_MAX_CHARS).join('') : firstLine
}

/** 从数据库重建上下文（跳过工具行以外的流式占位消息与进行中的消息） */
async function buildContext(sessionId: number, excludeMessageId: number): Promise<LlmMessage[]> {
  const rows = await chatMessageStore.listBySession(sessionId)
  const messages: LlmMessage[] = []
  for (const row of rows) {
    if (row.id === excludeMessageId || row.status === 'streaming') {
      continue
    }
    if (row.role === 'user') {
      messages.push({ role: 'user', content: row.content })
      continue
    }
    if (row.role === 'assistant') {
      const toolCalls = row.toolCalls ?? []
      messages.push({
        role: 'assistant',
        content: row.content || null,
        reasoning_content: row.reasoning,
        tool_calls: toolCalls.length > 0 ? toolCalls : null,
      })
      continue
    }
    messages.push({
      role: 'tool',
      content: row.content,
      tool_call_id: row.toolCallId ?? '',
    })
  }
  return messages
}

/** 构造进行中快照并写入 Redis（失败由 rawSet 内部告警降级） */
async function writeSnapshot(messageId: number, snapshot: ChatSnapshot): Promise<void> {
  await rawSet(cacheKeys.chatStreamingMessage(messageId), JSON.stringify(snapshot))
}

/**
 * 后台事务：模型收发 + 工具闭环 + 阶段性写 Redis，结束后统一落库。
 * 与 HTTP 请求生命周期无关，客户端断线也会跑完。
 */
export async function runConversation(sessionId: number, messageId: number): Promise<void> {
  const snapshot: ChatSnapshot = {
    content: '',
    reasoning: '',
    phase: 'thinking',
    status: 'streaming',
  }
  let lastFlush = 0
  let roundHasToolCall = false
  const flushIfNeeded = async (force: boolean): Promise<void> => {
    const now = Date.now()
    if (!force && now - lastFlush < env.chat.redisFlushMs) {
      return
    }
    lastFlush = now
    await writeSnapshot(messageId, snapshot)
  }

  try {
    const tools = toolDefinitions()
    let finalResult: { content: string; reasoning: string; toolCalls: ChatToolCall[] } | null = null

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      roundHasToolCall = false
      snapshot.content = ''
      snapshot.reasoning = ''
      snapshot.phase = 'thinking'

      const context = await buildContext(sessionId, messageId)
      const prompt = await chatPromptService.getEnabledPrompt()
      // 注入提示词：临时副本追加为最后一条 system 消息，不落库
      const messages: LlmMessage[] = prompt
        ? [...context, { role: 'system', content: prompt }]
        : context

      const result = await streamRound({
        model: env.llm.model,
        messages,
        tools,
        thinking: true,
        onDelta: async (delta) => {
          if (delta.content) {
            snapshot.content += delta.content
            if (!roundHasToolCall) {
              snapshot.phase = 'writing'
            }
          }
          if (delta.reasoning) {
            snapshot.reasoning += delta.reasoning
          }
          if (delta.hasToolCall) {
            roundHasToolCall = true
            snapshot.phase = 'tool'
          }
          await flushIfNeeded(false)
        },
      })

      if (result.toolCalls.length === 0) {
        finalResult = result
        break
      }

      // 工具往返：中间轮 assistant 行与全部 tool 结果落库
      const assistantSeq = await chatMessageStore.nextSeq(sessionId)
      await chatMessageStore.create({
        sessionId,
        seq: assistantSeq,
        role: 'assistant',
        content: result.content,
        reasoning: result.reasoning || null,
        toolCalls: result.toolCalls,
        status: 'done',
      })
      for (const call of result.toolCalls) {
        const output = await executeTool(call.function.name, call.function.arguments)
        const toolSeq = await chatMessageStore.nextSeq(sessionId)
        await chatMessageStore.create({
          sessionId,
          seq: toolSeq,
          role: 'tool',
          content: output,
          toolCallId: call.id,
          status: 'done',
        })
      }
      snapshot.content = ''
      snapshot.reasoning = ''
      snapshot.phase = 'thinking'
      await flushIfNeeded(true)
    }

    if (!finalResult) {
      throw new Error('工具调用轮次超过上限')
    }

    const finalSeq = await chatMessageStore.nextSeq(sessionId)
    await chatMessageStore.finish(messageId, {
      content: finalResult.content,
      reasoning: finalResult.reasoning || null,
      toolCalls: finalResult.toolCalls.length > 0 ? finalResult.toolCalls : null,
      status: 'done',
      seq: finalSeq,
    })
    await chatSessionStore.touch(sessionId)
  } catch (err) {
    console.error('[chat] 对话事务失败：', err)
    try {
      const abortedSeq = await chatMessageStore.nextSeq(sessionId)
      await chatMessageStore.finish(messageId, {
        content: snapshot.content,
        reasoning: snapshot.reasoning || null,
        toolCalls: null,
        status: 'aborted',
        seq: abortedSeq,
      })
      await chatSessionStore.touch(sessionId)
    } catch (innerErr) {
      console.error('[chat] 中断状态落库失败：', innerErr)
    }
  } finally {
    // 事务结束以数据库为准，清掉进行中快照
    await cacheDel([cacheKeys.chatStreamingMessage(messageId)])
  }
}

/**
 * 受理提问：校验会话与并发 → 影子审核 → 落库消息 → 拉起后台事务 → 立即返回 messageId。
 * 审核不通过仅拒绝本条消息（不落库），会话保留。
 */
export async function ask(userId: number, sessionId: number, question: string): Promise<AskResult> {
  const text = question.trim()
  if (!text) {
    throw new BusinessError(400, '提问内容不能为空')
  }
  if ([...text].length > MAX_QUESTION_CHARS) {
    throw new BusinessError(400, `提问不能超过 ${MAX_QUESTION_CHARS} 个字符`)
  }

  const session = await assertOwnedSession(userId, sessionId)

  const streamingId = await chatMessageStore.findStreamingByUser(userId)
  if (streamingId !== null) {
    throw new BusinessError(409, '当前有正在进行中的回答，请等待完成后再提问')
  }

  if (!(await isOnTopic(text))) {
    throw new BusinessError(400, '仅支持月饼、中秋节相关话题，请重新提问')
  }

  let userSeq = 0
  let messageId = 0
  try {
    userSeq = await chatMessageStore.nextSeq(sessionId)
    await chatMessageStore.create({
      sessionId,
      seq: userSeq,
      role: 'user',
      content: text,
      status: 'done',
    })
    messageId = await chatMessageStore.create({
      sessionId,
      seq: userSeq + 1,
      role: 'assistant',
      content: '',
      status: 'streaming',
    })
  } catch (err) {
    // 同一会话并发提问会撞 (session_id, seq) 唯一键，转成与「进行中」一致的 409
    if ((err as { code?: string } | null)?.code === 'ER_DUP_ENTRY') {
      throw new BusinessError(409, '当前有正在进行中的回答，请等待完成后再提问')
    }
    throw err
  }

  if (userSeq === 1 && session.title === DEFAULT_TITLE) {
    await chatSessionStore.updateTitle(sessionId, makeTitle(text))
  }
  await chatSessionStore.touch(sessionId)

  // 事务与请求解耦：不 await，后台独立执行
  void runConversation(sessionId, messageId)

  return { messageId, sessionId }
}
