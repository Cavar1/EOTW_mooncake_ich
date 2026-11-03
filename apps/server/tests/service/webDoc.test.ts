/** 前台文档 service 单元测试：mock 数据层与缓存，覆盖分类/分页筛选/形状裁剪/详情与正文 404 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/doc.js', () => ({
  page: vi.fn(),
  findById: vi.fn(),
}))
vi.mock('../../src/store/docBody.js', () => ({
  findByDocId: vi.fn(),
}))
vi.mock('../../src/store/docCategory.js', () => ({
  list: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/store/redis.js')>()
  return {
    ...actual,
    cacheGet: vi.fn(),
    cacheSet: vi.fn(),
  }
})

import * as docStore from '../../src/store/doc.js'
import * as docBodyStore from '../../src/store/docBody.js'
import * as docCategoryStore from '../../src/store/docCategory.js'
import * as cache from '../../src/store/redis.js'
import { getDoc, getDocBody, listCategories, pageDocs } from '../../src/service/webDoc.js'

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
const summary = {
  id: 1,
  docTitle: '广式月饼',
  docCategoryId: 1,
  docReference: '非遗名录',
  docReferenceLink: 'https://example.com',
}

describe('service/webDoc', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('分类列表命中缓存时不查库', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue([{ id: 1, categoryName: '历史' }])

    expect(await listCategories()).toEqual([{ id: 1, categoryName: '历史' }])
    expect(docCategoryStore.list).not.toHaveBeenCalled()
  })

  it('分类列表未命中时查库并回填缓存', async () => {
    const list = [{ id: 1, categoryName: '历史' }]
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docCategoryStore.list).mockResolvedValue(list)

    expect(await listCategories()).toEqual(list)
    expect(cache.cacheSet).toHaveBeenCalledWith('doc:categories', list)
  })

  it('分页查询裁剪前台形状并回填缓存', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.page).mockResolvedValue({ list: [doc], total: 1, page: 1, pageSize: 20 })

    expect(await pageDocs(1, 20)).toEqual({ list: [summary], total: 1, page: 1, pageSize: 20 })
    expect(docStore.page).toHaveBeenCalledWith(1, 20, undefined)
    expect(cache.cacheSet).toHaveBeenCalledWith('doc:web:page:all:1:20', {
      list: [summary],
      total: 1,
      page: 1,
      pageSize: 20,
    })
  })

  it('按分类分页时透传 categoryId 并使用独立缓存 key', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.page).mockResolvedValue({ list: [doc], total: 1, page: 1, pageSize: 20 })

    await pageDocs(1, 20, 2)

    expect(docStore.page).toHaveBeenCalledWith(1, 20, 2)
    expect(cache.cacheSet).toHaveBeenCalledWith('doc:web:page:2:1:20', expect.any(Object))
  })

  it('分页命中缓存时不查库', async () => {
    const pageData = { list: [summary], total: 1, page: 1, pageSize: 20 }
    vi.mocked(cache.cacheGet).mockResolvedValue(pageData)

    expect(await pageDocs(1, 20)).toEqual(pageData)
    expect(docStore.page).not.toHaveBeenCalled()
  })

  it('文档不存在返回 404', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.findById).mockResolvedValue(null)

    await expect(getDoc(9)).rejects.toMatchObject({ code: 404 })
  })

  it('文档属性命中缓存时不查库', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(summary)

    expect(await getDoc(1)).toEqual(summary)
    expect(docStore.findById).not.toHaveBeenCalled()
  })

  it('文档属性未命中时查库并回填缓存', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.findById).mockResolvedValue(doc)

    expect(await getDoc(1)).toEqual(summary)
    expect(cache.cacheSet).toHaveBeenCalledWith('doc:web:summary:1', summary)
  })

  it('文档正文在文档不存在时返回 404', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.findById).mockResolvedValue(null)

    await expect(getDocBody(9)).rejects.toMatchObject({ code: 404 })
    expect(docBodyStore.findByDocId).not.toHaveBeenCalled()
  })

  it('文档正文缺失时返回 404', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(docBodyStore.findByDocId).mockResolvedValue(null)

    await expect(getDocBody(1)).rejects.toMatchObject({ code: 404 })
  })

  it('文档正文读成功后返回精简形状并回填缓存', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(docBodyStore.findByDocId).mockResolvedValue({
      docId: 1,
      docBody: '正文',
      updateTime: createTime,
    })

    expect(await getDocBody(1)).toEqual({ docId: 1, docBody: '正文' })
    expect(cache.cacheSet).toHaveBeenCalledWith('doc:web:body:1', { docId: 1, docBody: '正文' })
  })
})
