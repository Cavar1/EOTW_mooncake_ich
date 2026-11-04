/** 登录页测试：表单校验、登录成功跳转、失败提示 */
import { flushPromises, mount } from '@vue/test-utils'
import { NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

const replace = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace }),
}))

vi.mock('../../src/api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  status: vi.fn(),
}))

import * as authApi from '../../src/api/auth'
import LoginView from '../../src/views/LoginView.vue'

function mountLogin() {
  return mount(
    defineComponent({
      setup() {
        return () => h(NMessageProvider, null, { default: () => h(LoginView) })
      },
    }),
    { global: { plugins: [createPinia()] } },
  )
}

describe('LoginView', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('登录成功后跳转概览页', async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      token: 'token-1',
      admin: { id: 1, name: 'admin', createTime: '2026-11-04T00:00:00.000Z' },
    })
    const wrapper = mountLogin()
    const inputs = wrapper.findAll('input')

    await inputs[0]!.setValue('admin')
    await inputs[1]!.setValue('secret')
    await wrapper
      .findAll('button')
      .find((button) => button.text().includes('登录'))!
      .trigger('click')
    await flushPromises()

    expect(authApi.login).toHaveBeenCalledWith('admin', 'secret')
    expect(replace).toHaveBeenCalledWith({ name: 'home' })
  })

  it('用户名或密码为空时不发起登录请求', async () => {
    const wrapper = mountLogin()

    await wrapper.find('button').trigger('click')
    await flushPromises()

    expect(authApi.login).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })

  it('登录失败时不跳转', async () => {
    vi.mocked(authApi.login).mockRejectedValue(new Error('用户名或密码错误'))
    const wrapper = mountLogin()
    const inputs = wrapper.findAll('input')

    await inputs[0]!.setValue('admin')
    await inputs[1]!.setValue('secret')
    await wrapper
      .findAll('button')
      .find((button) => button.text().includes('登录'))!
      .trigger('click')
    await flushPromises()

    expect(replace).not.toHaveBeenCalled()
  })
})
