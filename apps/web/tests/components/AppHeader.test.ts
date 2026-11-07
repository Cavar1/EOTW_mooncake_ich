/** 顶部导航栏测试：导航项、激活态与用户入口 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue-router', () => ({
  RouterLink: {
    props: ['to'],
    template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>',
  },
  useRoute: () => ({ path: '/' }),
  useRouter: () => ({ push: vi.fn() }),
}))

import AppHeader from '../../src/components/AppHeader.vue'
import { useAuthStore } from '../../src/stores/auth'

let pinia: Pinia

function mountHeader() {
  return mount(AppHeader, { global: { plugins: [pinia] } })
}

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
})

describe('AppHeader', () => {
  it('渲染品牌、导航项与用户入口', () => {
    const wrapper = mountHeader()
    expect(wrapper.text()).toContain('月饼映匠心')
    expect(wrapper.text()).toContain('文章')
    expect(wrapper.text()).toContain('提问')
    expect(wrapper.text()).toContain('签到')
    expect(wrapper.text()).toContain('用户')
  })

  it('未登录时点击用户区触发 open-auth', async () => {
    const wrapper = mountHeader()
    await wrapper.find('.header__user-btn').trigger('click')
    expect(wrapper.emitted('open-auth')).toHaveLength(1)
  })

  it('已登录时显示用户名并可退出', async () => {
    const store = useAuthStore()
    store.user = { id: 1, name: '阿饼' }
    store.loggedIn = true
    const wrapper = mountHeader()
    expect(wrapper.text()).toContain('阿饼')
    await wrapper.find('.header__user-btn').trigger('click')
    expect(wrapper.find('.header__menu').exists()).toBe(true)
  })
})
