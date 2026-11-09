/** 文章详情页测试：读完上报、已读标识与未登录不打扰 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getDoc = vi.fn()
const getDocBody = vi.fn()
const pageDocs = vi.fn()
const listCategories = vi.fn()
const getReadDocIds = vi.fn()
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
  getReadDocIds: (...args: unknown[]) => getReadDocIds(...args),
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
      stubs: {
        DocSidebar: {
          name: 'DocSidebar',
          props: ['activeCategoryId', 'activeDocId', 'readDocIds'],
          template: '<div class="doc-sidebar-stub" />',
        },
      },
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
  getReadDocIds.mockReset().mockResolvedValue([])
  reportRead.mockReset().mockResolvedValue({ readCount: 1 })
  pinia = createPinia()
  setActivePinia(pinia)
})

describe('DocDetailView 打卡阅读上报', () => {
  it('登录用户内容不足一屏时自动上报并立即更新已读状态', async () => {
    login()
    const wrapper = mountView()
    await flushPromises()
    // jsdom 中滚动高度均为 0，视为已到底部
    expect(reportRead).toHaveBeenCalledWith(1)
    expect(wrapper.text()).toContain('已读完')
    expect(wrapper.findComponent({ name: 'DocSidebar' }).props('readDocIds')).toEqual(new Set([1]))

    // 再次滚动不重复上报
    await wrapper.find('.doc-page__content').trigger('scroll')
    expect(reportRead).toHaveBeenCalledTimes(1)
  })

  it('历史已读文章直接显示标识并传给侧栏，不再上报', async () => {
    login()
    getReadDocIds.mockResolvedValue([1, 3])
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('已读完')
    expect(wrapper.findComponent({ name: 'DocSidebar' }).props('readDocIds')).toEqual(
      new Set([1, 3]),
    )
    expect(reportRead).not.toHaveBeenCalled()
  })

  it('未登录不查询、不上报、不显示标识', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(getReadDocIds).not.toHaveBeenCalled()
    expect(reportRead).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('已读完')
  })

  it('退出登录后清空侧栏已读状态', async () => {
    login()
    getReadDocIds.mockResolvedValue([1])
    const wrapper = mountView()
    await flushPromises()

    useAuthStore().markLoggedOut()
    await flushPromises()

    expect(wrapper.findComponent({ name: 'DocSidebar' }).props('readDocIds')).toEqual(new Set())
    expect(wrapper.text()).not.toContain('已读完')
  })
})
