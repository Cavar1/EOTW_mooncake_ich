/** 管理员管理业务逻辑：分页、查单个、新增（判重 + 哈希）、修改、删除（读走缓存，写后失效） */
import bcrypt from 'bcryptjs'
import * as adminStore from '../store/admin.js'
import type { AdminEntity, AdminPage, AdminUpdateInput } from '../store/admin.js'
import { cacheDel, cacheDelPattern, cacheGet, cacheKeys, cacheSet } from '../store/redis.js'
import { revokeAdminTokens } from './adminTokens.js'
import { BusinessError } from './errors.js'
import { assertPasswordFitsBcrypt } from './password.js'

/** bcrypt 哈希强度 */
const SALT_ROUNDS = 10

/** 判别 MySQL 唯一键冲突（并发下判重失手由唯一索引兜底） */
function isDuplicateEntry(err: unknown): boolean {
  return (err as { code?: string } | null | undefined)?.code === 'ER_DUP_ENTRY'
}

/** 分页查询管理员（优先缓存），可按用户名模糊过滤 */
export async function pageAdmins(
  pageNo: number,
  pageSize: number,
  name?: string,
): Promise<AdminPage> {
  const key = cacheKeys.adminPage(pageNo, pageSize, name)
  const cached = await cacheGet<AdminPage>(key)
  if (cached) {
    return cached
  }
  const page = await adminStore.page(pageNo, pageSize, name)
  await cacheSet(key, page)
  return page
}

/** 按主键查管理员（优先缓存），未命中抛 404 */
export async function getAdmin(id: number): Promise<AdminEntity> {
  const key = cacheKeys.admin(id)
  const cached = await cacheGet<AdminEntity>(key)
  if (cached) {
    return cached
  }
  const admin = await adminStore.findById(id)
  if (!admin) {
    throw new BusinessError(404, '管理员不存在')
  }
  await cacheSet(key, admin)
  return admin
}

/** 新增管理员：用户名判重后哈希密码入库，成功后失效分页缓存 */
export async function createAdmin(name: string, password: string): Promise<AdminEntity> {
  assertPasswordFitsBcrypt(password)
  if (await adminStore.existsByName(name)) {
    throw new BusinessError(409, '用户名已存在')
  }
  const hashed = await bcrypt.hash(password, SALT_ROUNDS)
  let created: AdminEntity
  try {
    created = await adminStore.create({ name, password: hashed })
  } catch (err) {
    if (isDuplicateEntry(err)) {
      throw new BusinessError(409, '用户名已存在')
    }
    throw err
  }
  await cacheDelPattern(cacheKeys.adminPagePattern)
  return created
}

/** 修改管理员：存在性校验、改名判重、新密码哈希；改密码时吊销该管理员其它会话（保留当前令牌） */
export async function updateAdmin(
  id: number,
  input: AdminUpdateInput,
  currentToken: string,
): Promise<AdminEntity> {
  const current = await getAdmin(id)

  const patch: AdminUpdateInput = {}
  // 仅在真正改名时判重，避免提交原值被误判为冲突
  if (input.name !== undefined && input.name !== current.name) {
    if (await adminStore.existsByName(input.name)) {
      throw new BusinessError(409, '用户名已存在')
    }
    patch.name = input.name
  }
  if (input.password !== undefined) {
    assertPasswordFitsBcrypt(input.password)
    patch.password = await bcrypt.hash(input.password, SALT_ROUNDS)
  }

  try {
    await adminStore.update(id, patch)
  } catch (err) {
    if (isDuplicateEntry(err)) {
      throw new BusinessError(409, '用户名已存在')
    }
    throw err
  }
  await cacheDel([cacheKeys.admin(id)])
  await cacheDelPattern(cacheKeys.adminPagePattern)
  if (patch.password !== undefined) {
    await revokeAdminTokens(id, currentToken)
  }
  return getAdmin(id)
}

/** 删除管理员：不允许删除自己（避免当前令牌失去归属），并吊销其全部令牌 */
export async function deleteAdmin(id: number, currentAdminId: number): Promise<void> {
  await getAdmin(id)
  if (id === currentAdminId) {
    throw new BusinessError(400, '不能删除当前登录的管理员')
  }
  await adminStore.remove(id)
  await cacheDel([cacheKeys.admin(id)])
  await cacheDelPattern(cacheKeys.adminPagePattern)
  await revokeAdminTokens(id)
}
