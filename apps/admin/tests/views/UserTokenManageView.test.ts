/** 用户会话页测试：加载会话列表、用户筛选透传、吊销确认交互 */
import { flushPromises, mount } from '@vue/test-utils'
import { NDialogProvider, NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

vi.mock('../../src/api/userTokens', () => ({
  listUserTokens: vi.fn(),
  revokeUserToken: vi.fn(),
}))
vi.mock('../../src/api/users', () => ({
  listUsers: vi.fn(),
}))

import * as userTokensApi from '../../src/api/userTokens'
import * as usersApi from '../../src/api/users'
import UserTokenManageView from '../../src/views/UserTokenManageView.vue'

/** 会话响应对象 */
const tokenRow = {
  id: 3,
  userId: 2,
  userName: 'tester',
  tokenPrefix: 'abcdefgh',
  loginIp: '203.0.113.7',
  loginUa: 'Mozilla/5.0',
  createTime: '2026-11-05T01:00:00.000Z',
  lastActiveTime: '2026-11-05T02:00:00.000Z',
  expireTime: '2026-11-12T01:00:00.000Z',
}

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () =>
          h(NDialogProvider, null, {
            default: () => h(NMessageProvider, null, { default: () => h(UserTokenManageView) }),
          })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

describe('UserTokenManageView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
    vi.mocked(usersApi.listUsers).mockResolvedValue({ list: [], total: 0, page: 1, pageSize: 100 })
  })

  it('挂载时按默认分页加载会话并渲染列表', async () => {
    vi.mocked(userTokensApi.listUserTokens).mockResolvedValue({
      list: [tokenRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    const wrapper = mountView()
    await flushPromises()

    expect(userTokensApi.listUserTokens).toHaveBeenCalledWith(1, 20, undefined)
    expect(wrapper.text()).toContain('用户会话')
    expect(wrapper.text()).toContain('abcdefgh…')
    expect(wrapper.text()).toContain('203.0.113.7')
    wrapper.unmount()
  })

  it('吊销会话需要确认后才调用接口', async () => {
    vi.mocked(userTokensApi.listUserTokens).mockResolvedValue({
      list: [tokenRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(userTokensApi.revokeUserToken).mockResolvedValue(undefined)
    const wrapper = mountView()
    await flushPromises()

    const revokeButton = wrapper.findAll('button').find((button) => button.text() === '吊销')!
    await revokeButton.trigger('click')
    await flushPromises()

    expect(userTokensApi.revokeUserToken).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('确定吊销用户「tester」的会话')

    const confirmButton = Array.from(document.querySelectorAll('.n-dialog button')).find(
      (button) => button.textContent?.trim() === '吊销',
    ) as HTMLButtonElement
    confirmButton.click()
    await flushPromises()

    expect(userTokensApi.revokeUserToken).toHaveBeenCalledWith(3)
    wrapper.unmount()
  })

  it('切换用户筛选时从第一页重新加载', async () => {
    vi.mocked(userTokensApi.listUserTokens).mockResolvedValue({
      list: [],
      total: 0,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(usersApi.listUsers).mockResolvedValue({
      list: [{ id: 2, name: 'tester', createTime: '2026-11-05T01:00:00.000Z' }],
      total: 1,
      page: 1,
      pageSize: 100,
    })
    const wrapper = mountView()
    await flushPromises()

    const select = wrapper.findComponent({ name: 'Select' })
    select.vm.$emit('update:value', 2)
    await flushPromises()

    expect(userTokensApi.listUserTokens).toHaveBeenLastCalledWith(1, 20, 2)
    wrapper.unmount()
  })
})
