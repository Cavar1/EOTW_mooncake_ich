/** 管理端文档分类接口：列表（含文档数）、单个查询、新增、改名、删除 */
import { request } from './http'
import type { DocCategory } from './docs'

/** 分类（含其下文档数，管理端列表用） */
export interface AdminDocCategory extends DocCategory {
  docCount: number
}

/** 分类列表（含文档数） */
export async function listCategories(): Promise<AdminDocCategory[]> {
  const res = await request<AdminDocCategory[]>('/admin/doc-categories')
  return res.data
}

/** 读一个分类（编辑前回填） */
export async function getCategory(id: number): Promise<DocCategory> {
  const res = await request<DocCategory>(`/admin/doc-categories/${id}`)
  return res.data
}

/** 新增分类 */
export async function createCategory(categoryName: string): Promise<DocCategory> {
  const res = await request<DocCategory>('/admin/doc-categories', {
    method: 'POST',
    body: JSON.stringify({ category_name: categoryName }),
  })
  return res.data
}

/** 重命名分类 */
export async function renameCategory(id: number, categoryName: string): Promise<DocCategory> {
  const res = await request<DocCategory>(`/admin/doc-categories/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ category_name: categoryName }),
  })
  return res.data
}

/** 删除分类（分类下仍有文档时后端返回 409） */
export async function deleteCategory(id: number): Promise<void> {
  await request<null>(`/admin/doc-categories/${id}`, { method: 'DELETE' })
}
