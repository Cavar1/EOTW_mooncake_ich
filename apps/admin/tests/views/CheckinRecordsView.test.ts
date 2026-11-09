/** 打卡记录页测试：完成总人数、记录列表渲染、按用户筛选 */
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
import CheckinRecordsView from '../../src/views/CheckinRecordsView.vue'

const pageResult = {
  summary: { totalCheckins: 6 },
  total: 2,
  page: 1,
  pageSize: 20,
  list: [
    { userId: 7, userName: '小明', checkinTime: '2026-11-08T01:00:00.000Z' },
    { userId: 9, userName: null, checkinTime: '2026-11-08T02:00:00.000Z' },
  ],
}

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () => h(NMessageProvider, null, { default: () => h(CheckinRecordsView) })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

describe('CheckinRecordsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
    vi.mocked(interactionsApi.getCheckinStats).mockResolvedValue(pageResult)
  })

  it('挂载时加载打卡记录并渲染总人数与列表', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(interactionsApi.getCheckinStats).toHaveBeenCalledWith(1, 20, undefined)
    expect(wrapper.text()).toContain('打卡记录')
    expect(wrapper.text()).toContain('完成打卡人数')
    expect(wrapper.text()).toContain('6')
    expect(wrapper.text()).toContain('小明')
    expect(wrapper.text()).toContain('-')
    wrapper.unmount()
  })

  it('按用户 ID 筛选时从第一页重新加载', async () => {
    const wrapper = mountView()
    await flushPromises()

    const input = wrapper.find('input')
    await input.setValue('7')
    await input.trigger('keyup.enter')
    await flushPromises()

    expect(interactionsApi.getCheckinStats).toHaveBeenLastCalledWith(1, 20, 7)
    wrapper.unmount()
  })

  it('旧的全局请求后返回时不覆盖新的用户筛选结果', async () => {
    let resolveInitial!: (value: typeof pageResult) => void
    const filteredResult = {
      ...pageResult,
      total: 1,
      list: [{ userId: 7, userName: '新筛选用户', checkinTime: '2026-11-08T03:00:00.000Z' }],
    }
    vi.mocked(interactionsApi.getCheckinStats)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInitial = resolve
          }),
      )
      .mockResolvedValue(filteredResult)
    const wrapper = mountView()
    const input = wrapper.find('input')
    await input.setValue('7')
    await input.trigger('keyup.enter')
    await flushPromises()

    expect(wrapper.text()).toContain('新筛选用户')
    resolveInitial(pageResult)
    await flushPromises()

    expect(wrapper.text()).toContain('新筛选用户')
    expect(wrapper.text()).not.toContain('小明')
    wrapper.unmount()
  })
})
