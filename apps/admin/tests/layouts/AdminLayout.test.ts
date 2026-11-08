/** 主界面布局测试：品牌标题、当前管理员与菜单项 */
import { mount } from '@vue/test-utils'
import { NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

const push = vi.fn()
const replace = vi.fn()

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/docs' }),
  useRouter: () => ({ push, replace }),
}))

import AdminLayout from '../../src/layouts/AdminLayout.vue'
import { useAuthStore } from '../../src/stores/auth'

let pinia: Pinia

function mountLayout() {
  return mount(
    defineComponent({
      setup() {
        return () => h(NMessageProvider, null, { default: () => h(AdminLayout) })
      },
    }),
    { global: { plugins: [pinia], stubs: { RouterView: true } } },
  )
}

describe('AdminLayout', () => {
  beforeEach(() => {
    localStorage.clear()
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
  })

  it('渲染品牌标题、当前管理员与全部菜单项', () => {
    useAuthStore().admin = { id: 1, name: 'admin', createTime: '2026-11-04T00:00:00.000Z' }
    const wrapper = mountLayout()
    const text = wrapper.text()

    expect(text).toContain('月饼映匠心 · 管理后台')
    expect(text).toContain('admin')
    expect(text).toContain('文档管理')
    expect(text).toContain('管理员管理')
    expect(text).toContain('对话记录')
    expect(text).toContain('提示词管理')
    expect(text).toContain('打卡记录')
  })
})
