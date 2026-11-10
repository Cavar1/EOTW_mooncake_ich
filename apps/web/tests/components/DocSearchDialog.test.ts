/** 文章搜索弹窗测试：确认性搜索、结果渲染与分类映射、关键词高亮、跳转并关闭 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DocSearchDialog from '../../src/components/DocSearchDialog.vue'
import { useDocNavStore } from '../../src/stores/docs'
import * as docApi from '../../src/api/docs'

const push = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: () => ({ push }),
  useRoute: () => ({ params: { id: '1' } }),
}))
vi.mock('../../src/api/docs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/api/docs')>()
  return { ...actual, searchDocs: vi.fn() }
})
vi.mock('../../src/utils/toast', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

const hit = { id: 9, docTitle: '广式莲蓉月饼', docCategoryId: 2, excerpt: '…选用莲蓉炒制…' }

function mountDialog() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const docNavStore = useDocNavStore()
  docNavStore.categories = [{ id: 2, categoryName: '月饼工艺' }]
  return mount(DocSearchDialog, {
    props: { visible: true },
    global: { plugins: [pinia], stubs: { teleport: true } },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('DocSearchDialog', () => {
  it('确认性搜索：输入不触发，提交后才请求并渲染结果', async () => {
    vi.mocked(docApi.searchDocs).mockResolvedValue([hit])
    const wrapper = mountDialog()

    await wrapper.find('.doc-search__input').setValue('莲蓉')
    expect(docApi.searchDocs).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('输入关键词')

    await wrapper.find('.doc-search__form').trigger('submit')
    await flushPromises()

    expect(docApi.searchDocs).toHaveBeenCalledWith('莲蓉')
    expect(wrapper.text()).toContain('广式莲蓉月饼')
    // 分类名由 docNavStore 映射
    expect(wrapper.find('.doc-search__item-category').text()).toBe('月饼工艺')
  })

  it('标题与节选中的关键词用 <mark> 高亮', async () => {
    vi.mocked(docApi.searchDocs).mockResolvedValue([hit])
    const wrapper = mountDialog()

    await wrapper.find('.doc-search__input').setValue('莲蓉')
    await wrapper.find('.doc-search__form').trigger('submit')
    await flushPromises()

    const marks = wrapper.findAll('mark')
    expect(marks.length).toBe(2)
    expect(marks.every((mark) => mark.text() === '莲蓉')).toBe(true)
  })

  it('空结果显示提示', async () => {
    vi.mocked(docApi.searchDocs).mockResolvedValue([])
    const wrapper = mountDialog()

    await wrapper.find('.doc-search__input').setValue('不存在')
    await wrapper.find('.doc-search__form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('没有找到相关文章')
  })

  it('点击结果跳转对应文章并关闭弹窗', async () => {
    vi.mocked(docApi.searchDocs).mockResolvedValue([hit])
    const wrapper = mountDialog()

    await wrapper.find('.doc-search__input').setValue('莲蓉')
    await wrapper.find('.doc-search__form').trigger('submit')
    await flushPromises()
    await wrapper.find('.doc-search__item').trigger('click')

    expect(push).toHaveBeenCalledWith('/docs/9')
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
  })

  it('点击当前文章的结果只关闭弹窗，不重复跳转', async () => {
    vi.mocked(docApi.searchDocs).mockResolvedValue([{ ...hit, id: 1 }])
    const wrapper = mountDialog()

    await wrapper.find('.doc-search__input').setValue('莲蓉')
    await wrapper.find('.doc-search__form').trigger('submit')
    await flushPromises()
    await wrapper.find('.doc-search__item').trigger('click')

    expect(push).not.toHaveBeenCalled()
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
  })

  it('搜索失败时提示且不影响已有结果区状态', async () => {
    vi.mocked(docApi.searchDocs).mockRejectedValue(new Error('网络错误'))
    const wrapper = mountDialog()

    await wrapper.find('.doc-search__input').setValue('莲蓉')
    await wrapper.find('.doc-search__form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('输入关键词')
  })
})
