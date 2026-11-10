/** 管理员管理页测试：加载列表与按用户名查找 */
import { flushPromises, mount } from '@vue/test-utils'
import { NDialogProvider, NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

vi.mock('../../src/api/admins', () => ({
  listAdmins: vi.fn(),
  createAdmin: vi.fn(),
  updateAdmin: vi.fn(),
  deleteAdmin: vi.fn(),
}))
vi.mock('../../src/api/tokens', () => ({
  revokeAdminTokens: vi.fn(),
}))

import * as adminsApi from '../../src/api/admins'
import AdminManageView from '../../src/views/AdminManageView.vue'

/** 管理员响应对象 */
const adminRow = {
  id: 2,
  name: 'root',
  createTime: '2026-11-05T01:00:00.000Z',
}

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () =>
          h(NDialogProvider, null, {
            default: () => h(NMessageProvider, null, { default: () => h(AdminManageView) }),
          })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

describe('AdminManageView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('挂载时按默认分页加载管理员并渲染列表', async () => {
    vi.mocked(adminsApi.listAdmins).mockResolvedValue({
      list: [adminRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    const wrapper = mountView()
    await flushPromises()

    expect(adminsApi.listAdmins).toHaveBeenCalledWith(1, 20, undefined)
    expect(wrapper.text()).toContain('管理员管理')
    expect(wrapper.text()).toContain('root')
    wrapper.unmount()
  })

  it('输入关键词查询时请求带 name 并回到第 1 页', async () => {
    vi.mocked(adminsApi.listAdmins).mockResolvedValue({
      list: [adminRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    const wrapper = mountView()
    await flushPromises()

    const input = wrapper.find('input[placeholder="按用户名查找"]')
    await input.setValue('ro')
    const searchButton = wrapper.findAll('button').find((button) => button.text() === '查询')!
    await searchButton.trigger('click')
    await flushPromises()

    expect(adminsApi.listAdmins).toHaveBeenLastCalledWith(1, 20, 'ro')
    wrapper.unmount()
  })

  it('清空关键词后恢复不带 name 查询', async () => {
    vi.mocked(adminsApi.listAdmins).mockResolvedValue({
      list: [adminRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    const wrapper = mountView()
    await flushPromises()

    const input = wrapper.find('input[placeholder="按用户名查找"]')
    await input.setValue('ro')
    await input.trigger('keyup.enter')
    await flushPromises()
    expect(adminsApi.listAdmins).toHaveBeenLastCalledWith(1, 20, 'ro')

    await input.setValue('')
    await input.trigger('keyup.enter')
    await flushPromises()
    expect(adminsApi.listAdmins).toHaveBeenLastCalledWith(1, 20, undefined)
    wrapper.unmount()
  })
})
