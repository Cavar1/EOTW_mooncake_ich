/** 文章浏览统计页测试：汇总数字、排行与明细两种表格形态、用户筛选 */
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
import InteractionReadsView from '../../src/views/InteractionReadsView.vue'

const aggregateStats = {
  mode: 'aggregate' as const,
  summary: { totalReads: 30, readUserCount: 4, readDocCount: 12 },
  total: 12,
  page: 1,
  pageSize: 20,
  list: [
    {
      docId: 1,
      title: '广式月饼源流',
      readCount: 5,
      lastReadTime: '2026-11-08T01:00:00.000Z',
    },
  ],
}

const recordsStats = {
  mode: 'records' as const,
  summary: { totalReads: 30, readUserCount: 4, readDocCount: 12 },
  total: 3,
  page: 1,
  pageSize: 20,
  list: [{ docId: 2, title: '馅料工艺', readTime: '2026-11-08T02:00:00.000Z' }],
}

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () => h(NMessageProvider, null, { default: () => h(InteractionReadsView) })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

describe('InteractionReadsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
    vi.mocked(interactionsApi.getReadStats).mockResolvedValue(aggregateStats)
  })

  it('挂载时加载全局排行并渲染汇总数字', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(interactionsApi.getReadStats).toHaveBeenCalledWith(1, 20, undefined)
    expect(wrapper.text()).toContain('文章浏览统计')
    expect(wrapper.text()).toContain('读完人次')
    expect(wrapper.text()).toContain('30')
    expect(wrapper.text()).toContain('广式月饼源流')
    expect(wrapper.text()).toContain('读完人数')
    wrapper.unmount()
  })

  it('按用户 ID 筛选时切换到明细形态并从第一页加载', async () => {
    vi.mocked(interactionsApi.getReadStats).mockResolvedValue(recordsStats)
    const wrapper = mountView()
    await flushPromises()

    const input = wrapper.find('input')
    await input.setValue('7')
    await input.trigger('keyup.enter')
    await flushPromises()

    expect(interactionsApi.getReadStats).toHaveBeenLastCalledWith(1, 20, 7)
    expect(wrapper.text()).toContain('馅料工艺')
    expect(wrapper.text()).toContain('读完时间')
    wrapper.unmount()
  })

  it('旧的全局请求后返回时不覆盖新的用户明细', async () => {
    let resolveInitial!: (value: typeof aggregateStats) => void
    vi.mocked(interactionsApi.getReadStats)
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

    expect(wrapper.text()).toContain('馅料工艺')
    resolveInitial(aggregateStats)
    await flushPromises()

    expect(wrapper.text()).toContain('馅料工艺')
    expect(wrapper.text()).not.toContain('广式月饼源流')
    wrapper.unmount()
  })
})
