/** 用户管理页测试：加载用户列表、删除与吊销会话的确认交互 */
import { flushPromises, mount } from '@vue/test-utils'
import { NDialogProvider, NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

vi.mock('../../src/api/users', () => ({
  listUsers: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  revokeUserTokens: vi.fn(),
}))

import * as usersApi from '../../src/api/users'
import UserManageView from '../../src/views/UserManageView.vue'

/** 用户响应对象 */
const userRow = {
  id: 2,
  name: 'tester',
  createTime: '2026-11-05T01:00:00.000Z',
}

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () =>
          h(NDialogProvider, null, {
            default: () => h(NMessageProvider, null, { default: () => h(UserManageView) }),
          })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

/** 在弹窗中确认指定文案的按钮 */
function clickDialogButton(label: string): void {
  const button = Array.from(document.querySelectorAll('.n-dialog button')).find(
    (item) => item.textContent?.trim() === label,
  ) as HTMLButtonElement
  button.click()
}

describe('UserManageView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('挂载时按默认分页加载用户并渲染列表', async () => {
    vi.mocked(usersApi.listUsers).mockResolvedValue({
      list: [userRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    const wrapper = mountView()
    await flushPromises()

    expect(usersApi.listUsers).toHaveBeenCalledWith(1, 20)
    expect(wrapper.text()).toContain('用户管理')
    expect(wrapper.text()).toContain('tester')
    wrapper.unmount()
  })

  it('删除用户需要确认后才调用接口', async () => {
    vi.mocked(usersApi.listUsers).mockResolvedValue({
      list: [userRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(usersApi.deleteUser).mockResolvedValue(undefined)
    const wrapper = mountView()
    await flushPromises()

    const deleteButton = wrapper.findAll('button').find((button) => button.text() === '删除')!
    await deleteButton.trigger('click')
    await flushPromises()

    expect(usersApi.deleteUser).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('确定删除用户「tester」')

    clickDialogButton('删除')
    await flushPromises()

    expect(usersApi.deleteUser).toHaveBeenCalledWith(2)
    wrapper.unmount()
  })

  it('吊销全部会话需要确认后才调用接口', async () => {
    vi.mocked(usersApi.listUsers).mockResolvedValue({
      list: [userRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(usersApi.revokeUserTokens).mockResolvedValue(undefined)
    const wrapper = mountView()
    await flushPromises()

    const revokeButton = wrapper.findAll('button').find((button) => button.text() === '吊销会话')!
    await revokeButton.trigger('click')
    await flushPromises()

    expect(usersApi.revokeUserTokens).not.toHaveBeenCalled()

    clickDialogButton('吊销')
    await flushPromises()

    expect(usersApi.revokeUserTokens).toHaveBeenCalledWith(2)
    wrapper.unmount()
  })
})
