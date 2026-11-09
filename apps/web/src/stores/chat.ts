/** 前台智能问答状态：会话列表、当前会话消息、SSE 流状态与提问动作 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { ChatAskResult, ChatMessage, ChatPhase, ChatSession } from '@mooncake/shared'
import { ApiError } from '../api/http'
import * as chatApi from '../api/chat'
import { toast } from '../utils/toast'

/** 会话列表一次拉取的数量 */
const SESSION_PAGE_SIZE = 20

/** 拒绝类型：影子审核不通过 / 会话已终止 */
export type ChatRejectionKind = 'audit' | 'banned'

/** 需要用弹窗停下来说明的拒绝信息 */
export interface ChatRejection {
  kind: ChatRejectionKind
  title: string
  message: string
}

/** 按更新时间倒序排列会话 */
function sortSessions(list: ChatSession[]): ChatSession[] {
  return [...list].sort((a, b) => b.updateTime.localeCompare(a.updateTime) || b.id - a.id)
}

/** 把异常转为可展示的提示文案 */
function describeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** 以气泡提示展示请求失败；401 由全局登录失效提示统一处理 */
function notifyError(error: unknown, fallback: string): void {
  if (error instanceof ApiError && error.status === 401) return
  toast.error(describeError(error, fallback))
}

export const useChatStore = defineStore('chat', () => {
  const sessions = ref<ChatSession[]>([])
  const currentSessionId = ref<number | null>(null)
  const messages = ref<ChatMessage[]>([])
  /** 当前进行中的阶段（thinking / tool / writing） */
  const phase = ref<ChatPhase>('thinking')
  const streaming = ref(false)
  const loadingSessions = ref(false)
  const loadingSession = ref(false)
  /** 需要弹窗说明的拒绝（影子 AI 打回、会话终止） */
  const rejection = ref<ChatRejection | null>(null)

  const currentSession = computed(
    () => sessions.value.find((item) => item.id === currentSessionId.value) ?? null,
  )

  /** 流式读取的取消控制器 */
  let controller: AbortController | null = null
  /** 流式会话令牌：切换会话或重新提问后旧事件自动失效 */
  let streamSeq = 0

  /** 把单个会话插入列表（存在则替换），并保持倒序 */
  function applySession(session: ChatSession): void {
    const rest = sessions.value.filter((item) => item.id !== session.id)
    sessions.value = sortSessions([session, ...rest])
  }

  /** 停掉当前流（不等待收尾，服务端事务仍继续） */
  function stopStream(): void {
    streamSeq += 1
    controller?.abort()
    controller = null
    streaming.value = false
  }

  /** 拉取我的会话列表；未选中会话时进入最新会话或新建会话 */
  async function loadSessions(): Promise<void> {
    loadingSessions.value = true
    try {
      const page = await chatApi.pageSessions(1, SESSION_PAGE_SIZE)
      sessions.value = sortSessions(page.list)
      if (currentSessionId.value != null) return

      const latestSession = sessions.value[0]
      if (latestSession) {
        await selectSession(latestSession.id)
      } else {
        await createSession()
      }
    } catch (error) {
      notifyError(error, '会话列表加载失败，请稍后重试')
    } finally {
      loadingSessions.value = false
    }
  }

  /** 流结束后刷新详情与会话列表（拿到落库正文与新的更新时间） */
  async function refreshAfterStream(token: number): Promise<void> {
    const sessionId = currentSessionId.value
    if (sessionId == null) return
    try {
      const detail = await chatApi.getSessionDetail(sessionId)
      if (token !== streamSeq || sessionId !== currentSessionId.value) return
      const wasBanned = currentSession.value?.banned === true
      messages.value = detail.messages
      applySession(detail.session)
      // 回答超时等情况下会话会被服务端封禁，由前端主动告知
      if (detail.session.banned && !wasBanned) {
        toast.error('会话已超时终止，请新建会话继续提问')
      }
    } catch {
      // 刷新失败时保留已收到的流式内容，不覆盖已有错误提示
    }
    try {
      const page = await chatApi.pageSessions(1, SESSION_PAGE_SIZE)
      if (token !== streamSeq) return
      sessions.value = sortSessions(page.list)
    } catch {
      // 会话列表刷新失败不影响当前对话展示
    }
  }

  /**
   * 订阅一条消息的 SSE 输出。snapshot 全量替换正文，delta 追加正文；
   * 结束后刷新详情，结束时若已切换会话则丢弃旧事件。
   */
  async function runStream(messageId: number, resuming = false): Promise<void> {
    streamSeq += 1
    const token = streamSeq
    controller?.abort()
    const abortController = new AbortController()
    controller = abortController
    streaming.value = true
    if (!resuming) {
      phase.value = 'thinking'
    }

    const findMessage = (id: number): ChatMessage | undefined =>
      messages.value.find((item) => item.id === id)

    try {
      await chatApi.streamMessage(
        messageId,
        {
          onSnapshot(payload) {
            if (token !== streamSeq) return
            const message = findMessage(payload.messageId)
            if (message) {
              message.content = payload.content
              message.status = payload.status
            }
            phase.value = payload.phase
          },
          onDelta(payload) {
            if (token !== streamSeq) return
            const message = findMessage(payload.messageId)
            if (message) {
              message.content += payload.content
            }
          },
          onPhase(payload) {
            if (token !== streamSeq) return
            phase.value = payload.phase
          },
          onDone(payload) {
            if (token !== streamSeq) return
            const message = findMessage(payload.messageId)
            if (message) {
              message.status = payload.status
            }
          },
        },
        abortController.signal,
      )
    } catch (error) {
      if (token === streamSeq) {
        notifyError(error, '回答获取失败，请稍后重试')
      }
    } finally {
      if (token !== streamSeq) return
      streaming.value = false
      controller = null
      await refreshAfterStream(token)
    }
  }

  /** 加载当前会话详情；若最后一条助手消息仍在进行中，自动续看 */
  async function loadCurrentSession(): Promise<void> {
    const sessionId = currentSessionId.value
    if (sessionId == null) return
    loadingSession.value = true
    try {
      const detail = await chatApi.getSessionDetail(sessionId)
      if (sessionId !== currentSessionId.value) return
      messages.value = detail.messages
      applySession(detail.session)
      const last = detail.messages[detail.messages.length - 1]
      if (last?.role === 'assistant' && last.status === 'streaming') {
        phase.value = 'thinking'
        loadingSession.value = false
        await runStream(last.id, true)
      }
    } catch (error) {
      if (sessionId === currentSessionId.value) {
        notifyError(error, '会话加载失败，请稍后重试')
      }
    } finally {
      if (sessionId === currentSessionId.value) {
        loadingSession.value = false
      }
    }
  }

  /** 切换会话 */
  async function selectSession(id: number): Promise<void> {
    stopStream()
    currentSessionId.value = id
    messages.value = []
    rejection.value = null
    await loadCurrentSession()
  }

  /** 新建会话并进入 */
  async function createSession(title?: string): Promise<void> {
    stopStream()
    rejection.value = null
    try {
      const session = await chatApi.createSession(title)
      applySession(session)
      currentSessionId.value = session.id
      messages.value = []
      phase.value = 'thinking'
    } catch (error) {
      notifyError(error, '新建会话失败，请稍后重试')
    }
  }

  /**
   * 提问：POST 受理拿到 messageId 后立即建立 SSE；
   * 审核不通过等业务错误只提示，不追加任何消息。
   */
  async function sendMessage(content: string): Promise<boolean> {
    const sessionId = currentSessionId.value
    const text = content.trim()
    if (sessionId == null || text === '' || streaming.value) return false

    let result: ChatAskResult
    try {
      result = await chatApi.ask(sessionId, text)
    } catch (error) {
      // 400 为影子审核拒绝，403 为会话已终止：都需要弹窗停下来说明
      if (error instanceof ApiError && error.status === 400) {
        rejection.value = {
          kind: 'audit',
          title: '不能聊别的东西呢',
          message: error.message,
        }
      } else if (error instanceof ApiError && error.status === 403) {
        rejection.value = {
          kind: 'banned',
          title: '会话已终止',
          message: error.message,
        }
      } else if (error instanceof ApiError && error.status === 409) {
        toast.info(error.message)
      } else {
        notifyError(error, '提问失败，请稍后重试')
      }
      return false
    }

    const lastSeq = messages.value[messages.value.length - 1]?.seq ?? 0
    const now = new Date().toISOString()
    messages.value.push({
      id: -(lastSeq + 1),
      sessionId,
      seq: lastSeq + 1,
      role: 'user',
      content: text,
      status: 'done',
      createTime: now,
    })
    messages.value.push({
      id: result.messageId,
      sessionId,
      seq: lastSeq + 2,
      role: 'assistant',
      content: '',
      status: 'streaming',
      createTime: now,
    })

    await runStream(result.messageId)
    return true
  }

  /** 关闭拒绝弹窗 */
  function clearRejection(): void {
    rejection.value = null
  }

  /** 退出登录等场景清空所有对话状态 */
  function reset(): void {
    stopStream()
    sessions.value = []
    currentSessionId.value = null
    messages.value = []
    phase.value = 'thinking'
    loadingSessions.value = false
    loadingSession.value = false
    rejection.value = null
  }

  return {
    sessions,
    currentSessionId,
    currentSession,
    messages,
    phase,
    streaming,
    loadingSessions,
    loadingSession,
    rejection,
    loadSessions,
    selectSession,
    createSession,
    sendMessage,
    clearRejection,
    reset,
  }
})
