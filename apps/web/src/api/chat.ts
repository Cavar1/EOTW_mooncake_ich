/** 前台对话接口：会话列表/详情、提问受理与消息 SSE 流式读取 */
import type {
  ChatAskResult,
  ChatMessageStatus,
  ChatPhase,
  ChatSession,
  ChatSessionDetail,
} from '@mooncake/shared'
import { ApiError, BASE_URL, getAuthToken, request } from './http'

/** 会话分页结果 */
export interface ChatSessionPage {
  list: ChatSession[]
  total: number
  page: number
  pageSize: number
}

/** SSE snapshot 事件数据（全量替换正文） */
export interface ChatSnapshotPayload {
  messageId: number
  content: string
  phase: ChatPhase
  status: ChatMessageStatus
}

/** SSE delta 事件数据（追加正文） */
export interface ChatDeltaPayload {
  messageId: number
  content: string
}

/** SSE phase 事件数据 */
export interface ChatPhasePayload {
  messageId: number
  phase: ChatPhase
}

/** SSE done 事件数据 */
export interface ChatDonePayload {
  messageId: number
  status: ChatMessageStatus
}

/** SSE 事件回调集合 */
export interface ChatStreamHandlers {
  onSnapshot?: (payload: ChatSnapshotPayload) => void
  onDelta?: (payload: ChatDeltaPayload) => void
  onPhase?: (payload: ChatPhasePayload) => void
  onDone?: (payload: ChatDonePayload) => void
  /** 服务端推送 error 事件时触发 */
  onError?: (message: string) => void
}

/** 分页读我的会话 */
export async function pageSessions(page: number, pageSize: number): Promise<ChatSessionPage> {
  const res = await request<ChatSessionPage>('/chat/sessions', {
    query: { page, pageSize },
  })
  return res.data
}

/** 新建会话（标题可省略，后端默认「新会话」） */
export async function createSession(title?: string): Promise<ChatSession> {
  const res = await request<ChatSession>('/chat/sessions', {
    method: 'POST',
    body: JSON.stringify(title ? { title } : {}),
  })
  return res.data
}

/** 读会话详情（含消息历史） */
export async function getSessionDetail(id: number): Promise<ChatSessionDetail> {
  const res = await request<ChatSessionDetail>(`/chat/sessions/${id}`)
  return res.data
}

/** 提问：审核通过后后端立即返回 messageId，回答事务在后台继续 */
export async function ask(sessionId: number, content: string): Promise<ChatAskResult> {
  const res = await request<ChatAskResult>(`/chat/sessions/${sessionId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
  return res.data
}

/** 解析错误响应中的后端提示，失败时回退到状态码文案 */
async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { message?: unknown }
    if (typeof payload?.message === 'string' && payload.message) {
      return payload.message
    }
  } catch {
    // 非 JSON 响应，使用通用文案
  }
  return `请求失败：${response.status}`
}

/** 是否为主动取消（AbortController）导致的错误 */
function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError'
}

/** 把单个 SSE 块分发给对应回调 */
function dispatchChunk(chunk: string, handlers: ChatStreamHandlers): void {
  let eventName = ''
  const dataLines: string[] = []
  for (const line of chunk.split('\n')) {
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''))
    }
  }
  if (!eventName || dataLines.length === 0) {
    return
  }

  let data: unknown
  try {
    data = JSON.parse(dataLines.join('\n'))
  } catch {
    return
  }
  if (!data || typeof data !== 'object') {
    return
  }

  switch (eventName) {
    case 'snapshot':
      handlers.onSnapshot?.(data as ChatSnapshotPayload)
      break
    case 'delta':
      handlers.onDelta?.(data as ChatDeltaPayload)
      break
    case 'phase':
      handlers.onPhase?.(data as ChatPhasePayload)
      break
    case 'done':
      handlers.onDone?.(data as ChatDonePayload)
      break
    case 'error': {
      const message = (data as { message?: unknown }).message
      handlers.onError?.(typeof message === 'string' && message ? message : '回答生成失败')
      break
    }
  }
}

/**
 * 读取一条消息的 SSE 流：用原生 fetch 以便携带 Authorization 头，
 * 按 `\n\n` 切分事件块并逐块解析 `event:` / `data:` 行。
 * 主动 abort 时静默返回（服务端事务仍会继续执行）。
 */
export async function streamMessage(
  messageId: number,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${BASE_URL}/chat/messages/${messageId}/stream`, {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}),
      },
      cache: 'no-store',
      signal,
    })
  } catch (error) {
    if (isAbortError(error)) return
    throw error
  }

  if (!response.ok || !response.body) {
    throw new ApiError(response.status, await readError(response))
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  /** 尽可能多地把缓冲区中的完整事件块消费掉 */
  const drain = (): void => {
    buffer = buffer.replace(/\r\n/g, '\n')
    let boundary = buffer.indexOf('\n\n')
    while (boundary !== -1) {
      const chunk = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      if (chunk.trim()) {
        dispatchChunk(chunk, handlers)
      }
      boundary = buffer.indexOf('\n\n')
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      buffer += decoder.decode(value, { stream: true })
      drain()
    }
    buffer += decoder.decode()
    if (buffer.trim()) {
      dispatchChunk(buffer, handlers)
    }
  } catch (error) {
    if (isAbortError(error)) return
    throw error
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // 读取已结束或已被取消，忽略释放失败
    }
  }
}
