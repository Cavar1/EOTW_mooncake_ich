/** cake_auth 表的数据访问接口（前台用户令牌） */
import { execute, queryRow } from './db.js'
import type { RowDataPacket } from 'mysql2'

/** 内部：令牌对应行的用户 id */
interface UserIdRow extends RowDataPacket {
  userId: number
}

/** 签发令牌入库 */
export async function create(token: string, userId: number): Promise<void> {
  await execute('INSERT INTO cake_auth (token, user_id, is_disabled) VALUES (?, ?, 0)', [
    token,
    userId,
  ])
}

/** 查令牌对应用户 id；不存在或已失效返回 null */
export async function findUserIdByToken(token: string): Promise<number | null> {
  const row = await queryRow<UserIdRow>(
    'SELECT user_id AS userId FROM cake_auth WHERE token = ? AND is_disabled = 0',
    [token],
  )
  return row?.userId ?? null
}

/** 按令牌下线（当前令牌失效） */
export async function disable(token: string): Promise<void> {
  await execute('UPDATE cake_auth SET is_disabled = 1 WHERE token = ?', [token])
}
