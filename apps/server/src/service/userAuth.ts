/** 前台用户认证业务逻辑：注册、登录签发令牌、下线失效、登录状态查询（令牌校验走缓存，滑动续期） */
import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { env } from '../config/env.js'
import * as userStore from '../store/user.js'
import * as authTokenStore from '../store/authToken.js'
import type { UserEntity } from '../store/user.js'
import { cacheDel, cacheGet, cacheKeys, cacheSet } from '../store/redis.js'
import { BusinessError } from './errors.js'
import { assertPasswordFitsBcrypt } from './password.js'

/** bcrypt 哈希强度 */
const SALT_ROUNDS = 10

/** 占位哈希：用户名未命中时跑一次同成本比对，避免响应耗时差异暴露用户名存在性 */
const DUMMY_HASH = bcrypt.hashSync('mooncake-dummy-password', 10)

/** 登录上下文：来源 IP 与 User-Agent，用于会话审计，均可为空 */
export interface LoginMeta {
  ip: string | null
  ua: string | null
}

/** 缺省登录上下文 */
const EMPTY_LOGIN_META: LoginMeta = { ip: null, ua: null }

/** 审计字段上限（与 cake_auth 的 login_ip / login_ua 字段宽度一致） */
const MAX_IP_CHARS = 45
const MAX_UA_CHARS = 255

/** 按字段宽度截断审计值，空值统一为 null */
function clip(value: string | null, maxChars: number): string | null {
  return value ? value.slice(0, maxChars) : null
}

/** 前台用户对外形状（不含密码与创建时间） */
export interface UserSelf {
  id: number
  name: string
}

/** 登录结果：令牌 + 用户信息 */
export interface UserLoginResult {
  token: string
  user: UserSelf
}

/** 登录状态 */
export interface UserLoginStatus {
  logged_in: boolean
  user: UserSelf | null
}

/** 裁剪为对外形状 */
function toSelf(user: UserEntity): UserSelf {
  return { id: user.id, name: user.name }
}

/** 判别 MySQL 唯一键冲突（并发下判重失手由唯一索引兜底） */
function isDuplicateEntry(err: unknown): boolean {
  return (err as { code?: string } | null | undefined)?.code === 'ER_DUP_ENTRY'
}

/** 注册：用户名判重后哈希密码入库，返回用户信息（不自动登录） */
export async function register(name: string, password: string): Promise<UserSelf> {
  assertPasswordFitsBcrypt(password)
  if (await userStore.existsByName(name)) {
    throw new BusinessError(409, '用户名已存在')
  }
  const hashed = await bcrypt.hash(password, SALT_ROUNDS)
  let created: UserEntity
  try {
    created = await userStore.create({ name, password: hashed })
  } catch (err) {
    if (isDuplicateEntry(err)) {
      throw new BusinessError(409, '用户名已存在')
    }
    throw err
  }
  return toSelf(created)
}

/** 登录：比对密码成功则签发带过期时间的令牌入库 */
export async function login(
  name: string,
  password: string,
  meta: LoginMeta = EMPTY_LOGIN_META,
): Promise<UserLoginResult> {
  assertPasswordFitsBcrypt(password)
  const row = await userStore.findAuthByName(name)
  if (!row) {
    await bcrypt.compare(password, DUMMY_HASH)
    throw new BusinessError(400, '用户名或密码错误')
  }
  const matched = await bcrypt.compare(password, row.password)
  if (!matched) {
    throw new BusinessError(400, '用户名或密码错误')
  }

  const token = randomBytes(32).toString('hex')
  await authTokenStore.create(
    token,
    row.id,
    env.auth.userTokenTtl,
    clip(meta.ip, MAX_IP_CHARS),
    clip(meta.ua, MAX_UA_CHARS),
  )
  await authTokenStore.cleanExpired()
  return { token, user: { id: row.id, name: row.name } }
}

/** 下线：当前令牌在服务端失效，同时清除令牌缓存 */
export async function logout(token: string): Promise<void> {
  await authTokenStore.disable(token)
  await cacheDel([cacheKeys.userToken(token)], { retries: 1 })
}

/** 按 id 读用户（优先缓存），不存在返回 null */
async function findUserCached(userId: number): Promise<UserSelf | null> {
  const key = cacheKeys.user(userId)
  const cached = await cacheGet<UserSelf>(key)
  if (cached) {
    return cached
  }
  const user = await userStore.findById(userId)
  if (!user) {
    return null
  }
  const self = toSelf(user)
  await cacheSet(key, self)
  return self
}

/** 查令牌对应的用户，供鉴权中间件使用；无效或已过期返回 null */
export async function authenticate(token: string): Promise<UserSelf | null> {
  const key = cacheKeys.userToken(token)
  const cachedUserId = await cacheGet<string>(key)
  let userId: number
  if (cachedUserId) {
    userId = Number(cachedUserId)
  } else {
    const found = await authTokenStore.findActiveByToken(token)
    if (found === null) {
      return null
    }
    userId = found.userId
    // 只在真实查库校验时判断续期，缓存命中不续期（缓存寿命远小于令牌 TTL）
    await authTokenStore.renewIfNeeded(token, env.auth.userTokenTtl)
    await cacheSet(key, String(userId))
  }
  return findUserCached(userId)
}

/** 登录状态：无令牌或令牌失效均返回未登录，不抛错误 */
export async function status(token?: string): Promise<UserLoginStatus> {
  if (!token) {
    return { logged_in: false, user: null }
  }
  const user = await authenticate(token)
  return user ? { logged_in: true, user } : { logged_in: false, user: null }
}
