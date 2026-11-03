/** 文档管理 service 单元测试：mock 数据层，覆盖分类校验/存在性/审计字段 */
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

import * as docStore from '../../src/store/doc.js'
import * as categoryStore from '../../src/store/docCategory.js'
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

  it('分页查询直透数据层', async () => {
    const pageData = { list: [doc], total: 1, page: 1, pageSize: 20 }
    vi.mocked(docStore.page).mockResolvedValue(pageData)

    expect(await pageDocs(1, 20)).toEqual(pageData)
    expect(docStore.page).toHaveBeenCalledWith(1, 20)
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

  it('删除已存在的文档时调用数据层', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(docStore.remove).mockResolvedValue(undefined)

    await deleteDoc(1)

    expect(docStore.remove).toHaveBeenCalledWith(1)
  })
})
