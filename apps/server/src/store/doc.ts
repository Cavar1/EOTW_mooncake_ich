/** cake_doc 表的数据访问接口（文档属性，跨表写操作走事务） */
import type { ExecuteValues, RowDataPacket } from 'mysql2'
import { queryRow, queryRows, withTransaction, type TxHelpers } from './db.js'
import * as docBodyStore from './docBody.js'

/** 文档业务对象（管理端形状，前台由上层裁剪） */
export interface DocEntity {
  id: number
  docTitle: string
  createTime: Date
  creatorId: number
  updateTime: Date
  updaterId: number
}

/** 文档详情（属性 + 正文） */
export interface DocDetail extends DocEntity {
  docBody: string
}

/** 文档分页结果 */
export interface DocPage {
  list: DocEntity[]
  total: number
  page: number
  pageSize: number
}

/** 新增文档入参（创建/更新用户 id 由上层鉴权后传入） */
export interface DocCreateInput {
  docTitle: string
  docBody: string
  creatorId: number
  updaterId: number
}

/** 修改文档入参（仅更新给定的字段） */
export interface DocUpdateInput {
  docTitle?: string
  docBody?: string
  updaterId: number
}

/** 内部：文档查询行 */
interface DocEntityRow extends RowDataPacket, DocEntity {}

/** 内部：文档详情查询行 */
interface DocDetailRow extends RowDataPacket, DocDetail {}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 基础查询 */
const DOC_SELECT = `SELECT id, doc_title AS docTitle, create_time AS createTime,
  creator_id AS creatorId, update_time AS updateTime, updater_id AS updaterId FROM cake_doc`

/** 详情查询（属性 + 正文） */
const DOC_DETAIL_SELECT = `SELECT d.id, d.doc_title AS docTitle, d.create_time AS createTime,
  d.creator_id AS creatorId, d.update_time AS updateTime, d.updater_id AS updaterId,
  b.doc_body AS docBody FROM cake_doc d JOIN cake_doc_body b ON b.doc_id = d.id`

/** 分页查询文档 */
export async function page(pageNo: number, pageSize: number): Promise<DocPage> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<DocEntityRow>(`${DOC_SELECT} ORDER BY id LIMIT ? OFFSET ?`, [
    pageSize,
    offset,
  ])
  const totals = await queryRows<TotalRow>('SELECT COUNT(*) AS total FROM cake_doc')
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查文档属性，未命中返回 null */
export async function findById(id: number): Promise<DocEntity | null> {
  return queryRow<DocEntityRow>(`${DOC_SELECT} WHERE id = ?`, [id])
}

/** 按主键查文档属性 + 正文，未命中返回 null */
export async function findDetailById(id: number, tx?: TxHelpers): Promise<DocDetail | null> {
  const sql = `${DOC_DETAIL_SELECT} WHERE d.id = ?`
  if (tx) {
    return tx.queryRow<DocDetailRow>(sql, [id])
  }
  return queryRow<DocDetailRow>(sql, [id])
}

/** 新增文档（属性与正文同事务写入），返回完整详情 */
export async function create(input: DocCreateInput): Promise<DocDetail> {
  return withTransaction(async (tx) => {
    const result = await tx.execute(
      'INSERT INTO cake_doc (doc_title, creator_id, updater_id) VALUES (?, ?, ?)',
      [input.docTitle, input.creatorId, input.updaterId],
    )
    const id = result.insertId
    await docBodyStore.create(id, input.docBody, tx)
    const doc = await findDetailById(id, tx)
    if (!doc) {
      throw new Error(`doc created but not found: ${id}`)
    }
    return doc
  })
}

/** 按主键更新文档属性与正文（仅更新给定字段），返回 void */
export async function update(id: number, input: DocUpdateInput): Promise<void> {
  const { docTitle, docBody, updaterId } = input
  if (docTitle === undefined && docBody === undefined) {
    return
  }
  await withTransaction(async (tx) => {
    const sets: string[] = []
    const params: ExecuteValues[] = []
    if (docTitle !== undefined) {
      sets.push('doc_title = ?')
      params.push(docTitle)
    }
    sets.push('updater_id = ?')
    params.push(updaterId)
    params.push(id)
    await tx.execute(`UPDATE cake_doc SET ${sets.join(', ')} WHERE id = ?`, params)
    if (docBody !== undefined) {
      await docBodyStore.update(id, docBody, tx)
    }
  })
}

/** 按主键删除文档（正文与属性同事务删除） */
export async function remove(id: number): Promise<void> {
  await withTransaction(async (tx) => {
    await docBodyStore.remove(id, tx)
    await tx.execute('DELETE FROM cake_doc WHERE id = ?', [id])
  })
}
