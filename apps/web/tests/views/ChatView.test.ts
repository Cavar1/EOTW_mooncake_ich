/** 智能问答页测试：会话列表、SSE 正文更新、审核拒绝与续看进行中消息 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const pageSessions = vi.fn()
const createSession = vi.fn()
const getSessionDetail = vi.fn()
const ask = vi.fn()
const streamMessage = vi.fn()

vi.mock('../../src/api/chat', () => ({
  pageSessions: (...args: unknown[]) => pageSessions(...args),
  createSession: (...args: unknown[]) => createSession(...args),
  getSessionDetail: (...args: unknown[]) => getSessionDetail(...args),
  ask: (...args: unknown[]) => ask(...args),
  streamMessage: (...args: unknown[]) => streamMessage(...args),
}))

vi.mock('markstream-vue', () => ({
  default: {
    name: 'MarkdownRender',
    props: ['content', 'final'],
    template: '<div class="markdown-render">{{ content }}</div>',
  },
}))

import ChatView from '../../src/views/ChatView.vue'
import { ApiError } from '../../src/api/http'
import { useAuthStore } from '../../src/stores/auth'
import { useChatStore } from '../../src/stores/chat'
import { dismissToast, toastItems } from '../../src/utils/toast'

const AUDIT_MESSAGE = '仅支持月饼、中秋节相关话题，请重新提问'

const SESSION = {
  id: 1,
  title: '月饼怎么做',
  banned: false,
  createTime: '2026-11-08T02:00:00.000Z',
  updateTime: '2026-11-08T02:05:00.000Z',
}

let pinia: Pinia

function mountChat() {
  return mount(ChatView, { global: { plugins: [pinia] } })
}

function login(): void {
  const authStore = useAuthStore()
  authStore.user = { id: 1, name: '阿饼' }
  authStore.loggedIn = true
}

function basePage(list: (typeof SESSION)[] = [SESSION]) {
  return { list, total: list.length, page: 1, pageSize: 20 }
}

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  vi.clearAllMocks()
  const snapshot = [...toastItems]
  snapshot.forEach((item) => dismissToast(item.id))
  pageSessions.mockResolvedValue(basePage())
  getSessionDetail.mockResolvedValue({ session: SESSION, messages: [] })
  streamMessage.mockResolvedValue(undefined)
})

describe('ChatView', () => {
  it('按更新时间倒序渲染会话并自动进入最新会话', async () => {
    const older = {
      ...SESSION,
      id: 2,
      title: '中秋有哪些习俗',
      updateTime: '2026-11-07T02:00:00.000Z',
    }
    pageSessions.mockResolvedValue(basePage([older, SESSION]))
    login()

    const wrapper = mountChat()
    await flushPromises()

    expect(pageSessions).toHaveBeenCalledWith(1, 20)
    expect(getSessionDetail).toHaveBeenCalledWith(1)
    expect(useChatStore().currentSessionId).toBe(1)
    expect(wrapper.find('.chat__session--active').text()).toBe('月饼怎么做')
    const items = wrapper.findAll('.chat__session')
    expect(items.map((item) => item.text())).toEqual(['月饼怎么做', '中秋有哪些习俗'])
  })

  it('没有会话时自动新建并进入', async () => {
    const created = { ...SESSION, id: 3, title: '新会话' }
    pageSessions.mockResolvedValue(basePage([]))
    createSession.mockResolvedValue(created)
    login()

    const wrapper = mountChat()
    await flushPromises()

    expect(createSession).toHaveBeenCalledWith(undefined)
    expect(useChatStore().currentSessionId).toBe(3)
    expect(wrapper.find('.chat__session--active').text()).toBe('新会话')
    expect(wrapper.find('.chat__topbar-title').text()).toBe('新会话')
    expect(getSessionDetail).not.toHaveBeenCalled()
  })

  it('重新加载列表时保留已选中的会话', async () => {
    const older = {
      ...SESSION,
      id: 2,
      title: '中秋有哪些习俗',
      updateTime: '2026-11-07T02:00:00.000Z',
    }
    pageSessions.mockResolvedValue(basePage([SESSION, older]))
    login()
    const chatStore = useChatStore()
    chatStore.sessions = [SESSION, older]
    chatStore.currentSessionId = 2

    mountChat()
    await flushPromises()

    expect(chatStore.currentSessionId).toBe(2)
    expect(getSessionDetail).not.toHaveBeenCalled()
    expect(createSession).not.toHaveBeenCalled()
  })

  it('未登录时不初始化会话', async () => {
    const wrapper = mountChat()
    await flushPromises()

    expect(pageSessions).not.toHaveBeenCalled()
    expect(createSession).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('请先登录后再提问')
  })

  it('跨轮次 snapshot 保留完整正文且结束刷新后不重复', async () => {
    login()
    getSessionDetail.mockResolvedValueOnce({ session: SESSION, messages: [] }).mockResolvedValue({
      session: SESSION,
      messages: [
        {
          id: 6,
          sessionId: 1,
          seq: 1,
          role: 'user',
          content: '月饼的由来是什么？',
          status: 'done',
          createTime: '2026-11-08T02:10:00.000Z',
        },
        {
          id: 7,
          sessionId: 1,
          seq: 2,
          role: 'assistant',
          content: '我查一下站内资料。\n\n月饼的由来可以追溯到古代祭月。',
          status: 'done',
          createTime: '2026-11-08T02:10:01.000Z',
        },
      ],
    })
    ask.mockResolvedValue({ messageId: 7, sessionId: 1 })
    streamMessage.mockImplementation(
      async (
        messageId: number,
        handlers: {
          onSnapshot: (payload: unknown) => void
          onDelta: (payload: unknown) => void
          onDone: (payload: unknown) => void
        },
      ) => {
        handlers.onSnapshot({
          messageId,
          content: '我查一下站内资料。',
          phase: 'tool',
          status: 'streaming',
        })
        handlers.onSnapshot({
          messageId,
          content: '我查一下站内资料。\n\n月饼的由来',
          phase: 'writing',
          status: 'streaming',
        })
        handlers.onDelta({ messageId, content: '可以追溯到古代祭月。' })
        handlers.onDone({ messageId, status: 'done' })
      },
    )

    const wrapper = mountChat()
    await flushPromises()

    await wrapper.find('.chat__input').setValue('月饼的由来是什么？')
    await wrapper.find('.chat__send').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(ask).toHaveBeenCalledWith(1, '月饼的由来是什么？')
    expect(streamMessage).toHaveBeenCalledWith(7, expect.any(Object), expect.any(AbortSignal))
    expect(wrapper.findAll('.chat__message--assistant')).toHaveLength(1)
    expect(wrapper.find('.markdown-render').text()).toBe(
      '我查一下站内资料。\n\n月饼的由来可以追溯到古代祭月。',
    )
    expect(useChatStore().streaming).toBe(false)
  })

  it('审核不通过时弹窗提示且不追加消息', async () => {
    login()
    ask.mockRejectedValue(new ApiError(400, AUDIT_MESSAGE))

    const wrapper = mountChat()
    await flushPromises()

    await wrapper.find('.chat__input').setValue('今天天气怎么样？')
    await wrapper.find('.chat__send').trigger('click')
    await flushPromises()

    const chatStore = useChatStore()
    expect(chatStore.rejection?.kind).toBe('audit')
    expect(chatStore.rejection?.message).toBe(AUDIT_MESSAGE)
    expect(wrapper.findAll('.chat__message')).toHaveLength(0)
    expect(streamMessage).not.toHaveBeenCalled()
    expect(chatStore.messages).toHaveLength(0)
    expect((wrapper.find('.chat__input').element as HTMLTextAreaElement).value).toBe(
      '今天天气怎么样？',
    )
  })

  it('网络异常时用气泡提示且不追加消息', async () => {
    login()
    ask.mockRejectedValue(new Error('网络异常'))

    const wrapper = mountChat()
    await flushPromises()

    await wrapper.find('.chat__input').setValue('月饼的由来是什么？')
    await wrapper.find('.chat__send').trigger('click')
    await flushPromises()

    expect(toastItems.some((item) => item.message === '网络异常')).toBe(true)
    expect(wrapper.findAll('.chat__message')).toHaveLength(0)
    expect(useChatStore().messages).toHaveLength(0)
  })

  it('进入会话时自动续看仍在生成的消息', async () => {
    login()
    const streamingDetail = {
      session: SESSION,
      messages: [
        {
          id: 10,
          sessionId: 1,
          seq: 1,
          role: 'user',
          content: '月饼怎么做好吃？',
          status: 'done',
          createTime: '2026-11-08T02:10:00.000Z',
        },
        {
          id: 11,
          sessionId: 1,
          seq: 2,
          role: 'assistant',
          content: '',
          status: 'streaming',
          createTime: '2026-11-08T02:10:01.000Z',
        },
      ],
    }
    const doneDetail = {
      session: SESSION,
      messages: [
        streamingDetail.messages[0],
        {
          ...streamingDetail.messages[1],
          content: '选好莲蓉与咸蛋黄，烤到金黄。',
          status: 'done',
        },
      ],
    }
    getSessionDetail.mockResolvedValueOnce(streamingDetail).mockResolvedValueOnce(doneDetail)
    streamMessage.mockImplementation(
      async (
        messageId: number,
        handlers: {
          onSnapshot: (payload: unknown) => void
          onDelta: (payload: unknown) => void
          onDone: (payload: unknown) => void
        },
      ) => {
        handlers.onSnapshot({
          messageId,
          content: '选好莲蓉',
          phase: 'writing',
          status: 'streaming',
        })
        handlers.onDelta({ messageId, content: '与咸蛋黄，烤到金黄。' })
        handlers.onDone({ messageId, status: 'done' })
      },
    )

    const wrapper = mountChat()
    await flushPromises()
    await flushPromises()

    expect(streamMessage).toHaveBeenCalledWith(11, expect.any(Object), expect.any(AbortSignal))
    expect(wrapper.text()).toContain('选好莲蓉与咸蛋黄，烤到金黄。')
  })
})
