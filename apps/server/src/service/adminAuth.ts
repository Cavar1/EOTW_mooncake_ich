/** 管理员认证业务逻辑：登录签发令牌、下线失效、登录状态查询（令牌校验走缓存，滑动续期） */
import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { env } from '../config/env.js'
import * as adminStore from '../store/admin.js'
import * as adminAuthTokenStore from '../store/adminAuthToken.js'
import type { AdminEntity } from '../store/admin.js'
import { cacheDel, cacheGet, cacheKeys, cacheSet } from '../store/redis.js'
import { BusinessError } from './errors.js'
import { assertPasswordFitsBcrypt } from './password.js'

/** 登录上下文：来源 IP 与 User-Agent，用于会话审计，均可为空 */
export interface LoginMeta {
  ip: string | null
  ua: string | null
}

/** 缺省登录上下文 */
const EMPTY_LOGIN_META: LoginMeta = { ip: null, ua: null }

/** 审计字段上限（与 cake_admin_auth 的 login_ip / login_ua 字段宽度一致） */
const MAX_IP_CHARS = 45
const MAX_UA_CHARS = 255

/** 按字段宽度截断审计值，空值统一为 null */
function clip(value: string | null, maxChars: number): string | null {
  return value ? value.slice(0, maxChars) : null
}

/** 登录结果：令牌 + 管理员信息 */
export interface AdminLoginResult {
  token: string
  admin: AdminEntity
}

/** 占位哈希：用户名未命中时跑一次同成本比对，避免响应耗时差异暴露用户名存在性 */
const DUMMY_HASH = bcrypt.hashSync('mooncake-dummy-password', 10)

/** 登录状态 */
export interface AdminLoginStatus {
  logged_in: boolean
  admin: AdminEntity | null
}

/** 登录：比对密码成功则签发带过期时间的令牌入库 */
export async function login(
  name: string,
  password: string,
  meta: LoginMeta = EMPTY_LOGIN_META,
): Promise<AdminLoginResult> {
  assertPasswordFitsBcrypt(password)
  const row = await adminStore.findAuthByName(name)
  if (!row) {
    await bcrypt.compare(password, DUMMY_HASH)
    throw new BusinessError(400, '用户名或密码错误')
  }
  const matched = await bcrypt.compare(password, row.password)
  if (!matched) {
    throw new BusinessError(400, '用户名或密码错误')
  }

  const token = randomBytes(32).toString('hex')
  await adminAuthTokenStore.create(
    token,
    row.id,
    env.auth.adminTokenTtl,
    clip(meta.ip, MAX_IP_CHARS),
    clip(meta.ua, MAX_UA_CHARS),
  )
  await adminAuthTokenStore.cleanExpired()
  return { token, admin: { id: row.id, name: row.name, createTime: row.createTime } }
}

/** 下线：当前令牌在服务端失效，同时清除令牌缓存 */
export async function logout(token: string): Promise<void> {
  await adminAuthTokenStore.disable(token)
  await cacheDel([cacheKeys.adminToken(token)], { retries: 1 })
}

/** 按 id 读管理员（优先缓存，与管理员管理的缓存共用 key），不存在返回 null */
async function findAdminCached(adminId: number): Promise<AdminEntity | null> {
  const key = cacheKeys.admin(adminId)
  const cached = await cacheGet<AdminEntity>(key)
  if (cached) {
    return cached
  }
  const admin = await adminStore.findById(adminId)
  if (admin) {
    await cacheSet(key, admin)
  }
  return admin
}

/** 查令牌对应的管理员，供鉴权中间件使用；无效或已过期返回 null */
export async function authenticate(token: string): Promise<AdminEntity | null> {
  const key = cacheKeys.adminToken(token)
  const cachedAdminId = await cacheGet<string>(key)
  let adminId: number
  if (cachedAdminId) {
    adminId = Number(cachedAdminId)
  } else {
    const found = await adminAuthTokenStore.findActiveByToken(token)
    if (found === null) {
      return null
    }
    adminId = found.adminId
    // 只在真实查库校验时判断续期，缓存命中不续期（缓存寿命远小于令牌 TTL）
    await adminAuthTokenStore.renewIfNeeded(token, env.auth.adminTokenTtl)
    await cacheSet(key, String(adminId))
  }
  return findAdminCached(adminId)
}

/** 登录状态：无令牌或令牌失效均返回未登录，不抛错误 */
export async function status(token?: string): Promise<AdminLoginStatus> {
  if (!token) {
    return { logged_in: false, admin: null }
  }
  const admin = await authenticate(token)
  return admin ? { logged_in: true, admin } : { logged_in: false, admin: null }
}
