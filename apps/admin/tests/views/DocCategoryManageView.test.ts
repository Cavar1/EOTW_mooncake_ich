/** 文档分类管理页测试：列表渲染、新增提交、编辑回填、删除确认交互 */
import { flushPromises, mount } from '@vue/test-utils'
import { NDialogProvider, NMessageProvider } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

vi.mock('../../src/api/docCategories', () => ({
  listCategories: vi.fn(),
  getCategory: vi.fn(),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  deleteCategory: vi.fn(),
}))

import * as docCategoriesApi from '../../src/api/docCategories'
import DocCategoryManageView from '../../src/views/DocCategoryManageView.vue'

/** 分类列表行 */
const categoryRow = { id: 1, categoryName: '历史发展', docCount: 3 }

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () =>
          h(NDialogProvider, null, {
            default: () => h(NMessageProvider, null, { default: () => h(DocCategoryManageView) }),
          })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

describe('DocCategoryManageView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('挂载时加载分类列表并展示文档数', async () => {
    vi.mocked(docCategoriesApi.listCategories).mockResolvedValue([categoryRow])
    const wrapper = mountView()
    await flushPromises()

    expect(docCategoriesApi.listCategories).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('历史发展')
    expect(wrapper.text()).toContain('3')
    wrapper.unmount()
  })

  it('新增分类时提交填写的分类名', async () => {
    vi.mocked(docCategoriesApi.listCategories).mockResolvedValue([])
    vi.mocked(docCategoriesApi.createCategory).mockResolvedValue({
      id: 2,
      categoryName: '现代传承',
    })
    const wrapper = mountView()
    await flushPromises()

    const createButton = wrapper.findAll('button').find((button) => button.text() === '新增分类')!
    await createButton.trigger('click')
    await flushPromises()

    // 弹窗内容被 teleport 到 body，需从 document 上取输入框与保存按钮
    const input = document.querySelector('input') as HTMLInputElement
    input.value = '现代传承'
    input.dispatchEvent(new Event('input'))
    await flushPromises()

    const saveButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '保存',
    ) as HTMLButtonElement
    saveButton.click()
    await flushPromises()

    expect(docCategoriesApi.createCategory).toHaveBeenCalledWith('现代传承')
    wrapper.unmount()
  })

  it('编辑时先读取单个分类再回填表单', async () => {
    vi.mocked(docCategoriesApi.listCategories).mockResolvedValue([categoryRow])
    vi.mocked(docCategoriesApi.getCategory).mockResolvedValue({
      id: 1,
      categoryName: '历史发展',
    })
    const wrapper = mountView()
    await flushPromises()

    const editButton = wrapper.findAll('button').find((button) => button.text() === '编辑')!
    await editButton.trigger('click')
    await flushPromises()

    expect(docCategoriesApi.getCategory).toHaveBeenCalledWith(1)
    expect((document.querySelector('input') as HTMLInputElement).value).toBe('历史发展')
    wrapper.unmount()
  })

  it('删除分类需要确认后才调用接口', async () => {
    vi.mocked(docCategoriesApi.listCategories).mockResolvedValue([categoryRow])
    vi.mocked(docCategoriesApi.deleteCategory).mockResolvedValue(undefined)
    const wrapper = mountView()
    await flushPromises()

    const deleteButton = wrapper.findAll('button').find((button) => button.text() === '删除')!
    await deleteButton.trigger('click')
    await flushPromises()

    expect(docCategoriesApi.deleteCategory).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('确定删除「历史发展」吗')

    const confirmButton = Array.from(document.querySelectorAll('.n-dialog button')).find(
      (button) => button.textContent?.trim() === '删除',
    ) as HTMLButtonElement
    confirmButton.click()
    await flushPromises()

    expect(docCategoriesApi.deleteCategory).toHaveBeenCalledWith(1)
    wrapper.unmount()
  })
})
