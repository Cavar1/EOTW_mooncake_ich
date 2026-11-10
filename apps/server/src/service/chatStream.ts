/** 消息读取与后台记录：SSE 订阅（Redis 快照 + 轮询增量）、管理端会话查询与删除 */
import type { ChatPhase } from '../store/chatMessage.js'
import { env } from '../config/env.js'
import * as chatMessageStore from '../store/chatMessage.js'
import type { ChatMessageEntity, ChatMessageStatus, ChatToolCall } from '../store/chatMessage.js'
import * as chatSessionStore from '../store/chatSession.js'
import type { ChatSessionEntity } from '../store/chatSession.js'
import { cacheKeys, rawGet } from '../store/redis.js'
import { BusinessError } from './errors.js'
import { getSessionDetail } from './chat.js'
import type { ChatSnapshot } from './chat.js'

/** 读取用户视角的可见正文，合并同次回答的连续 assistant 行并兼容旧累计数据 */
async function getVisibleContent(userId: number, message: ChatMessageEntity): Promise<string> {
  const detail = await getSessionDetail(userId, message.sessionId)
  return detail.messages.find((item) => item.id === message.id)?.content ?? message.content
}

/** SSE 事件名 */
export type ChatSseEventName = 'snapshot' | 'phase' | 'delta' | 'ping' | 'done'

/** SSE 事件 */
export interface ChatSseEvent {
  event: ChatSseEventName
  data: Record<string, unknown>
}

/** 管理端视角的消息 */
export interface AdminChatMessageView {
  id: number
  sessionId: number
  seq: number
  role: string
  content: string
  reasoning: string | null
  toolCalls: ChatToolCall[] | null
  toolCallId: string | null
  status: ChatMessageStatus
  createTime: Date
}

/** 管理端会话详情 */
export interface AdminChatSessionDetailView {
  session: ChatSessionEntity
  messages: AdminChatMessageView[]
}

/** 轮询默认间隔（与流式写 Redis 间隔一致） */
const DEFAULT_POLL_MS = env.chat.redisFlushMs

/** 空闲心跳间隔：思考阶段可能长时间无正文，需保活避免中间层断开 */
const DEFAULT_HEARTBEAT_MS = 15_000

/** 睡眠 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 解析 Redis 快照，非法内容或缺字段视为无快照；round 缺失按 0 处理（兼容旧格式） */
function parseSnapshot(raw: string | null): ChatSnapshot | null {
  if (!raw) {
    return null
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ChatSnapshot> | null
    if (
      !parsed ||
      typeof parsed.content !== 'string' ||
      typeof parsed.reasoning !== 'string' ||
      !['thinking', 'tool', 'writing'].includes(parsed.phase as string) ||
      !['streaming', 'done', 'aborted'].includes(parsed.status as string)
    ) {
      return null
    }
    return {
      content: parsed.content,
      reasoning: parsed.reasoning,
      phase: parsed.phase as ChatSnapshot['phase'],
      status: parsed.status as ChatSnapshot['status'],
      round: typeof parsed.round === 'number' ? parsed.round : 0,
    }
  } catch {
    return null
  }
}

/** 校验消息归属（必须属于该用户的会话），否则 404 */
export async function assertOwnedMessage(
  userId: number,
  messageId: number,
): Promise<{ message: ChatMessageEntity; session: ChatSessionEntity }> {
  const message = await chatMessageStore.findById(messageId)
  if (!message) {
    throw new BusinessError(404, '消息不存在')
  }
  const session = await chatSessionStore.findById(message.sessionId)
  if (!session || session.userId !== userId) {
    throw new BusinessError(404, '消息不存在')
  }
  return { message, session }
}

/**
 * 订阅一条消息的输出：已完成直接回放库内容；进行中先推送 Redis 快照，
 * 再按固定间隔轮询 Redis 增量，事务结束后以数据库内容收尾。
 */
export async function* subscribeMessage(
  userId: number,
  messageId: number,
  options: { pollMs?: number; heartbeatMs?: number } = {},
): AsyncGenerator<ChatSseEvent> {
  const { message } = await assertOwnedMessage(userId, messageId)
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS
  const heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS

  if (message.status !== 'streaming') {
    const content = await getVisibleContent(userId, message)
    yield {
      event: 'snapshot',
      data: { messageId, content, phase: 'writing', status: message.status },
    }
    yield { event: 'done', data: { messageId, status: message.status } }
    return
  }

  const key = cacheKeys.chatStreamingMessage(messageId)
  const initial = parseSnapshot(await rawGet(key))
  let emittedLength = initial?.content.length ?? 0
  let lastPhase: ChatPhase = initial?.phase ?? 'thinking'
  let lastRound = initial?.round ?? 0
  let lastEmit = Date.now()

  yield {
    event: 'snapshot',
    data: {
      messageId,
      content: initial?.content ?? '',
      phase: lastPhase,
      status: 'streaming' satisfies ChatMessageStatus,
    },
  }

  while (true) {
    await sleep(pollMs)

    const current = await chatMessageStore.findById(messageId)
    const snapshot = parseSnapshot(await rawGet(key))
    let emitted = false

    if (snapshot) {
      if (snapshot.round !== lastRound || snapshot.content.length < emittedLength) {
        // 新一轮开始（工具往返）时整体替换累计正文；按轮次识别，不依赖长度比较
        lastRound = snapshot.round
        emittedLength = snapshot.content.length
        emitted = true
        yield {
          event: 'snapshot',
          data: {
            messageId,
            content: snapshot.content,
            phase: snapshot.phase,
            status: 'streaming',
          },
        }
      } else if (snapshot.content.length > emittedLength) {
        const content = snapshot.content.slice(emittedLength)
        emittedLength = snapshot.content.length
        emitted = true
        yield { event: 'delta', data: { messageId, content } }
      }
      if (snapshot.phase !== lastPhase) {
        lastPhase = snapshot.phase
        emitted = true
        yield { event: 'phase', data: { messageId, phase: snapshot.phase } }
      }
    }

    if (emitted) {
      lastEmit = Date.now()
    } else if (Date.now() - lastEmit >= heartbeatMs) {
      // 长时间无事件（思考阶段）时发心跳，避免中间层按空闲超时断连
      lastEmit = Date.now()
      yield { event: 'ping', data: { messageId } }
    }

    if (!current || current.status !== 'streaming') {
      const status = current?.status ?? 'done'
      const content = current ? await getVisibleContent(userId, current) : ''
      yield {
        event: 'snapshot',
        data: { messageId, content, phase: 'writing', status },
      }
      yield { event: 'done', data: { messageId, status } }
      return
    }
  }
}

/** 管理端分页查询会话（可按用户筛选） */
export async function pageAdminSessions(
  pageNo: number,
  pageSize: number,
  userId?: number,
): Promise<{ list: ChatSessionEntity[]; total: number; page: number; pageSize: number }> {
  return chatSessionStore.pageAll(pageNo, pageSize, userId)
}

/** 管理端读会话详情（含工具行、思维链与工具调用全过程） */
export async function getAdminSessionDetail(
  sessionId: number,
): Promise<AdminChatSessionDetailView> {
  const session = await chatSessionStore.findById(sessionId)
  if (!session) {
    throw new BusinessError(404, '会话不存在')
  }
  const messages = await chatMessageStore.listBySession(sessionId)
  return {
    session,
    messages: messages.map((item) => ({
      id: item.id,
      sessionId: item.sessionId,
      seq: item.seq,
      role: item.role,
      content: item.content,
      reasoning: item.reasoning,
      toolCalls: item.toolCalls,
      toolCallId: item.toolCallId,
      status: item.status,
      createTime: item.createTime,
    })),
  }
}

/** 管理端软删除会话（消息与有效对话统计保留） */
export async function deleteAdminSession(sessionId: number): Promise<void> {
  const session = await chatSessionStore.findById(sessionId)
  if (!session) {
    throw new BusinessError(404, '会话不存在')
  }
  await chatSessionStore.remove(sessionId)
}
