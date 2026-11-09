/** cake_checkin 表的数据访问接口（打卡确认记录，每人一行、永久一次） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows } from './db.js'

/** 打卡确认记录实体 */
export interface CheckinEntity {
  id: number
  userId: number
  createTime: Date
}

/** 内部：打卡确认查询行 */
interface CheckinRow extends RowDataPacket, CheckinEntity {}

/** 按用户查打卡确认记录，未命中返回 null */
export async function findByUser(userId: number): Promise<CheckinEntity | null> {
  return queryRow<CheckinRow>(
    'SELECT id, user_id AS userId, create_time AS createTime FROM cake_checkin WHERE user_id = ?',
    [userId],
  )
}

/** 写入打卡确认记录；每人一行，重复写入静默忽略 */
export async function insertIgnore(userId: number): Promise<void> {
  await execute('INSERT IGNORE INTO cake_checkin (user_id) VALUES (?)', [userId])
}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 管理端统计：完成打卡总人数（每人一行） */
export async function countTotal(): Promise<number> {
  const rows = await queryRows<TotalRow>('SELECT COUNT(*) AS total FROM cake_checkin')
  return rows[0]?.total ?? 0
}

/** 管理端统计：打卡完成记录项（用户名可能为 null，用户已删除） */
export interface CheckinRecordItem {
  userId: number
  userName: string | null
  checkinTime: Date
}

/** 管理端统计：打卡完成记录分页结果 */
export interface CheckinRecordPage {
  list: CheckinRecordItem[]
  total: number
  page: number
  pageSize: number
}

/** 内部：打卡记录查询行 */
interface CheckinRecordRow extends RowDataPacket, CheckinRecordItem {}

/** 管理端统计：打卡完成记录分页（可按用户筛选，按完成时间倒序） */
export async function page(
  pageNo: number,
  pageSize: number,
  userId?: number,
): Promise<CheckinRecordPage> {
  const offset = (pageNo - 1) * pageSize
  const baseSelect = `SELECT c.user_id AS userId, u.name AS userName, c.create_time AS checkinTime
     FROM cake_checkin c
     LEFT JOIN cake_user u ON u.id = c.user_id`
  if (userId === undefined) {
    const list = await queryRows<CheckinRecordRow>(
      `${baseSelect}
     ORDER BY c.create_time DESC, c.id DESC
     LIMIT ? OFFSET ?`,
      [pageSize, offset],
    )
    const totals = await queryRows<TotalRow>('SELECT COUNT(*) AS total FROM cake_checkin')
    return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
  }
  const list = await queryRows<CheckinRecordRow>(
    `${baseSelect}
     WHERE c.user_id = ?
     ORDER BY c.create_time DESC, c.id DESC
     LIMIT ? OFFSET ?`,
    [userId, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(*) AS total FROM cake_checkin WHERE user_id = ?',
    [userId],
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}
