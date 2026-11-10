/** 管理端用户接口：分页、增改删、吊销用户会话 */
import { request } from './http'
import type { PageResult } from './types'

/** 用户信息（密码永不返回） */
export interface UserDetail {
  id: number
  name: string
  createTime: string
}

/** 分页读用户，可按用户名模糊过滤 */
export async function listUsers(
  page: number,
  pageSize: number,
  name?: string,
): Promise<PageResult<UserDetail>> {
  const res = await request<PageResult<UserDetail>>('/admin/users', {
    query: { page, pageSize, name },
  })
  return res.data
}

/** 新增用户 */
export async function createUser(name: string, password: string): Promise<UserDetail> {
  const res = await request<UserDetail>('/admin/users', {
    method: 'POST',
    body: JSON.stringify({ name, password }),
  })
  return res.data
}

/** 修改用户（密码可选，不传则不重置） */
export async function updateUser(
  id: number,
  payload: { name?: string; password?: string },
): Promise<UserDetail> {
  const res = await request<UserDetail>(`/admin/users/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

/** 删除用户 */
export async function deleteUser(id: number): Promise<void> {
  await request<null>(`/admin/users/${id}`, { method: 'DELETE' })
}

/** 吊销指定用户的全部会话 */
export async function revokeUserTokens(userId: number): Promise<void> {
  await request<null>(`/admin/users/${userId}/tokens`, { method: 'DELETE' })
}
