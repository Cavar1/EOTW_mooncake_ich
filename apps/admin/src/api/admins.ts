/** 管理端管理员接口：分页、增改删 */
import { request } from './http'
import type { PageResult } from './types'

/** 管理员信息（密码永不返回） */
export interface AdminDetail {
  id: number
  name: string
  createTime: string
}

/** 分页读管理员，可按用户名模糊过滤 */
export async function listAdmins(
  page: number,
  pageSize: number,
  name?: string,
): Promise<PageResult<AdminDetail>> {
  const res = await request<PageResult<AdminDetail>>('/admin/admins', {
    query: { page, pageSize, name },
  })
  return res.data
}

/** 新增管理员 */
export async function createAdmin(name: string, password: string): Promise<AdminDetail> {
  const res = await request<AdminDetail>('/admin/admins', {
    method: 'POST',
    body: JSON.stringify({ name, password }),
  })
  return res.data
}

/** 修改管理员（密码可选，不传则不重置） */
export async function updateAdmin(
  id: number,
  payload: { name?: string; password?: string },
): Promise<AdminDetail> {
  const res = await request<AdminDetail>(`/admin/admins/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

/** 删除管理员 */
export async function deleteAdmin(id: number): Promise<void> {
  await request<null>(`/admin/admins/${id}`, { method: 'DELETE' })
}
