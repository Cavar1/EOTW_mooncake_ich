/** 管理员管理业务逻辑：分页、查单个、新增（判重 + 哈希）、修改、删除 */
import bcrypt from 'bcryptjs'
import * as adminStore from '../store/admin.js'
import type { AdminEntity, AdminPage, AdminUpdateInput } from '../store/admin.js'
import { BusinessError } from './errors.js'

/** bcrypt 哈希强度 */
const SALT_ROUNDS = 10

/** 判别 MySQL 唯一键冲突（并发下判重失手由唯一索引兜底） */
function isDuplicateEntry(err: unknown): boolean {
  return (err as { code?: string } | null | undefined)?.code === 'ER_DUP_ENTRY'
}

/** 分页查询管理员 */
export async function pageAdmins(pageNo: number, pageSize: number): Promise<AdminPage> {
  return adminStore.page(pageNo, pageSize)
}

/** 按主键查管理员，未命中抛 404 */
export async function getAdmin(id: number): Promise<AdminEntity> {
  const admin = await adminStore.findById(id)
  if (!admin) {
    throw new BusinessError(404, '管理员不存在')
  }
  return admin
}

/** 新增管理员：用户名判重后哈希密码入库 */
export async function createAdmin(name: string, password: string): Promise<AdminEntity> {
  if (await adminStore.existsByName(name)) {
    throw new BusinessError(409, '用户名已存在')
  }
  const hashed = await bcrypt.hash(password, SALT_ROUNDS)
  try {
    return await adminStore.create({ name, password: hashed })
  } catch (err) {
    if (isDuplicateEntry(err)) {
      throw new BusinessError(409, '用户名已存在')
    }
    throw err
  }
}

/** 修改管理员：存在性校验、改名判重、新密码哈希 */
export async function updateAdmin(id: number, input: AdminUpdateInput): Promise<AdminEntity> {
  const current = await adminStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '管理员不存在')
  }

  const patch: AdminUpdateInput = {}
  // 仅在真正改名时判重，避免提交原值被误判为冲突
  if (input.name !== undefined && input.name !== current.name) {
    if (await adminStore.existsByName(input.name)) {
      throw new BusinessError(409, '用户名已存在')
    }
    patch.name = input.name
  }
  if (input.password !== undefined) {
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
  return getAdmin(id)
}

/** 删除管理员：不允许删除自己（避免当前令牌失去归属） */
export async function deleteAdmin(id: number, currentAdminId: number): Promise<void> {
  const admin = await adminStore.findById(id)
  if (!admin) {
    throw new BusinessError(404, '管理员不存在')
  }
  if (id === currentAdminId) {
    throw new BusinessError(400, '不能删除当前登录的管理员')
  }
  await adminStore.remove(id)
}
