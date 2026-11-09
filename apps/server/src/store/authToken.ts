/** cake_auth 表的数据访问接口（前台用户令牌，含过期、续期与会话管理查询） */
import type { ExecuteValues, RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows } from './db.js'

/** 活跃令牌业务对象（token 仅保留前缀用于展示，明文不出接口） */
export interface UserTokenEntity {
  id: number
  userId: number
  userName: string
  tokenPrefix: string
  loginIp: string | null
  loginUa: string | null
  createTime: Date
  lastActiveTime: Date
  expireTime: Date
}

/** 完整令牌行（含明文，仅供 service 内部清理缓存使用） */
export interface UserTokenRecord extends UserTokenEntity {
  token: string
}

/** 令牌对应的用户与过期时间（校验结果，供 service 使用） */
export interface UserTokenInfo {
  userId: number
  expireTime: Date
}

/** 活跃令牌分页结果 */
export interface UserTokenPage {
  list: UserTokenEntity[]
  total: number
  page: number
  pageSize: number
}

/** 内部：令牌对应的用户与过期时间 */
interface TokenInfoRow extends RowDataPacket, UserTokenInfo {}

/** 内部：分页查询行 */
interface UserTokenRow extends RowDataPacket, UserTokenEntity {}

/** 内部：完整令牌行 */
interface UserTokenRecordRow extends RowDataPacket, UserTokenRecord {}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 内部：令牌明文行 */
interface TokenRow extends RowDataPacket {
  token: string
}

/** 只取活跃令牌（未下线、未过期且用户未删除）的公共条件，仅用于 JOIN cake_user 的查询 */
const ACTIVE_WHERE = 't.is_disabled = 0 AND t.expire_time > NOW() AND u.delete_time IS NULL'

/** 会话分页的公共查询 */
const TOKEN_SELECT = `SELECT t.id, t.user_id AS userId, u.name AS userName,
    SUBSTRING(t.token, 1, 8) AS tokenPrefix, t.login_ip AS loginIp, t.login_ua AS loginUa,
    t.create_time AS createTime, t.last_active_time AS lastActiveTime,
    t.expire_time AS expireTime
  FROM cake_auth t
  INNER JOIN cake_user u ON u.id = t.user_id`

/** 签发令牌入库：过期时间为当前时间加 ttl 秒 */
export async function create(
  token: string,
  userId: number,
  ttlSeconds: number,
  loginIp: string | null,
  loginUa: string | null,
): Promise<void> {
  await execute(
    `INSERT INTO cake_auth
      (token, user_id, is_disabled, expire_time, login_ip, login_ua, last_active_time)
     VALUES (?, ?, 0, DATE_ADD(NOW(), INTERVAL ? SECOND), ?, ?, NOW())`,
    [token, userId, ttlSeconds, loginIp, loginUa],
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

/** 剩余寿命不足 ttl 一半时续期，并刷新最近活跃时间 */
export async function renewIfNeeded(token: string, ttlSeconds: number): Promise<void> {
  await execute(
    `UPDATE cake_auth
     SET expire_time = DATE_ADD(NOW(), INTERVAL ? SECOND), last_active_time = NOW()
     WHERE token = ? AND is_disabled = 0 AND expire_time > NOW()
       AND expire_time < DATE_ADD(NOW(), INTERVAL ? SECOND)`,
    [ttlSeconds, token, Math.floor(ttlSeconds / 2)],
  )
}

/** 分页查询活跃会话，可按用户筛选 */
export async function pageActive(
  userId: number | undefined,
  pageNo: number,
  pageSize: number,
): Promise<UserTokenPage> {
  const offset = (pageNo - 1) * pageSize
  const where =
    userId === undefined ? `WHERE ${ACTIVE_WHERE}` : `WHERE ${ACTIVE_WHERE} AND t.user_id = ?`
  const filter: ExecuteValues[] = userId === undefined ? [] : [userId]

  const list = await queryRows<UserTokenRow>(
    `${TOKEN_SELECT} ${where} ORDER BY t.last_active_time DESC, t.id LIMIT ? OFFSET ?`,
    [...filter, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    `SELECT COUNT(*) AS total
     FROM cake_auth t
     INNER JOIN cake_user u ON u.id = t.user_id
     ${where}`,
    filter,
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查活跃会话（含令牌明文），供吊销前定位与清缓存 */
export async function findActiveById(id: number): Promise<UserTokenRecord | null> {
  return queryRow<UserTokenRecordRow>(
    `SELECT t.id, t.user_id AS userId, u.name AS userName,
        SUBSTRING(t.token, 1, 8) AS tokenPrefix, t.token AS token,
        t.login_ip AS loginIp, t.login_ua AS loginUa, t.create_time AS createTime,
        t.last_active_time AS lastActiveTime, t.expire_time AS expireTime
     FROM cake_auth t
     INNER JOIN cake_user u ON u.id = t.user_id
     WHERE t.id = ? AND ${ACTIVE_WHERE}`,
    [id],
  )
}

/** 某用户全部活跃令牌的明文，供批量吊销后清理缓存 */
export async function listActiveTokensByUser(userId: number): Promise<string[]> {
  const rows = await queryRows<TokenRow>(
    `SELECT token FROM cake_auth
     WHERE user_id = ? AND is_disabled = 0 AND expire_time > NOW()`,
    [userId],
  )
  return rows.map((row) => row.token)
}

/** 按主键吊销（下线）令牌 */
export async function disableById(id: number): Promise<void> {
  await execute('UPDATE cake_auth SET is_disabled = 1 WHERE id = ? AND is_disabled = 0', [id])
}

/** 吊销某用户全部令牌 */
export async function disableByUserId(userId: number): Promise<void> {
  await execute('UPDATE cake_auth SET is_disabled = 1 WHERE user_id = ? AND is_disabled = 0', [
    userId,
  ])
}

/** 按令牌下线（当前令牌失效） */
export async function disable(token: string): Promise<void> {
  await execute('UPDATE cake_auth SET is_disabled = 1 WHERE token = ?', [token])
}

/** 清理已过期令牌行 */
export async function cleanExpired(): Promise<void> {
  await execute('DELETE FROM cake_auth WHERE expire_time < NOW()')
}
