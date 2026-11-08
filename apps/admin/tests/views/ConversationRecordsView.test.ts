/** 对话记录页测试：会话列表渲染、用户筛选、详情抽屉打开与消息展示 */
import { flushPromises, mount } from '@vue/test-utils'
import { NDialogProvider, NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

vi.mock('../../src/api/chat', () => ({
  listPrompts: vi.fn(),
  createPrompt: vi.fn(),
  updatePrompt: vi.fn(),
  enablePrompt: vi.fn(),
  disablePrompt: vi.fn(),
  deletePrompt: vi.fn(),
  listSessions: vi.fn(),
  getSessionDetail: vi.fn(),
  deleteSession: vi.fn(),
}))

import * as chatApi from '../../src/api/chat'
import ConversationRecordsView from '../../src/views/ConversationRecordsView.vue'

/** 会话列表行 */
const sessionRow = {
  id: 11,
  userId: 7,
  title: '广式月饼制作技艺',
  banned: false,
  createTime: '2026-11-05T01:00:00.000Z',
  updateTime: '2026-11-05T02:00:00.000Z',
}

/** 会话详情中的三类消息 */
const detailMessages = [
  {
    id: 1,
    sessionId: 11,
    seq: 1,
    role: 'user' as const,
    content: '月饼的起源是什么？',
    reasoning: null,
    toolCalls: null,
    toolCallId: null,
    status: 'done' as const,
    createTime: '2026-11-05T01:00:00.000Z',
  },
  {
    id: 2,
    sessionId: 11,
    seq: 2,
    role: 'assistant' as const,
    content: '广式月饼起源于清末的广州茶楼。',
    reasoning: '先检索文档再总结',
    toolCalls: null,
    toolCallId: null,
    status: 'aborted' as const,
    createTime: '2026-11-05T01:00:10.000Z',
  },
  {
    id: 3,
    sessionId: 11,
    seq: 3,
    role: 'tool' as const,
    content: '{"docId":1,"title":"广式月饼"}',
    reasoning: null,
    toolCalls: null,
    toolCallId: 'call_abc',
    status: 'done' as const,
    createTime: '2026-11-05T01:00:20.000Z',
  },
]

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () =>
          h(NDialogProvider, null, {
            default: () => h(NMessageProvider, null, { default: () => h(ConversationRecordsView) }),
          })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

describe('ConversationRecordsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
    vi.mocked(chatApi.listSessions).mockResolvedValue({
      list: [],
      total: 0,
      page: 1,
      pageSize: 20,
    })
  })

  it('挂载时按默认分页加载会话并渲染列表', async () => {
    vi.mocked(chatApi.listSessions).mockResolvedValue({
      list: [sessionRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    const wrapper = mountView()
    await flushPromises()

    expect(chatApi.listSessions).toHaveBeenCalledWith(1, 20, undefined)
    expect(wrapper.text()).toContain('对话记录')
    expect(wrapper.text()).toContain('广式月饼制作技艺')
    wrapper.unmount()
  })

  it('按用户 ID 筛选时从第一页重新加载', async () => {
    const wrapper = mountView()
    await flushPromises()

    const input = wrapper.find('input')
    await input.setValue('7')
    await input.trigger('keyup.enter')
    await flushPromises()

    expect(chatApi.listSessions).toHaveBeenLastCalledWith(1, 20, 7)
    wrapper.unmount()
  })

  it('点击查看打开抽屉并展示消息全过程', async () => {
    vi.mocked(chatApi.listSessions).mockResolvedValue({
      list: [sessionRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(chatApi.getSessionDetail).mockResolvedValue({
      session: sessionRow,
      messages: detailMessages,
    })
    const wrapper = mountView()
    await flushPromises()

    const detailButton = wrapper.findAll('button').find((button) => button.text() === '查看')!
    await detailButton.trigger('click')
    await flushPromises()

    expect(chatApi.getSessionDetail).toHaveBeenCalledWith(11)
    const text = document.body.textContent ?? ''
    expect(text).toContain('用户')
    expect(text).toContain('月饼的起源是什么？')
    expect(text).toContain('助手')
    expect(text).toContain('广式月饼起源于清末的广州茶楼。')
    expect(text).toContain('已中断')
    expect(text).toContain('思维链')
    expect(text).toContain('call_abc')
    expect(text).toContain('{"docId":1,"title":"广式月饼"}')
    wrapper.unmount()
  })
})
