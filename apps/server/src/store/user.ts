/** cake_user 表的数据访问接口（前台用户，出口统一 camelCase） */
import type { ExecuteValues, RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows } from './db.js'

/** 用户业务对象（不含密码） */
export interface UserEntity {
  id: number
  name: string
  createTime: Date
}

/** 登录比对专用行（含密码，禁止流入响应） */
export interface UserAuthRow {
  id: number
  name: string
  password: string
  createTime: Date
}

/** 用户分页结果 */
export interface UserPage {
  list: UserEntity[]
  total: number
  page: number
  pageSize: number
}

/** 新增用户入参 */
export interface UserCreateInput {
  name: string
  password: string
}

/** 修改用户入参（仅更新给定的字段） */
export interface UserUpdateInput {
  name?: string
  password?: string
}

/** 内部：用户查询行 */
interface UserEntityRow extends RowDataPacket, UserEntity {}

/** 内部：按名查询的登录行 */
interface AuthRow extends RowDataPacket, UserAuthRow {}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 内部：EXISTS 行 */
interface HitRow extends RowDataPacket {
  hit: number
}

/** 基础查询 */
const USER_SELECT = 'SELECT id, name, create_time AS createTime FROM cake_user'

/** 分页查询用户 */
export async function page(pageNo: number, pageSize: number): Promise<UserPage> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<UserEntityRow>(`${USER_SELECT} ORDER BY id LIMIT ? OFFSET ?`, [
    pageSize,
    offset,
  ])
  const totals = await queryRows<TotalRow>('SELECT COUNT(*) AS total FROM cake_user')
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查用户，未命中返回 null */
export async function findById(id: number): Promise<UserEntity | null> {
  return queryRow<UserEntityRow>(`${USER_SELECT} WHERE id = ?`, [id])
}

/** 按用户名查登录行（含密码），仅登录比对使用 */
export async function findAuthByName(name: string): Promise<UserAuthRow | null> {
  return queryRow<AuthRow>(
    'SELECT id, name, password, create_time AS createTime FROM cake_user WHERE name = ?',
    [name],
  )
}

/** 用户名是否已存在（注册判重） */
export async function existsByName(name: string): Promise<boolean> {
  const rows = await queryRows<HitRow>(
    'SELECT EXISTS(SELECT 1 FROM cake_user WHERE name = ?) AS hit',
    [name],
  )
  return rows[0]?.hit === 1
}

/** 新增用户，返回完整业务对象 */
export async function create(input: UserCreateInput): Promise<UserEntity> {
  const result = await execute('INSERT INTO cake_user (name, password) VALUES (?, ?)', [
    input.name,
    input.password,
  ])
  const user = await findById(result.insertId)
  if (!user) {
    throw new Error(`user created but not found: ${result.insertId}`)
  }
  return user
}

/** 按主键更新给定字段 */
export async function update(id: number, input: UserUpdateInput): Promise<void> {
  const sets: string[] = []
  const params: ExecuteValues[] = []
  if (input.name !== undefined) {
    sets.push('name = ?')
    params.push(input.name)
  }
  if (input.password !== undefined) {
    sets.push('password = ?')
    params.push(input.password)
  }
  if (sets.length === 0) {
    return
  }
  params.push(id)
  await execute(`UPDATE cake_user SET ${sets.join(', ')} WHERE id = ?`, params)
}

/** 按主键删除用户 */
export async function remove(id: number): Promise<void> {
  await execute('DELETE FROM cake_user WHERE id = ?', [id])
}
