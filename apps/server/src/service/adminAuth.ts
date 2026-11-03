/** 管理员认证业务逻辑：登录签发令牌、下线失效、登录状态查询（令牌校验走缓存） */
import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import * as adminStore from '../store/admin.js'
import * as adminAuthTokenStore from '../store/adminAuthToken.js'
import type { AdminEntity } from '../store/admin.js'
import { cacheDel, cacheGet, cacheKeys, cacheSet } from '../store/redis.js'
import { BusinessError } from './errors.js'
import { assertPasswordFitsBcrypt } from './password.js'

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

/** 登录：比对密码成功则签发令牌入库 */
export async function login(name: string, password: string): Promise<AdminLoginResult> {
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
  await adminAuthTokenStore.create(token, row.id)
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

/** 查令牌对应的管理员，供鉴权中间件使用；无效返回 null */
export async function authenticate(token: string): Promise<AdminEntity | null> {
  const key = cacheKeys.adminToken(token)
  const cachedAdminId = await cacheGet<string>(key)
  let adminId: number
  if (cachedAdminId) {
    adminId = Number(cachedAdminId)
  } else {
    const found = await adminAuthTokenStore.findAdminIdByToken(token)
    if (found === null) {
      return null
    }
    adminId = found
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
