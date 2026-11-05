/** 文档分类管理 service 单元测试：mock 数据层与缓存，覆盖查询、判重、引用拦截与缓存失效 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/docCategory.js', () => ({
  list: vi.fn(),
  findById: vi.fn(),
  existsByName: vi.fn(),
  listWithDocCount: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('../../src/store/doc.js', () => ({
  page: vi.fn(),
  findById: vi.fn(),
  countByCategory: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/store/redis.js')>()
  return {
    ...actual,
    cacheDel: vi.fn(),
    cacheDelPattern: vi.fn(),
  }
})

import * as cache from '../../src/store/redis.js'
import * as docStore from '../../src/store/doc.js'
import * as categoryStore from '../../src/store/docCategory.js'
import {
  createCategory,
  deleteCategory,
  getCategory,
  listCategoriesWithCount,
  renameCategory,
} from '../../src/service/docCategory.js'

const category = { id: 1, categoryName: '历史发展' }

describe('service/docCategory', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('分类列表直透数据层（含文档数）', async () => {
    const listData = [{ ...category, docCount: 3 }]
    vi.mocked(categoryStore.listWithDocCount).mockResolvedValue(listData)

    expect(await listCategoriesWithCount()).toEqual(listData)
    expect(categoryStore.listWithDocCount).toHaveBeenCalled()
  })

  it('查询单个分类命中时返回实体', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(category)

    expect(await getCategory(1)).toEqual(category)
  })

  it('查询单个分类未命中抛 404', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(null)

    await expect(getCategory(1)).rejects.toMatchObject({ code: 404, message: '文档分类不存在' })
  })

  it('新增分类重名时抛 409 且不写库', async () => {
    vi.mocked(categoryStore.existsByName).mockResolvedValue(true)

    await expect(createCategory('历史发展')).rejects.toMatchObject({ code: 409 })
    expect(categoryStore.create).not.toHaveBeenCalled()
  })

  it('新增分类遇到唯一索引冲突时兜底为 409', async () => {
    vi.mocked(categoryStore.existsByName).mockResolvedValue(false)
    vi.mocked(categoryStore.create).mockRejectedValue({ code: 'ER_DUP_ENTRY' })

    await expect(createCategory('历史发展')).rejects.toMatchObject({ code: 409 })
  })

  it('新增分类成功后失效分类缓存', async () => {
    vi.mocked(categoryStore.existsByName).mockResolvedValue(false)
    vi.mocked(categoryStore.create).mockResolvedValue(category)

    expect(await createCategory('历史发展')).toEqual(category)
    expect(cache.cacheDel).toHaveBeenCalledWith(['doc:categories'])
  })

  it('改名时分类不存在抛 404', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(null)

    await expect(renameCategory(1, '新名')).rejects.toMatchObject({ code: 404 })
    expect(categoryStore.update).not.toHaveBeenCalled()
  })

  it('改名时名字未变直接返回，不写库也不失效缓存', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(category)

    expect(await renameCategory(1, '历史发展')).toEqual(category)
    expect(categoryStore.existsByName).not.toHaveBeenCalled()
    expect(categoryStore.update).not.toHaveBeenCalled()
    expect(cache.cacheDel).not.toHaveBeenCalled()
  })

  it('改名判重时排除自身，重名抛 409', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(category)
    vi.mocked(categoryStore.existsByName).mockResolvedValue(true)

    await expect(renameCategory(1, '现代传承')).rejects.toMatchObject({ code: 409 })
    expect(categoryStore.existsByName).toHaveBeenCalledWith('现代传承', 1)
    expect(categoryStore.update).not.toHaveBeenCalled()
  })

  it('改名成功后返回新实体并失效分类缓存', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(category)
    vi.mocked(categoryStore.existsByName).mockResolvedValue(false)

    expect(await renameCategory(1, '现代传承')).toEqual({ id: 1, categoryName: '现代传承' })
    expect(categoryStore.update).toHaveBeenCalledWith(1, '现代传承')
    expect(cache.cacheDel).toHaveBeenCalledWith(['doc:categories'])
  })

  it('删除时分类不存在抛 404', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(null)

    await expect(deleteCategory(1)).rejects.toMatchObject({ code: 404 })
    expect(categoryStore.remove).not.toHaveBeenCalled()
  })

  it('删除被文档引用的分类抛 409 且不删库', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(category)
    vi.mocked(docStore.countByCategory).mockResolvedValue(2)

    await expect(deleteCategory(1)).rejects.toMatchObject({
      code: 409,
      message: '该分类下仍有文档，无法删除',
    })
    expect(categoryStore.remove).not.toHaveBeenCalled()
  })

  it('删除遇到外键引用错误时兜底为 409', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(category)
    vi.mocked(docStore.countByCategory).mockResolvedValue(0)
    vi.mocked(categoryStore.remove).mockRejectedValue({ code: 'ER_ROW_IS_REFERENCED_2' })

    await expect(deleteCategory(1)).rejects.toMatchObject({ code: 409 })
  })

  it('删除成功后失效分类缓存与前台分页缓存', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(category)
    vi.mocked(docStore.countByCategory).mockResolvedValue(0)

    await deleteCategory(1)
    expect(categoryStore.remove).toHaveBeenCalledWith(1)
    expect(cache.cacheDel).toHaveBeenCalledWith(['doc:categories'])
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('doc:web:page:*')
  })
})
