/** 管理端文档接口：分页、详情、增改删，以及分类列表 */
import { request } from './http'
import type { PageResult } from './types'

/** 文档分类 */
export interface DocCategory {
  id: number
  categoryName: string
}

/** 文档（管理端可见属性，不含正文） */
export interface AdminDoc {
  id: number
  docTitle: string
  docCategoryId: number
  docReference: string
  docReferenceLink: string
  createTime: string
  creatorId: number
  updateTime: string
  updaterId: number
}

/** 文档详情（含正文） */
export interface AdminDocDetail extends AdminDoc {
  docBody: string
}

/** 表单提交内容（前端 camelCase） */
export interface DocPayload {
  docTitle: string
  docCategoryId: number
  docReference: string
  docReferenceLink: string
  docBody: string
}

/** 转成后端约定的 snake_case 请求体 */
function toRequestBody(payload: Partial<DocPayload>): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (payload.docTitle !== undefined) body.doc_title = payload.docTitle
  if (payload.docCategoryId !== undefined) body.doc_category_id = payload.docCategoryId
  if (payload.docReference !== undefined) body.doc_reference = payload.docReference
  if (payload.docReferenceLink !== undefined) body.doc_reference_link = payload.docReferenceLink
  if (payload.docBody !== undefined) body.doc_body = payload.docBody
  return body
}

/** 分页读文档 */
export async function listDocs(page: number, pageSize: number): Promise<PageResult<AdminDoc>> {
  const res = await request<PageResult<AdminDoc>>('/admin/docs', { query: { page, pageSize } })
  return res.data
}

/** 读一个文档（含正文） */
export async function getDoc(id: number): Promise<AdminDocDetail> {
  const res = await request<AdminDocDetail>(`/admin/docs/${id}`)
  return res.data
}

/** 新增文档 */
export async function createDoc(payload: DocPayload): Promise<AdminDoc> {
  const res = await request<AdminDoc>('/admin/docs', {
    method: 'POST',
    body: JSON.stringify(toRequestBody(payload)),
  })
  return res.data
}

/** 修改文档 */
export async function updateDoc(id: number, payload: Partial<DocPayload>): Promise<AdminDoc> {
  const res = await request<AdminDoc>(`/admin/docs/${id}`, {
    method: 'PUT',
    body: JSON.stringify(toRequestBody(payload)),
  })
  return res.data
}

/** 删除文档 */
export async function deleteDoc(id: number): Promise<void> {
  await request<null>(`/admin/docs/${id}`, { method: 'DELETE' })
}

/** 分类列表（复用前台公开接口） */
export async function listCategories(): Promise<DocCategory[]> {
  const res = await request<DocCategory[]>('/doc-categories')
  return res.data
}
