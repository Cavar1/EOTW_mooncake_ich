/** cake_admin_auth 表的数据访问接口（管理员令牌） */
import { execute, queryRow } from './db.js'
import type { RowDataPacket } from 'mysql2'

/** 内部：令牌对应行的管理员 id */
interface AdminIdRow extends RowDataPacket {
  adminId: number
}

/** 签发令牌入库 */
export async function create(token: string, adminId: number): Promise<void> {
  await execute('INSERT INTO cake_admin_auth (token, admin_id, is_disabled) VALUES (?, ?, 0)', [
    token,
    adminId,
  ])
}

/** 查令牌对应管理员 id；不存在或已失效返回 null */
export async function findAdminIdByToken(token: string): Promise<number | null> {
  const row = await queryRow<AdminIdRow>(
    'SELECT admin_id AS adminId FROM cake_admin_auth WHERE token = ? AND is_disabled = 0',
    [token],
  )
  return row?.adminId ?? null
}

/** 按令牌下线（当前令牌失效） */
export async function disable(token: string): Promise<void> {
  await execute('UPDATE cake_admin_auth SET is_disabled = 1 WHERE token = ?', [token])
}
