/** cake_doc_category 表的数据访问接口（文档分类，出口统一 camelCase） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows } from './db.js'

/** 文档分类业务对象 */
export interface DocCategoryEntity {
  id: number
  categoryName: string
}

/** 内部：分类查询行 */
interface DocCategoryRow extends RowDataPacket, DocCategoryEntity {}

/** 基础查询 */
const CATEGORY_SELECT = 'SELECT id, category_name AS categoryName FROM cake_doc_category'

/** 列出全部分类（分类量小，一次取全，不分页） */
export async function list(): Promise<DocCategoryEntity[]> {
  return queryRows<DocCategoryRow>(`${CATEGORY_SELECT} ORDER BY id`)
}

/** 按主键查分类，未命中返回 null */
export async function findById(id: number): Promise<DocCategoryEntity | null> {
  return queryRow<DocCategoryRow>(`${CATEGORY_SELECT} WHERE id = ?`, [id])
}

/** 新增分类，返回完整业务对象 */
export async function create(categoryName: string): Promise<DocCategoryEntity> {
  const result = await execute('INSERT INTO cake_doc_category (category_name) VALUES (?)', [
    categoryName,
  ])
  const category = await findById(result.insertId)
  if (!category) {
    throw new Error(`doc category created but not found: ${result.insertId}`)
  }
  return category
}

/** 按主键重命名分类 */
export async function update(id: number, categoryName: string): Promise<void> {
  await execute('UPDATE cake_doc_category SET category_name = ? WHERE id = ?', [categoryName, id])
}

/** 按主键删除分类（被文档引用时由外键拦截，错误原样上抛） */
export async function remove(id: number): Promise<void> {
  await execute('DELETE FROM cake_doc_category WHERE id = ?', [id])
}
