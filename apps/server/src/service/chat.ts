/** 会话与提问业务逻辑：会话增删查、提问受理（审核 + 落库 + 拉起后台事务）与事务执行 */
import type { ChatPhase, ChatToolCall } from '../store/chatMessage.js'
import { env } from '../config/env.js'
import * as chatMessageStore from '../store/chatMessage.js'
import type { ChatMessageEntity, ChatMessageStatus } from '../store/chatMessage.js'
import * as chatSessionStore from '../store/chatSession.js'
import type { ChatSessionEntity, ChatSessionPage } from '../store/chatSession.js'
import { withTransaction } from '../store/db.js'
import { addRunTask } from '../store/queue.js'
import { acquireLock, cacheDel, cacheKeys, rawSet } from '../store/redis.js'
import { isOnTopic } from './chatAudit.js'
import * as chatPromptService from './chatPrompt.js'
import { executeTool, toolDefinitions } from './chatTools.js'
import * as checkinService from './checkin.js'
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
  banned: boolean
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
  /** 工具往返轮次：订阅端据此识别内容重置，避免按长度比较漏判 */
  round: number
}

/** 单次生成事务的结论：异常已在事务内落库，这里只反馈能否重试 */
export type RunOutcome = { ok: true } | { ok: false; reason: 'timeout' | 'error'; error?: unknown }

/** 生成事务的可选钩子 */
export interface RunConversationOptions {
  /** 周期性进度回调（跟随 flush 节流），供 worker 续期执行租约 */
  onProgress?: () => void
}

/** 裁剪为前台形状 */
function toSessionView(session: ChatSessionEntity): ChatSessionView {
  return {
    id: session.id,
    title: session.title,
    banned: session.banned,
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

/** 拼接不同模型轮次的可见正文，空段落不产生分隔符 */
function joinVisibleContent(completed: string, current: string): string {
  if (!completed) return current
  if (!current) return completed
  return `${completed}\n\n${current}`
}

/** 合并历史 assistant 行；新数据已累计时采用更完整的最终正文 */
function mergeVisibleContent(accumulated: string, next: string): string {
  if (!accumulated) return next
  if (!next) return accumulated
  if (next === accumulated || next.startsWith(`${accumulated}\n\n`)) return next
  return joinVisibleContent(accumulated, next)
}

/** 读会话详情（含消息历史，过滤工具行并合并同次回答的连续 assistant 行） */
export async function getSessionDetail(
  userId: number,
  sessionId: number,
): Promise<ChatSessionDetailView> {
  const session = await assertOwnedSession(userId, sessionId)
  const rows = await chatMessageStore.listBySession(sessionId)
  const messages: ChatMessageView[] = []
  for (const row of rows) {
    if (row.role === 'tool') continue
    const message = toMessageView(row)
    const previous = messages[messages.length - 1]
    if (message.role === 'assistant' && previous?.role === 'assistant') {
      messages[messages.length - 1] = {
        ...message,
        content: mergeVisibleContent(previous.content, message.content),
      }
    } else {
      messages.push(message)
    }
  }
  return { session: toSessionView(session), messages }
}

/** 生成标题：取提问首行的前 TITLE_MAX_CHARS 个字符 */
function makeTitle(question: string): string {
  const firstLine = question.split('\n')[0]?.trim() ?? ''
  const chars = [...firstLine]
  return chars.length > TITLE_MAX_CHARS ? chars.slice(0, TITLE_MAX_CHARS).join('') : firstLine
}

/** 从数据库重建上下文（跳过工具行以外的流式占位消息、进行中的消息与中断的残缺回答） */
async function buildContext(sessionId: number, excludeMessageId: number): Promise<LlmMessage[]> {
  const rows = await chatMessageStore.listBySession(sessionId)
  const messages: LlmMessage[] = []
  for (const row of rows) {
    if (row.id === excludeMessageId || row.status === 'streaming' || row.status === 'aborted') {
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
export async function runConversation(
  userId: number,
  sessionId: number,
  messageId: number,
  options: RunConversationOptions = {},
): Promise<RunOutcome> {
  const snapshot: ChatSnapshot = {
    content: '',
    reasoning: '',
    phase: 'thinking',
    status: 'streaming',
    round: 0,
  }
  /** 已完成轮次与当前轮分开累积，跨轮次展示时不覆盖已有正文 */
  let completedContent = ''
  let roundContent = ''
  // 看门狗：单条回答最长活跃 env.chat.maxStreamingMs，超时中断流并封禁会话
  const controller = new AbortController()
  let timedOut = false
  const watchdog = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, env.chat.maxStreamingMs)
  let lastFlush = 0
  let roundHasToolCall = false
  const flushIfNeeded = async (force: boolean): Promise<void> => {
    const now = Date.now()
    if (!force && now - lastFlush < env.chat.redisFlushMs) {
      return
    }
    lastFlush = now
    await writeSnapshot(messageId, snapshot)
    // 跟随 flush 节流触发，供 worker 续期租约（回调内部自行限频）
    options.onProgress?.()
  }

  try {
    const tools = toolDefinitions()
    let finalResult: { content: string; reasoning: string; toolCalls: ChatToolCall[] } | null = null

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      roundHasToolCall = false
      roundContent = ''
      snapshot.content = completedContent
      snapshot.reasoning = ''
      snapshot.phase = 'thinking'
      snapshot.round = round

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
        signal: controller.signal,
        onDelta: async (delta) => {
          if (delta.content) {
            roundContent += delta.content
            snapshot.content = joinVisibleContent(completedContent, roundContent)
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

      // 以模型单轮结果校准正文，避免只收到部分增量时最终落库缺字
      completedContent = joinVisibleContent(completedContent, result.content)
      roundContent = result.content
      snapshot.content = completedContent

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
      // 当前轮已有独立 assistant 行，后续异常落库不再重复携带该段
      roundContent = ''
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
    // 打卡计数：失败仅告警，不影响对话事务收尾
    try {
      await checkinService.recordChatDone(userId, messageId)
    } catch (checkinErr) {
      console.error('[chat] 打卡对话计数失败：', checkinErr)
    }
    return { ok: true }
  } catch (err) {
    console.error(timedOut ? '[chat] 对话超时终止：' : '[chat] 对话事务失败：', err)
    try {
      const abortedSeq = await chatMessageStore.nextSeq(sessionId)
      await chatMessageStore.finish(messageId, {
        content: roundContent,
        reasoning: snapshot.reasoning || null,
        toolCalls: null,
        status: 'aborted',
        seq: abortedSeq,
      })
      if (timedOut) {
        await chatSessionStore.ban(sessionId)
      }
      await chatSessionStore.touch(sessionId)
    } catch (innerErr) {
      console.error('[chat] 中断状态落库失败：', innerErr)
    }
    return { ok: false, reason: timedOut ? 'timeout' : 'error', error: err }
  } finally {
    clearTimeout(watchdog)
    // 事务结束以数据库为准，清掉进行中快照
    await cacheDel([cacheKeys.chatStreamingMessage(messageId)])
  }
}

/**
 * 受理提问：校验会话与封禁 → 用户级锁防并发 → 影子审核 → 事务落库消息 → 投递任务到队列 → 立即返回 messageId。
 * 审核不通过仅拒绝本条消息（不落库），会话保留；入队失败则回滚占位消息并报 503。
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
  if (session.banned) {
    throw new BusinessError(403, '该会话已终止，请新建会话')
  }

  // 用户级锁：检查与落库之间隔着审核 LLM 调用，窗口太大，单靠唯一键兜底拦不住跨会话并发
  const lockKey = cacheKeys.chatAskLock(userId)
  if (!(await acquireLock(lockKey, env.chat.askLockTtlSec))) {
    throw new BusinessError(409, '当前有正在进行中的回答，请等待完成后再提问')
  }

  let userSeq = 0
  let messageId = 0
  try {
    const streamingId = await chatMessageStore.findStreamingByUser(userId)
    if (streamingId !== null) {
      throw new BusinessError(409, '当前有正在进行中的回答，请等待完成后再提问')
    }

    if (!(await isOnTopic(text))) {
      throw new BusinessError(400, '仅支持月饼、中秋节相关话题，请重新提问')
    }

    // 同事务落库 user 与 assistant 占位：assistant 撞唯一键时 user 一并回滚，不留孤儿消息
    await withTransaction(async (tx) => {
      userSeq = await chatMessageStore.nextSeq(sessionId, tx)
      await chatMessageStore.create(
        {
          sessionId,
          seq: userSeq,
          role: 'user',
          content: text,
          status: 'done',
        },
        tx,
      )
      messageId = await chatMessageStore.create(
        {
          sessionId,
          seq: userSeq + 1,
          role: 'assistant',
          content: '',
          status: 'streaming',
        },
        tx,
      )
    })
  } catch (err) {
    // 同一会话并发提问会撞 (session_id, seq) 唯一键，转成与「进行中」一致的 409
    if ((err as { code?: string } | null)?.code === 'ER_DUP_ENTRY') {
      throw new BusinessError(409, '当前有正在进行中的回答，请等待完成后再提问')
    }
    throw err
  } finally {
    // 占位消息落库后由 streaming 状态继续守卫，受理锁可以释放
    await cacheDel([lockKey])
  }

  if (userSeq === 1 && session.title === DEFAULT_TITLE) {
    await chatSessionStore.updateTitle(sessionId, makeTitle(text))
  }
  await chatSessionStore.touch(sessionId)

  // 事务与请求解耦：投递到队列，由独立 worker 消费
  try {
    await addRunTask({
      messageId,
      userId,
      sessionId,
      attempts: 0,
      enqueuedAt: new Date().toISOString(),
    })
  } catch (err) {
    console.error('[chat] 生成任务入队失败：', err)
    // 入队失败必须收尾，避免占位消息永久 streaming 卡住该用户的并发位
    try {
      await chatMessageStore.finish(messageId, {
        content: '',
        reasoning: null,
        toolCalls: null,
        status: 'aborted',
      })
    } catch (finishErr) {
      console.error('[chat] 入队失败后标记中断失败：', finishErr)
    }
    throw new BusinessError(503, '对话服务暂时不可用，请稍后重试')
  }

  return { messageId, sessionId }
}
