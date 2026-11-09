/** cake_read_record 表的数据访问接口（打卡阅读记录，兼作文章已读提示） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows } from './db.js'

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 内部：存在性查询行 */
interface ExistsRow extends RowDataPacket {
  id: number
}

/** 上报读完某篇文档；同一用户同一篇只记一次，重复上报静默忽略 */
export async function insertIgnore(userId: number, docId: number): Promise<void> {
  await execute('INSERT IGNORE INTO cake_read_record (user_id, doc_id) VALUES (?, ?)', [
    userId,
    docId,
  ])
}

/** 统计某用户读完的不同文档数 */
export async function countDocsByUser(userId: number): Promise<number> {
  const rows = await queryRows<TotalRow>(
    'SELECT COUNT(DISTINCT doc_id) AS total FROM cake_read_record WHERE user_id = ?',
    [userId],
  )
  return rows[0]?.total ?? 0
}

/** 查某用户是否已读完某篇文档 */
export async function exists(userId: number, docId: number): Promise<boolean> {
  const row = await queryRow<ExistsRow>(
    'SELECT id FROM cake_read_record WHERE user_id = ? AND doc_id = ? LIMIT 1',
    [userId, docId],
  )
  return row !== null
}

/** 内部：已读文档 ID 行 */
interface ReadDocIdRow extends RowDataPacket {
  docId: number
}

/** 查某用户全部已读文档 ID */
export async function listDocIdsByUser(userId: number): Promise<number[]> {
  const rows = await queryRows<ReadDocIdRow>(
    'SELECT doc_id AS docId FROM cake_read_record WHERE user_id = ? ORDER BY doc_id',
    [userId],
  )
  return rows.map((row) => row.docId)
}

/** 管理端统计：读完总人次、读完用户数、被读文档数 */
export interface ReadTotals {
  totalReads: number
  readUserCount: number
  readDocCount: number
}

/** 内部：三值统计行 */
interface TotalsRow extends RowDataPacket {
  totalReads: number
  readUserCount: number
  readDocCount: number
}

/** 管理端统计：读完总人次、读完用户数、被读文档数 */
export async function countTotals(): Promise<ReadTotals> {
  const rows = await queryRows<TotalsRow>(
    `SELECT COUNT(*) AS totalReads,
       COUNT(DISTINCT user_id) AS readUserCount,
       COUNT(DISTINCT doc_id) AS readDocCount
     FROM cake_read_record`,
  )
  const row = rows[0]
  return {
    totalReads: row?.totalReads ?? 0,
    readUserCount: row?.readUserCount ?? 0,
    readDocCount: row?.readDocCount ?? 0,
  }
}

/** 管理端统计：按篇聚合的读完排行项 */
export interface ReadDocStatItem {
  docId: number
  title: string
  readCount: number
  lastReadTime: Date
}

/** 管理端统计：按篇聚合排行分页结果 */
export interface ReadDocStatPage {
  list: ReadDocStatItem[]
  total: number
  page: number
  pageSize: number
}

/** 内部：按篇聚合查询行 */
interface ReadDocStatRow extends RowDataPacket, ReadDocStatItem {}

/** 管理端统计：每篇文章被多少不同用户读完（按人数倒序分页） */
export async function pageByDoc(pageNo: number, pageSize: number): Promise<ReadDocStatPage> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<ReadDocStatRow>(
    `SELECT r.doc_id AS docId, d.doc_title AS title,
       COUNT(DISTINCT r.user_id) AS readCount, MAX(r.create_time) AS lastReadTime
     FROM cake_read_record r
     INNER JOIN cake_doc d ON d.id = r.doc_id
     GROUP BY r.doc_id, d.doc_title
     ORDER BY readCount DESC, r.doc_id
     LIMIT ? OFFSET ?`,
    [pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(DISTINCT doc_id) AS total FROM cake_read_record',
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 管理端统计：某用户读完明细项 */
export interface ReadRecordItem {
  docId: number
  title: string
  readTime: Date
}

/** 内部：读完明细查询行 */
interface ReadRecordRow extends RowDataPacket, ReadRecordItem {}

/** 管理端统计：某用户读完的文章明细（按读完时间倒序分页） */
export async function pageByUser(
  userId: number,
  pageNo: number,
  pageSize: number,
): Promise<{ list: ReadRecordItem[]; total: number; page: number; pageSize: number }> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<ReadRecordRow>(
    `SELECT r.doc_id AS docId, d.doc_title AS title, r.create_time AS readTime
     FROM cake_read_record r
     INNER JOIN cake_doc d ON d.id = r.doc_id
     WHERE r.user_id = ?
     ORDER BY r.create_time DESC, r.id DESC
     LIMIT ? OFFSET ?`,
    [userId, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(*) AS total FROM cake_read_record WHERE user_id = ?',
    [userId],
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}
