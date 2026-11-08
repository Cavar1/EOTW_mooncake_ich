/** 对话工具 service 单元测试：mock 数据层，覆盖两个工具的定义、参数校验与返回形状 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/doc.js', () => ({
  findById: vi.fn(),
  searchByKeyword: vi.fn(),
}))
vi.mock('../../src/store/docBody.js', () => ({
  findByDocId: vi.fn(),
}))

import * as docBodyStore from '../../src/store/docBody.js'
import * as docStore from '../../src/store/doc.js'
import { executeTool, toolDefinitions } from '../../src/service/chatTools.js'

const doc = {
  id: 1,
  docTitle: '广式莲蓉月饼',
  docCategoryId: 2,
  docReference: '非遗名录',
  docReferenceLink: 'https://example.com',
  createTime: new Date('2026-01-01T00:00:00Z'),
  creatorId: 1,
  updateTime: new Date('2026-01-01T00:00:00Z'),
  updaterId: 1,
}

describe('service/chatTools', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('向模型暴露两个工具定义', () => {
    const names = toolDefinitions().map((item) => item.function.name)

    expect(names).toEqual(['get_doc_body', 'search_docs'])
  })

  it('按 id 查正文返回标题与正文', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(docBodyStore.findByDocId).mockResolvedValue({
      docId: 1,
      docBody: '正文内容',
      updateTime: doc.updateTime,
    })

    const result = JSON.parse(await executeTool('get_doc_body', '{"docId":1}'))

    expect(result).toEqual({ id: 1, title: '广式莲蓉月饼', body: '正文内容' })
  })

  it('docId 非法时返回错误 JSON', async () => {
    const result = JSON.parse(await executeTool('get_doc_body', '{"docId":-1}'))

    expect(result.error).toBeDefined()
    expect(docStore.findById).not.toHaveBeenCalled()
  })

  it('文章不存在时返回错误 JSON', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(null)
    vi.mocked(docBodyStore.findByDocId).mockResolvedValue(null)

    const result = JSON.parse(await executeTool('get_doc_body', '{"docId":99}'))

    expect(result).toEqual({ error: '文章不存在' })
  })

  it('关键词搜索返回基础信息与命中统计且不含正文', async () => {
    vi.mocked(docStore.searchByKeyword).mockResolvedValue([
      {
        id: 1,
        docTitle: '广式莲蓉月饼',
        docCategoryId: 2,
        docReference: '非遗名录',
        hits: 3,
        hitRate: 0.01,
      },
    ])

    const result = JSON.parse(await executeTool('search_docs', '{"keyword":"莲蓉"}'))

    expect(result).toEqual({
      keyword: '莲蓉',
      total: 1,
      list: [
        {
          id: 1,
          docTitle: '广式莲蓉月饼',
          docCategoryId: 2,
          docReference: '非遗名录',
          hits: 3,
          hitRate: 0.01,
        },
      ],
    })
  })

  it('关键词为空时返回错误 JSON', async () => {
    const result = JSON.parse(await executeTool('search_docs', '{"keyword":"  "}'))

    expect(result.error).toBeDefined()
    expect(docStore.searchByKeyword).not.toHaveBeenCalled()
  })

  it('未知工具返回错误 JSON', async () => {
    const result = JSON.parse(await executeTool('unknown_tool', '{}'))

    expect(result.error).toContain('未知工具')
  })

  it('参数不是合法 JSON 时返回错误 JSON', async () => {
    const result = JSON.parse(await executeTool('search_docs', 'not-json'))

    expect(result.error).toContain('合法 JSON')
  })
})
