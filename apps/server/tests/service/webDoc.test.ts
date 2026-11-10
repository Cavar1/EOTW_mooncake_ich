/** 前台文档 service 单元测试：mock 数据层与缓存，覆盖分类/分页筛选/形状裁剪/详情与正文 404 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/doc.js', () => ({
  page: vi.fn(),
  findById: vi.fn(),
  searchByKeyword: vi.fn(),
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
import {
  getDoc,
  getDocBody,
  listCategories,
  pageDocs,
  searchDocs,
} from '../../src/service/webDoc.js'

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

  it('搜索关键词为空或超长返回 400 且不查库', async () => {
    await expect(searchDocs('  ')).rejects.toMatchObject({ code: 400 })
    await expect(searchDocs('a'.repeat(51))).rejects.toMatchObject({ code: 400 })
    expect(docStore.searchByKeyword).not.toHaveBeenCalled()
  })

  it('搜索命中时截取关键词前后片段并补省略号，且不含完整正文', async () => {
    const hit = {
      id: 1,
      docTitle: '广式莲蓉月饼',
      docCategoryId: 2,
      docReference: '非遗名录',
      relevance: 1.25,
      docBody: `${'前'.repeat(60)}莲蓉${'后'.repeat(80)}`,
    }
    vi.mocked(docStore.searchByKeyword).mockResolvedValue([hit])

    const result = await searchDocs('莲蓉')

    expect(docStore.searchByKeyword).toHaveBeenCalledWith('莲蓉', 20)
    expect(result).toEqual([
      {
        id: 1,
        docTitle: '广式莲蓉月饼',
        docCategoryId: 2,
        excerpt: `…${'前'.repeat(40)}莲蓉${'后'.repeat(60)}…`,
      },
    ])
    expect(result[0]).not.toHaveProperty('docBody')
  })

  it('搜索剥离 Markdown 标记并支持不区分大小写定位', async () => {
    const hit = {
      id: 1,
      docTitle: '饼皮工艺',
      docCategoryId: 2,
      docReference: '',
      relevance: 0.8,
      docBody: '## 工艺\n\n使用 **糖浆** 与 [花生油](https://example.com) 搅拌。',
    }
    vi.mocked(docStore.searchByKeyword).mockResolvedValue([hit])

    const result = await searchDocs('糖浆')

    expect(result[0]?.excerpt).toBe('工艺 使用 糖浆 与 花生油 搅拌。')
  })

  it('正文未命中关键词时取正文开头作为节选', async () => {
    const hit = {
      id: 1,
      docTitle: '莲蓉标题命中',
      docCategoryId: 2,
      docReference: '',
      relevance: 0,
      docBody: '正文没有关键词。'.repeat(20),
    }
    vi.mocked(docStore.searchByKeyword).mockResolvedValue([hit])

    const result = await searchDocs('莲蓉')

    expect(result[0]?.excerpt.endsWith('…')).toBe(true)
    expect(result[0]?.excerpt.length).toBe(101)
  })
})
