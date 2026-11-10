/** 管理端用户管理业务逻辑：分页、查单个、新增（判重 + 哈希）、修改（重置密码联动吊销会话）、删除 */
import bcrypt from 'bcryptjs'
import * as userStore from '../store/user.js'
import type { UserEntity, UserPage, UserUpdateInput } from '../store/user.js'
import { cacheDel, cacheDelPattern, cacheGet, cacheKeys, cacheSet } from '../store/redis.js'
import { revokeUserTokens } from './userTokens.js'
import { BusinessError } from './errors.js'
import { assertPasswordFitsBcrypt } from './password.js'

/** bcrypt 哈希强度 */
const SALT_ROUNDS = 10

/** 判别 MySQL 唯一键冲突（并发下判重失手由唯一索引兜底） */
function isDuplicateEntry(err: unknown): boolean {
  return (err as { code?: string } | null | undefined)?.code === 'ER_DUP_ENTRY'
}

/** 分页查询用户（优先缓存），可按用户名模糊过滤 */
export async function pageUsers(
  pageNo: number,
  pageSize: number,
  name?: string,
): Promise<UserPage> {
  const key = cacheKeys.userPage(pageNo, pageSize, name)
  const cached = await cacheGet<UserPage>(key)
  if (cached) {
    return cached
  }
  const page = await userStore.page(pageNo, pageSize, name)
  await cacheSet(key, page)
  return page
}

/** 按主键查用户，未命中抛 404（直查库，避免与前台的用户缓存形状混用） */
export async function getUser(id: number): Promise<UserEntity> {
  const user = await userStore.findById(id)
  if (!user) {
    throw new BusinessError(404, '用户不存在')
  }
  return user
}

/** 新增用户：用户名判重后哈希密码入库，成功后失效分页缓存 */
export async function createUser(name: string, password: string): Promise<UserEntity> {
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
  await cacheDelPattern(cacheKeys.userPagePattern)
  return created
}

/** 修改用户：存在性校验、改名判重、新密码哈希；改密码时吊销该用户全部会话 */
export async function updateUser(id: number, input: UserUpdateInput): Promise<UserEntity> {
  const current = await getUser(id)

  const patch: UserUpdateInput = {}
  // 仅在真正改名时判重，避免提交原值被误判为冲突
  if (input.name !== undefined && input.name !== current.name) {
    if (await userStore.existsByName(input.name)) {
      throw new BusinessError(409, '用户名已存在')
    }
    patch.name = input.name
  }
  if (input.password !== undefined) {
    assertPasswordFitsBcrypt(input.password)
    patch.password = await bcrypt.hash(input.password, SALT_ROUNDS)
  }

  try {
    await userStore.update(id, patch)
  } catch (err) {
    if (isDuplicateEntry(err)) {
      throw new BusinessError(409, '用户名已存在')
    }
    throw err
  }
  await cacheDel([cacheKeys.user(id)])
  await cacheDelPattern(cacheKeys.userPagePattern)
  if (patch.password !== undefined) {
    await revokeUserTokens(id)
  }
  return getUser(id)
}

/** 软删除用户：保留交互统计，失效缓存并吊销其全部令牌 */
export async function deleteUser(id: number): Promise<void> {
  await getUser(id)
  await userStore.remove(id)
  await cacheDel([cacheKeys.user(id)])
  await cacheDelPattern(cacheKeys.userPagePattern)
  await revokeUserTokens(id)
}
