/** 文档管理 service 单元测试：mock 数据层与缓存，覆盖分类校验/存在性/审计字段/缓存失效 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/doc.js', () => ({
  page: vi.fn(),
  findById: vi.fn(),
  findDetailById: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('../../src/store/docCategory.js', () => ({
  findById: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/store/redis.js')>()
  return {
    ...actual,
    cacheGet: vi.fn(),
    cacheSet: vi.fn(),
    cacheDel: vi.fn(),
    cacheDelPattern: vi.fn(),
  }
})

import * as docStore from '../../src/store/doc.js'
import * as categoryStore from '../../src/store/docCategory.js'
import * as cache from '../../src/store/redis.js'
import { createDoc, deleteDoc, getDocDetail, pageDocs, updateDoc } from '../../src/service/doc.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const doc = {
  id: 1,
  docTitle: '广式月饼',
  docCategoryId: 1,
  docReference: '非遗名录',
  docReferenceLink: 'https://example.com',
  createTime,
  creatorId: 1,
  updateTime: createTime,
  updaterId: 1,
}
const detail = { ...doc, docBody: '正文' }

const createParams = {
  docTitle: '广式月饼',
  docCategoryId: 1,
  docReference: '非遗名录',
  docReferenceLink: 'https://example.com',
  docBody: '正文',
}

describe('service/doc', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('分页查询直透数据层并回填缓存', async () => {
    const pageData = { list: [doc], total: 1, page: 1, pageSize: 20 }
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.page).mockResolvedValue(pageData)

    expect(await pageDocs(1, 20)).toEqual(pageData)
    expect(docStore.page).toHaveBeenCalledWith(1, 20)
    expect(cache.cacheSet).toHaveBeenCalledWith('doc:page:1:20', pageData)
  })

  it('分页查询命中缓存时不查库', async () => {
    const pageData = { list: [doc], total: 1, page: 1, pageSize: 20 }
    vi.mocked(cache.cacheGet).mockResolvedValue(pageData)

    expect(await pageDocs(1, 20)).toEqual(pageData)
    expect(docStore.page).not.toHaveBeenCalled()
  })

  it('详情命中缓存时不查库', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(detail)

    expect(await getDocDetail(1)).toEqual(detail)
    expect(docStore.findDetailById).not.toHaveBeenCalled()
  })

  it('详情未命中时查库并回填缓存', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.findDetailById).mockResolvedValue(detail)

    expect(await getDocDetail(1)).toEqual(detail)
    expect(cache.cacheSet).toHaveBeenCalledWith('doc:detail:1', detail)
  })

  it('详情不存在返回 404', async () => {
    vi.mocked(docStore.findDetailById).mockResolvedValue(null)

    await expect(getDocDetail(9)).rejects.toMatchObject({ code: 404 })
  })

  it('新增文档时分类不存在返回 400', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(null)

    await expect(createDoc(createParams, 1)).rejects.toMatchObject({ code: 400 })
    expect(docStore.create).not.toHaveBeenCalled()
  })

  it('新增文档时创建者与更新者取当前管理员', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue({ id: 1, categoryName: '历史' })
    vi.mocked(docStore.create).mockResolvedValue(detail)

    await createDoc(createParams, 3)

    expect(docStore.create).toHaveBeenCalledWith({ ...createParams, creatorId: 3, updaterId: 3 })
  })

  it('修改不存在的文档返回 404', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(null)

    await expect(updateDoc(9, { docTitle: '新标题' }, 1)).rejects.toMatchObject({ code: 404 })
    expect(docStore.update).not.toHaveBeenCalled()
  })

  it('修改文档时分类不存在返回 400', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(categoryStore.findById).mockResolvedValue(null)

    await expect(updateDoc(1, { docCategoryId: 99 }, 1)).rejects.toMatchObject({ code: 400 })
    expect(docStore.update).not.toHaveBeenCalled()
  })

  it('修改文档时更新者取当前管理员', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(categoryStore.findById).mockResolvedValue({ id: 2, categoryName: '技艺' })
    vi.mocked(docStore.update).mockResolvedValue(undefined)
    vi.mocked(docStore.findDetailById).mockResolvedValue(detail)

    await updateDoc(1, { docCategoryId: 2 }, 5)

    expect(docStore.update).toHaveBeenCalledWith(1, { docCategoryId: 2, updaterId: 5 })
  })

  it('修改未变更分类时不校验分类', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(docStore.update).mockResolvedValue(undefined)
    vi.mocked(docStore.findDetailById).mockResolvedValue(detail)

    await updateDoc(1, { docTitle: '新标题' }, 5)

    expect(categoryStore.findById).not.toHaveBeenCalled()
    expect(docStore.update).toHaveBeenCalledWith(1, { docTitle: '新标题', updaterId: 5 })
  })

  it('删除不存在的文档返回 404', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(null)

    await expect(deleteDoc(9)).rejects.toMatchObject({ code: 404 })
    expect(docStore.remove).not.toHaveBeenCalled()
  })

  it('删除已存在的文档时调用数据层并失效缓存', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(docStore.remove).mockResolvedValue(undefined)

    await deleteDoc(1)

    expect(docStore.remove).toHaveBeenCalledWith(1)
    expect(cache.cacheDel).toHaveBeenCalledWith([
      'doc:detail:1',
      'doc:web:summary:1',
      'doc:web:body:1',
    ])
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('doc:page:*')
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('doc:web:page:*')
  })

  it('新增文档后失效分页缓存', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue({ id: 1, categoryName: '历史' })
    vi.mocked(docStore.create).mockResolvedValue(detail)

    await createDoc(createParams, 3)

    expect(cache.cacheDelPattern).toHaveBeenCalledWith('doc:page:*')
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('doc:web:page:*')
  })

  it('新增文档失败时不失效缓存', async () => {
    vi.mocked(categoryStore.findById).mockResolvedValue(null)

    await expect(createDoc(createParams, 1)).rejects.toMatchObject({ code: 400 })
    expect(cache.cacheDelPattern).not.toHaveBeenCalled()
  })

  it('修改文档后失效详情与分页缓存', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(docStore.update).mockResolvedValue(undefined)
    vi.mocked(docStore.findDetailById).mockResolvedValue(detail)

    await updateDoc(1, { docTitle: '新标题' }, 5)

    expect(cache.cacheDel).toHaveBeenCalledWith([
      'doc:detail:1',
      'doc:web:summary:1',
      'doc:web:body:1',
    ])
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('doc:page:*')
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('doc:web:page:*')
  })
})
