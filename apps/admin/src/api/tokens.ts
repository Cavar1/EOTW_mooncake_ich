/** 管理端令牌接口：活跃会话分页、单条吊销、按管理员吊销 */
import { request } from './http'
import type { PageResult } from './types'

/** 活跃会话（令牌仅返回前缀，不暴露明文） */
export interface AdminTokenDetail {
  id: number
  adminId: number
  adminName: string
  tokenPrefix: string
  loginIp: string | null
  loginUa: string | null
  createTime: string
  lastActiveTime: string
  expireTime: string
}

/** 分页读活跃会话，可按管理员筛选 */
export async function listTokens(
  page: number,
  pageSize: number,
  adminId?: number,
): Promise<PageResult<AdminTokenDetail>> {
  const res = await request<PageResult<AdminTokenDetail>>('/admin/tokens', {
    query: { page, pageSize, adminId },
  })
  return res.data
}

/** 吊销单个会话 */
export async function revokeToken(id: number): Promise<void> {
  await request<null>(`/admin/tokens/${id}`, { method: 'DELETE' })
}

/** 吊销指定管理员的全部会话 */
export async function revokeAdminTokens(adminId: number): Promise<void> {
  await request<null>(`/admin/admins/${adminId}/tokens`, { method: 'DELETE' })
}
