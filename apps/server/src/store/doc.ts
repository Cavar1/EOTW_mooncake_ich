/** cake_doc 表的数据访问接口（文档属性，跨表写操作走事务） */
import type { ExecuteValues, RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows, withTransaction, type TxHelpers } from './db.js'
import * as docBodyStore from './docBody.js'

/** 文档业务对象（管理端形状，前台由上层裁剪） */
export interface DocEntity {
  id: number
  docTitle: string
  docCategoryId: number
  docReference: string
  docReferenceLink: string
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
  docCategoryId: number
  docReference: string
  docReferenceLink: string
  docBody: string
  creatorId: number
  updaterId: number
}

/** 修改文档入参（仅更新给定的字段） */
export interface DocUpdateInput {
  docTitle?: string
  docCategoryId?: number
  docReference?: string
  docReferenceLink?: string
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
const DOC_SELECT = `SELECT id, doc_title AS docTitle, doc_category_id AS docCategoryId,
  doc_reference AS docReference, doc_reference_link AS docReferenceLink,
  create_time AS createTime, creator_id AS creatorId, update_time AS updateTime,
  updater_id AS updaterId FROM cake_doc`

/** 详情查询（属性 + 正文） */
const DOC_DETAIL_SELECT = `SELECT d.id, d.doc_title AS docTitle, d.doc_category_id AS docCategoryId,
  d.doc_reference AS docReference, d.doc_reference_link AS docReferenceLink,
  d.create_time AS createTime, d.creator_id AS creatorId, d.update_time AS updateTime,
  d.updater_id AS updaterId, b.doc_body AS docBody
  FROM cake_doc d JOIN cake_doc_body b ON b.doc_id = d.id`

/** 分页查询未删除文档；传入 categoryId 时仅查该分类 */
export async function page(
  pageNo: number,
  pageSize: number,
  categoryId?: number,
): Promise<DocPage> {
  const offset = (pageNo - 1) * pageSize
  if (categoryId === undefined) {
    const list = await queryRows<DocEntityRow>(
      `${DOC_SELECT} WHERE delete_time IS NULL ORDER BY id LIMIT ? OFFSET ?`,
      [pageSize, offset],
    )
    const totals = await queryRows<TotalRow>(
      'SELECT COUNT(*) AS total FROM cake_doc WHERE delete_time IS NULL',
    )
    return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
  }
  const list = await queryRows<DocEntityRow>(
    `${DOC_SELECT} WHERE doc_category_id = ? AND delete_time IS NULL ORDER BY id LIMIT ? OFFSET ?`,
    [categoryId, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(*) AS total FROM cake_doc WHERE doc_category_id = ? AND delete_time IS NULL',
    [categoryId],
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查未删除文档属性，未命中或已删除返回 null */
export async function findById(id: number): Promise<DocEntity | null> {
  return queryRow<DocEntityRow>(`${DOC_SELECT} WHERE id = ? AND delete_time IS NULL`, [id])
}

/** 统计某分类下的未删除文档数；传入 tx 时在事务内执行 */
export async function countByCategory(categoryId: number, tx?: TxHelpers): Promise<number> {
  const sql =
    'SELECT COUNT(*) AS total FROM cake_doc WHERE doc_category_id = ? AND delete_time IS NULL'
  const rows = tx
    ? await tx.queryRows<TotalRow>(sql, [categoryId])
    : await queryRows<TotalRow>(sql, [categoryId])
  return rows[0]?.total ?? 0
}

/** 按主键查未删除文档属性 + 正文，未命中或已删除返回 null */
export async function findDetailById(id: number, tx?: TxHelpers): Promise<DocDetail | null> {
  const sql = `${DOC_DETAIL_SELECT} WHERE d.id = ? AND d.delete_time IS NULL`
  if (tx) {
    return tx.queryRow<DocDetailRow>(sql, [id])
  }
  return queryRow<DocDetailRow>(sql, [id])
}

/** 关键词搜索命中的文档（基础信息 + 正文相关度 + 正文，正文供上层生成节选） */
export interface DocSearchHit {
  id: number
  docTitle: string
  docCategoryId: number
  docReference: string
  /** 正文全文检索相关度 */
  relevance: number
  /** 完整正文（仅后端内部使用，上层按需裁剪） */
  docBody: string
}

/** 内部：关键词搜索行 */
interface DocSearchRow extends RowDataPacket {
  id: number
  docTitle: string
  docCategoryId: number
  docReference: string
  relevance: number
  titleMatched: number
  docBody: string
}

/** 按关键词检索未删除文档：标题命中优先，正文按全文相关度倒序取前 limit 条 */
export async function searchByKeyword(keyword: string, limit: number): Promise<DocSearchHit[]> {
  if (keyword.length === 0) {
    return []
  }
  const rows = await queryRows<DocSearchRow>(
    `SELECT d.id, d.doc_title AS docTitle, d.doc_category_id AS docCategoryId,
      d.doc_reference AS docReference, b.doc_body AS docBody,
      MATCH (b.doc_body) AGAINST (? IN NATURAL LANGUAGE MODE) AS relevance,
      d.doc_title LIKE CONCAT('%', ?, '%') AS titleMatched
      FROM cake_doc d JOIN cake_doc_body b ON b.doc_id = d.id
      WHERE d.delete_time IS NULL
        AND (d.doc_title LIKE CONCAT('%', ?, '%')
          OR MATCH (b.doc_body) AGAINST (? IN NATURAL LANGUAGE MODE))
      ORDER BY titleMatched DESC, relevance DESC, d.id ASC
      LIMIT ?`,
    [keyword, keyword, keyword, keyword, limit],
  )
  return rows.map((row) => ({
    id: row.id,
    docTitle: row.docTitle,
    docCategoryId: row.docCategoryId,
    docReference: row.docReference,
    relevance: Number(row.relevance.toFixed(4)),
    docBody: row.docBody,
  }))
}

/** 新增文档（属性与正文同事务写入），返回完整详情 */
export async function create(input: DocCreateInput): Promise<DocDetail> {
  return withTransaction(async (tx) => {
    const result = await tx.execute(
      `INSERT INTO cake_doc (doc_title, doc_category_id, doc_reference, doc_reference_link,
        creator_id, updater_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.docTitle,
        input.docCategoryId,
        input.docReference,
        input.docReferenceLink,
        input.creatorId,
        input.updaterId,
      ],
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

/** 按主键更新未删除文档的属性与正文（仅更新给定字段），返回 void */
export async function update(id: number, input: DocUpdateInput): Promise<void> {
  const { docTitle, docCategoryId, docReference, docReferenceLink, docBody, updaterId } = input
  const attrs: { column: string; value: ExecuteValues | undefined }[] = [
    { column: 'doc_title', value: docTitle },
    { column: 'doc_category_id', value: docCategoryId },
    { column: 'doc_reference', value: docReference },
    { column: 'doc_reference_link', value: docReferenceLink },
  ]
  if (attrs.every((attr) => attr.value === undefined) && docBody === undefined) {
    return
  }
  await withTransaction(async (tx) => {
    const sets: string[] = []
    const params: ExecuteValues[] = []
    for (const { column, value } of attrs) {
      if (value !== undefined) {
        sets.push(`${column} = ?`)
        params.push(value)
      }
    }
    sets.push('updater_id = ?')
    params.push(updaterId)
    params.push(id)
    await tx.execute(
      `UPDATE cake_doc SET ${sets.join(', ')} WHERE id = ? AND delete_time IS NULL`,
      params,
    )
    if (docBody !== undefined) {
      await docBodyStore.update(id, docBody, tx)
    }
  })
}

/** 按主键软删除文档，保留正文与读完统计 */
export async function remove(id: number): Promise<void> {
  await execute(
    'UPDATE cake_doc SET delete_time = CURRENT_TIMESTAMP WHERE id = ? AND delete_time IS NULL',
    [id],
  )
}
