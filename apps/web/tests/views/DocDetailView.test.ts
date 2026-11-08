/** 文章详情页测试：读完上报、已读标识与未登录不打扰 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getDoc = vi.fn()
const getDocBody = vi.fn()
const pageDocs = vi.fn()
const listCategories = vi.fn()
const getReadState = vi.fn()
const reportRead = vi.fn()

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '1' }, path: '/docs/1' }),
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('../../src/api/docs', () => ({
  getDoc: (...args: unknown[]) => getDoc(...args),
  getDocBody: (...args: unknown[]) => getDocBody(...args),
  pageDocs: (...args: unknown[]) => pageDocs(...args),
}))

vi.mock('../../src/api/docCategories', () => ({
  listCategories: (...args: unknown[]) => listCategories(...args),
}))

vi.mock('../../src/api/checkin', () => ({
  getReadState: (...args: unknown[]) => getReadState(...args),
  reportRead: (...args: unknown[]) => reportRead(...args),
  getStatus: vi.fn(),
  complete: vi.fn(),
}))

vi.mock('markstream-vue', () => ({
  default: {
    name: 'MarkdownRender',
    props: ['content', 'final'],
    template: '<div class="markdown-render">{{ content }}</div>',
  },
}))

import DocDetailView from '../../src/views/DocDetailView.vue'
import { useAuthStore } from '../../src/stores/auth'

let pinia: Pinia

function mountView() {
  return mount(DocDetailView, {
    global: {
      plugins: [pinia],
      stubs: { DocSidebar: { template: '<div class="doc-sidebar-stub" />' } },
    },
  })
}

function login(): void {
  const authStore = useAuthStore()
  authStore.user = { id: 1, name: '阿饼' }
  authStore.loggedIn = true
}

beforeEach(() => {
  localStorage.clear()
  getDoc.mockReset().mockResolvedValue({
    id: 1,
    docTitle: '广式月饼',
    docCategoryId: 1,
    docReference: '来源',
    docReferenceLink: '',
  })
  getDocBody.mockReset().mockResolvedValue('月饼的正文')
  pageDocs.mockReset().mockResolvedValue({ list: [], total: 0, page: 1, pageSize: 100 })
  listCategories.mockReset().mockResolvedValue([])
  getReadState.mockReset().mockResolvedValue(false)
  reportRead.mockReset().mockResolvedValue({ readCount: 1 })
  pinia = createPinia()
  setActivePinia(pinia)
})

describe('DocDetailView 打卡阅读上报', () => {
  it('登录用户内容不足一屏时自动上报并显示已读完', async () => {
    login()
    const wrapper = mountView()
    await flushPromises()
    // jsdom 中滚动高度均为 0，视为已到底部
    expect(reportRead).toHaveBeenCalledWith(1)
    expect(wrapper.text()).toContain('已读完')

    // 再次滚动不重复上报
    await wrapper.find('.doc-page__content').trigger('scroll')
    expect(reportRead).toHaveBeenCalledTimes(1)
  })

  it('已读过的文章直接显示标识且不再上报', async () => {
    login()
    getReadState.mockResolvedValue(true)
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('已读完')
    expect(reportRead).not.toHaveBeenCalled()
  })

  it('未登录不查询、不上报、不显示标识', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(getReadState).not.toHaveBeenCalled()
    expect(reportRead).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('已读完')
  })
})
