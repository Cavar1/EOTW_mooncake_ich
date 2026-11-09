/** 对话统计页测试：汇总数字、排行与明细两种表格形态、用户筛选 */
import { flushPromises, mount } from '@vue/test-utils'
import { NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

vi.mock('../../src/api/interactions', () => ({
  getReadStats: vi.fn(),
  getChatStats: vi.fn(),
  getCheckinStats: vi.fn(),
}))

import * as interactionsApi from '../../src/api/interactions'
import InteractionChatsView from '../../src/views/InteractionChatsView.vue'

const aggregateStats = {
  mode: 'aggregate' as const,
  summary: { totalChats: 9, chatUserCount: 2 },
  total: 2,
  page: 1,
  pageSize: 20,
  list: [{ userId: 7, userName: '小明', chatCount: 3, lastChatTime: '2026-11-08T01:00:00.000Z' }],
}

const recordsStats = {
  mode: 'records' as const,
  summary: { totalChats: 9, chatUserCount: 2 },
  total: 1,
  page: 1,
  pageSize: 20,
  list: [{ messageId: 11, chatTime: '2026-11-08T02:00:00.000Z' }],
}

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () => h(NMessageProvider, null, { default: () => h(InteractionChatsView) })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

describe('InteractionChatsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
    vi.mocked(interactionsApi.getChatStats).mockResolvedValue(aggregateStats)
  })

  it('挂载时加载全局排行并渲染汇总数字', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(interactionsApi.getChatStats).toHaveBeenCalledWith(1, 20, undefined)
    expect(wrapper.text()).toContain('对话统计')
    expect(wrapper.text()).toContain('有效对话次数')
    expect(wrapper.text()).toContain('小明')
    expect(wrapper.text()).toContain('有效对话次数')
    wrapper.unmount()
  })

  it('按用户 ID 筛选时切换到明细形态并从第一页加载', async () => {
    vi.mocked(interactionsApi.getChatStats).mockResolvedValue(recordsStats)
    const wrapper = mountView()
    await flushPromises()

    const input = wrapper.find('input')
    await input.setValue('7')
    await input.trigger('keyup.enter')
    await flushPromises()

    expect(interactionsApi.getChatStats).toHaveBeenLastCalledWith(1, 20, 7)
    expect(wrapper.text()).toContain('消息 ID')
    wrapper.unmount()
  })

  it('用户名为 null 时显示占位符', async () => {
    vi.mocked(interactionsApi.getChatStats).mockResolvedValue({
      ...aggregateStats,
      list: [{ userId: 9, userName: null, chatCount: 1, lastChatTime: '2026-11-08T03:00:00.000Z' }],
    })
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('-')
    wrapper.unmount()
  })

  it('旧的全局请求后返回时不覆盖新的用户明细', async () => {
    let resolveInitial!: (value: typeof aggregateStats) => void
    vi.mocked(interactionsApi.getChatStats)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInitial = resolve
          }),
      )
      .mockResolvedValue(recordsStats)
    const wrapper = mountView()
    const input = wrapper.find('input')
    await input.setValue('7')
    await input.trigger('keyup.enter')
    await flushPromises()

    expect(wrapper.text()).toContain('消息 ID')
    resolveInitial(aggregateStats)
    await flushPromises()

    expect(wrapper.text()).toContain('消息 ID')
    expect(wrapper.text()).not.toContain('小明')
    wrapper.unmount()
  })
})
