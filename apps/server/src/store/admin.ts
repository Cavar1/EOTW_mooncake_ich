/** cake_admin 表的数据访问接口（管理员，出口统一 camelCase） */
import type { ExecuteValues, RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows } from './db.js'

/** 管理员业务对象（不含密码） */
export interface AdminEntity {
  id: number
  name: string
  createTime: Date
}

/** 登录比对专用行（含密码，禁止流入响应） */
export interface AdminAuthRow {
  id: number
  name: string
  password: string
  createTime: Date
}

/** 管理员分页结果 */
export interface AdminPage {
  list: AdminEntity[]
  total: number
  page: number
  pageSize: number
}

/** 新增管理员入参 */
export interface AdminCreateInput {
  name: string
  password: string
}

/** 修改管理员入参（仅更新给定的字段） */
export interface AdminUpdateInput {
  name?: string
  password?: string
}

/** 内部：管理员查询行 */
interface AdminEntityRow extends RowDataPacket, AdminEntity {}

/** 内部：按名查询的登录行 */
interface AuthRow extends RowDataPacket, AdminAuthRow {}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 内部：EXISTS 行 */
interface HitRow extends RowDataPacket {
  hit: number
}

/** 基础查询 */
const ADMIN_SELECT = 'SELECT id, name, create_time AS createTime FROM cake_admin'

/** 转义 LIKE 通配符，使关键词按字面量匹配 */
function escapeLike(keyword: string): string {
  return keyword.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/** 分页查询管理员，可按用户名模糊过滤 */
export async function page(pageNo: number, pageSize: number, name?: string): Promise<AdminPage> {
  const offset = (pageNo - 1) * pageSize
  const where = name === undefined ? '' : ' WHERE name LIKE ?'
  const params: ExecuteValues[] = name === undefined ? [] : [`%${escapeLike(name)}%`]
  const list = await queryRows<AdminEntityRow>(
    `${ADMIN_SELECT}${where} ORDER BY id LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    `SELECT COUNT(*) AS total FROM cake_admin${where}`,
    params,
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查管理员，未命中返回 null */
export async function findById(id: number): Promise<AdminEntity | null> {
  return queryRow<AdminEntityRow>(`${ADMIN_SELECT} WHERE id = ?`, [id])
}

/** 按用户名查登录行（含密码），仅登录比对使用 */
export async function findAuthByName(name: string): Promise<AdminAuthRow | null> {
  return queryRow<AuthRow>(
    'SELECT id, name, password, create_time AS createTime FROM cake_admin WHERE name = ?',
    [name],
  )
}

/** 用户名是否已存在（新增判重） */
export async function existsByName(name: string): Promise<boolean> {
  const rows = await queryRows<HitRow>(
    'SELECT EXISTS(SELECT 1 FROM cake_admin WHERE name = ?) AS hit',
    [name],
  )
  return rows[0]?.hit === 1
}

/** 新增管理员，返回完整业务对象 */
export async function create(input: AdminCreateInput): Promise<AdminEntity> {
  const result = await execute('INSERT INTO cake_admin (name, password) VALUES (?, ?)', [
    input.name,
    input.password,
  ])
  const admin = await findById(result.insertId)
  if (!admin) {
    throw new Error(`admin created but not found: ${result.insertId}`)
  }
  return admin
}

/** 按主键更新给定字段 */
export async function update(id: number, input: AdminUpdateInput): Promise<void> {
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
  await execute(`UPDATE cake_admin SET ${sets.join(', ')} WHERE id = ?`, params)
}

/** 按主键删除管理员 */
export async function remove(id: number): Promise<void> {
  await execute('DELETE FROM cake_admin WHERE id = ?', [id])
}
