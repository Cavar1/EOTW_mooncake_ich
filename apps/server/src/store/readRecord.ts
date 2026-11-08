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
