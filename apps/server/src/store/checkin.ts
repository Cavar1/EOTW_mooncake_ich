/** cake_checkin 表的数据访问接口（打卡确认记录，每人一行、永久一次） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow } from './db.js'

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
