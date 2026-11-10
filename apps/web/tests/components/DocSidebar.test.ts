/** 文档侧栏测试：已读与选中样式类名 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DocSidebar from '../../src/components/DocSidebar.vue'
import { useDocNavStore } from '../../src/stores/docs'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ params: {} }),
}))

let pinia: Pinia

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
})

describe('DocSidebar 已读提示', () => {
  it('已读文章添加深色文字类，选中态独立保留', async () => {
    const docNavStore = useDocNavStore()
    docNavStore.categories = [{ id: 1, categoryName: '月饼历史' }]
    docNavStore.categoriesLoaded = true
    docNavStore.docsByCategory = new Map([
      [
        1,
        [
          {
            id: 1,
            docTitle: '广式月饼源流',
            docCategoryId: 1,
            docReference: '',
            docReferenceLink: '',
          },
          {
            id: 2,
            docTitle: '饼皮工艺',
            docCategoryId: 1,
            docReference: '',
            docReferenceLink: '',
          },
        ],
      ],
    ])

    const wrapper = mount(DocSidebar, {
      props: { activeDocId: 2, readDocIds: new Set([1]) },
      global: { plugins: [pinia] },
    })
    await flushPromises()

    const buttons = wrapper.findAll('.doc-sidebar__doc')
    expect(buttons[0]?.classes()).toContain('doc-sidebar__doc--read')
    expect(buttons[0]?.classes()).not.toContain('doc-sidebar__doc--active')
    expect(buttons[1]?.classes()).toContain('doc-sidebar__doc--active')
    expect(buttons[1]?.classes()).not.toContain('doc-sidebar__doc--read')
  })
})
