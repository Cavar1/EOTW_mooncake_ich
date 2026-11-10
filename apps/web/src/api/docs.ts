/** 前台文档接口：分页列表、详情、正文、关键词搜索 */
import { request } from './http'

/** 文档基础属性（前台可见） */
export interface DocSummary {
  id: number
  docTitle: string
  docCategoryId: number
  docReference: string
  docReferenceLink: string
}

/** 文档分页结果 */
export interface DocPage {
  list: DocSummary[]
  total: number
  page: number
  pageSize: number
}

/** 文档正文 */
export interface DocBody {
  docId: number
  docBody: string
}

/** 分页读文档，可按分类筛选 */
export async function pageDocs(
  page: number,
  pageSize: number,
  categoryId?: number,
): Promise<DocPage> {
  const res = await request<DocPage>('/docs', {
    query: { page, pageSize, categoryId },
  })
  return res.data
}

/** 读一个文档的基础属性 */
export async function getDoc(id: number): Promise<DocSummary> {
  const res = await request<DocSummary>(`/docs/${id}`)
  return res.data
}

/** 读一个文档的正文 */
export async function getDocBody(id: number): Promise<string> {
  const res = await request<DocBody>(`/docs/${id}/body`)
  return res.data.docBody
}

/** 搜索命中（正文只给节选，分类名由前端按 docCategoryId 映射） */
export interface DocSearchHit {
  id: number
  docTitle: string
  docCategoryId: number
  excerpt: string
}

/** 关键词搜索文档，固定返回前 20 条 */
export async function searchDocs(keyword: string): Promise<DocSearchHit[]> {
  const res = await request<DocSearchHit[]>('/docs/search', { query: { keyword } })
  return res.data
}
