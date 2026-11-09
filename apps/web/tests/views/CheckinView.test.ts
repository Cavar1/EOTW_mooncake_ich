/** 打卡页测试：未登录提示、进度展示、按钮三态与完成打卡 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getStatus = vi.fn()
const complete = vi.fn()

vi.mock('../../src/api/checkin', () => ({
  getStatus: (...args: unknown[]) => getStatus(...args),
  complete: (...args: unknown[]) => complete(...args),
  reportRead: vi.fn(),
  getReadState: vi.fn(),
}))

import CheckinView from '../../src/views/CheckinView.vue'
import { useAuthStore } from '../../src/stores/auth'
import { toastItems } from '../../src/utils/toast'

let pinia: Pinia

function mountView() {
  return mount(CheckinView, { global: { plugins: [pinia] } })
}

function login(): void {
  const authStore = useAuthStore()
  authStore.user = { id: 1, name: '阿饼' }
  authStore.loggedIn = true
}

/** 构造打卡状态 */
function status(overrides: Record<string, unknown> = {}) {
  return {
    readCount: 20,
    readTarget: 20,
    chatCount: 3,
    chatTarget: 3,
    completed: false,
    completedTime: null,
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.clear()
  getStatus.mockReset()
  complete.mockReset()
  toastItems.splice(0, toastItems.length)
  pinia = createPinia()
  setActivePinia(pinia)
})

describe('CheckinView', () => {
  it('未登录时提示登录且不请求状态', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('登录后即可开始打卡')
    expect(getStatus).not.toHaveBeenCalled()
    expect(wrapper.find('.checkin__submit').attributes('disabled')).toBeDefined()
  })

  it('展示进度，条件未满足时按钮禁用', async () => {
    login()
    getStatus.mockResolvedValue(status({ readCount: 12, chatCount: 1 }))
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('12 / 20')
    expect(wrapper.text()).toContain('1 / 3')
    expect(wrapper.find('.checkin__submit').attributes('disabled')).toBeDefined()
  })

  it('条件满足后按钮可点，完成打卡后进入已完成态', async () => {
    login()
    getStatus.mockResolvedValue(status())
    complete.mockResolvedValue(
      status({ completed: true, completedTime: '2026-11-09T02:30:00.000Z' }),
    )
    const wrapper = mountView()
    await flushPromises()

    const button = wrapper.find('.checkin__submit')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.text()).toBe('点击完成打卡')

    await button.trigger('click')
    await flushPromises()

    expect(complete).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.checkin__submit').text()).toBe('已完成打卡')
    expect(wrapper.find('.checkin__submit').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('完成打卡')
    expect(wrapper.text()).toContain('已于')
    expect(toastItems.some((item) => item.message === '打卡完成！')).toBe(true)
  })

  it('已完成的用户直接展示已完成态', async () => {
    login()
    getStatus.mockResolvedValue(
      status({ completed: true, completedTime: '2026-11-09T02:30:00.000Z' }),
    )
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('.checkin__submit').text()).toBe('已完成打卡')
    expect(wrapper.find('.checkin__submit').attributes('disabled')).toBeDefined()
  })
})
