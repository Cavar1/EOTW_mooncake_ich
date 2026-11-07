/** cake_admin_auth 表的数据访问接口（管理员令牌，含过期、续期与会话管理查询） */
import type { ExecuteValues, RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows } from './db.js'

/** 活跃令牌业务对象（token 仅保留前缀用于展示，明文不出接口） */
export interface AdminTokenEntity {
  id: number
  adminId: number
  adminName: string
  tokenPrefix: string
  loginIp: string | null
  loginUa: string | null
  createTime: Date
  lastActiveTime: Date
  expireTime: Date
}

/** 完整令牌行（含明文，仅供 service 内部清理缓存使用） */
export interface AdminTokenRecord extends AdminTokenEntity {
  token: string
}

/** 令牌对应的管理员与过期时间（校验结果，供 service 使用） */
export interface AdminTokenInfo {
  adminId: number
  expireTime: Date
}

/** 活跃令牌分页结果 */
export interface AdminTokenPage {
  list: AdminTokenEntity[]
  total: number
  page: number
  pageSize: number
}

/** 内部：令牌对应的管理员与过期时间 */
interface TokenInfoRow extends RowDataPacket, AdminTokenInfo {}

/** 内部：分页查询行 */
interface AdminTokenRow extends RowDataPacket, AdminTokenEntity {}

/** 内部：完整令牌行 */
interface AdminTokenRecordRow extends RowDataPacket, AdminTokenRecord {}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 内部：令牌明文行 */
interface TokenRow extends RowDataPacket {
  token: string
}

/** 只取活跃令牌（未下线且未过期）的公共条件 */
const ACTIVE_WHERE = 't.is_disabled = 0 AND t.expire_time > NOW()'

/** 会话分页的公共查询 */
const TOKEN_SELECT = `SELECT t.id, t.admin_id AS adminId, a.name AS adminName,
    SUBSTRING(t.token, 1, 8) AS tokenPrefix, t.login_ip AS loginIp, t.login_ua AS loginUa,
    t.create_time AS createTime, t.last_active_time AS lastActiveTime,
    t.expire_time AS expireTime
  FROM cake_admin_auth t
  INNER JOIN cake_admin a ON a.id = t.admin_id`

/** 签发令牌入库：过期时间为当前时间加 ttl 秒 */
export async function create(
  token: string,
  adminId: number,
  ttlSeconds: number,
  loginIp: string | null,
  loginUa: string | null,
): Promise<void> {
  await execute(
    `INSERT INTO cake_admin_auth
      (token, admin_id, is_disabled, expire_time, login_ip, login_ua, last_active_time)
     VALUES (?, ?, 0, DATE_ADD(NOW(), INTERVAL ? SECOND), ?, ?, NOW())`,
    [token, adminId, ttlSeconds, loginIp, loginUa],
  )
}

/** 查活跃令牌对应的管理员与过期时间；不存在、已下线或已过期返回 null */
export async function findActiveByToken(token: string): Promise<AdminTokenInfo | null> {
  return queryRow<TokenInfoRow>(
    `SELECT admin_id AS adminId, expire_time AS expireTime
     FROM cake_admin_auth
     WHERE token = ? AND is_disabled = 0 AND expire_time > NOW()`,
    [token],
  )
}

/** 剩余寿命不足 ttl 一半时续期，并刷新最近活跃时间 */
export async function renewIfNeeded(token: string, ttlSeconds: number): Promise<void> {
  await execute(
    `UPDATE cake_admin_auth
     SET expire_time = DATE_ADD(NOW(), INTERVAL ? SECOND), last_active_time = NOW()
     WHERE token = ? AND is_disabled = 0 AND expire_time > NOW()
       AND expire_time < DATE_ADD(NOW(), INTERVAL ? SECOND)`,
    [ttlSeconds, token, Math.floor(ttlSeconds / 2)],
  )
}

/** 分页查询活跃会话，可按管理员筛选 */
export async function pageActive(
  adminId: number | undefined,
  pageNo: number,
  pageSize: number,
): Promise<AdminTokenPage> {
  const offset = (pageNo - 1) * pageSize
  const where =
    adminId === undefined ? `WHERE ${ACTIVE_WHERE}` : `WHERE ${ACTIVE_WHERE} AND t.admin_id = ?`
  const filter: ExecuteValues[] = adminId === undefined ? [] : [adminId]

  const list = await queryRows<AdminTokenRow>(
    `${TOKEN_SELECT} ${where} ORDER BY t.last_active_time DESC, t.id LIMIT ? OFFSET ?`,
    [...filter, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    `SELECT COUNT(*) AS total
     FROM cake_admin_auth t
     INNER JOIN cake_admin a ON a.id = t.admin_id
     ${where}`,
    filter,
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查活跃会话（含令牌明文），供吊销前定位与清缓存 */
export async function findActiveById(id: number): Promise<AdminTokenRecord | null> {
  return queryRow<AdminTokenRecordRow>(
    `SELECT t.id, t.admin_id AS adminId, a.name AS adminName,
        SUBSTRING(t.token, 1, 8) AS tokenPrefix, t.token AS token,
        t.login_ip AS loginIp, t.login_ua AS loginUa, t.create_time AS createTime,
        t.last_active_time AS lastActiveTime, t.expire_time AS expireTime
     FROM cake_admin_auth t
     INNER JOIN cake_admin a ON a.id = t.admin_id
     WHERE t.id = ? AND ${ACTIVE_WHERE}`,
    [id],
  )
}

/** 某管理员全部活跃令牌的明文，供批量吊销后清理缓存 */
export async function listActiveTokensByAdmin(adminId: number): Promise<string[]> {
  const rows = await queryRows<TokenRow>(
    `SELECT token FROM cake_admin_auth
     WHERE admin_id = ? AND is_disabled = 0 AND expire_time > NOW()`,
    [adminId],
  )
  return rows.map((row) => row.token)
}

/** 按主键吊销（下线）令牌 */
export async function disableById(id: number): Promise<void> {
  await execute('UPDATE cake_admin_auth SET is_disabled = 1 WHERE id = ? AND is_disabled = 0', [id])
}

/** 吊销某管理员全部令牌；exceptToken 用于保留当前登录会话 */
export async function disableByAdminId(adminId: number, exceptToken?: string): Promise<void> {
  const params: ExecuteValues[] = [adminId]
  let sql = 'UPDATE cake_admin_auth SET is_disabled = 1 WHERE admin_id = ? AND is_disabled = 0'
  if (exceptToken !== undefined) {
    sql += ' AND token <> ?'
    params.push(exceptToken)
  }
  await execute(sql, params)
}

/** 按令牌下线（当前令牌失效） */
export async function disable(token: string): Promise<void> {
  await execute('UPDATE cake_admin_auth SET is_disabled = 1 WHERE token = ?', [token])
}

/** 清理已过期令牌行 */
export async function cleanExpired(): Promise<void> {
  await execute('DELETE FROM cake_admin_auth WHERE expire_time < NOW()')
}
