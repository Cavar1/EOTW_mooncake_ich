/** cake_auth 表的数据访问接口（前台用户令牌，含过期与续期） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow } from './db.js'

/** 令牌对应的用户与过期时间（校验结果，供 service 使用） */
export interface UserTokenInfo {
  userId: number
  expireTime: Date
}

/** 内部：令牌对应的用户与过期时间 */
interface TokenInfoRow extends RowDataPacket, UserTokenInfo {}

/** 签发令牌入库：过期时间为当前时间加 ttl 秒 */
export async function create(token: string, userId: number, ttlSeconds: number): Promise<void> {
  await execute(
    `INSERT INTO cake_auth (token, user_id, is_disabled, expire_time)
     VALUES (?, ?, 0, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [token, userId, ttlSeconds],
  )
}

/** 查活跃令牌对应的用户与过期时间；不存在、已下线或已过期返回 null */
export async function findActiveByToken(token: string): Promise<UserTokenInfo | null> {
  return queryRow<TokenInfoRow>(
    `SELECT user_id AS userId, expire_time AS expireTime
     FROM cake_auth
     WHERE token = ? AND is_disabled = 0 AND expire_time > NOW()`,
    [token],
  )
}

/** 剩余寿命不足 ttl 一半时续期 */
export async function renewIfNeeded(token: string, ttlSeconds: number): Promise<void> {
  await execute(
    `UPDATE cake_auth
     SET expire_time = DATE_ADD(NOW(), INTERVAL ? SECOND)
     WHERE token = ? AND is_disabled = 0 AND expire_time > NOW()
       AND expire_time < DATE_ADD(NOW(), INTERVAL ? SECOND)`,
    [ttlSeconds, token, Math.floor(ttlSeconds / 2)],
  )
}

/** 按令牌下线（当前令牌失效） */
export async function disable(token: string): Promise<void> {
  await execute('UPDATE cake_auth SET is_disabled = 1 WHERE token = ?', [token])
}

/** 清理已过期令牌行 */
export async function cleanExpired(): Promise<void> {
  await execute('DELETE FROM cake_auth WHERE expire_time < NOW()')
}
