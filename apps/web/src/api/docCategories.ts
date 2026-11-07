/** 前台文档分类接口 */
import { request } from './http'

/** 文档分类 */
export interface DocCategory {
  id: number
  categoryName: string
}

/** 列出全部文档分类 */
export async function listCategories(): Promise<DocCategory[]> {
  const res = await request<DocCategory[]>('/doc-categories')
  return res.data
}
