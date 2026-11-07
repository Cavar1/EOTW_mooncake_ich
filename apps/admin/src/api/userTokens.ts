/** 管理端用户会话接口：活跃会话分页、单条吊销 */
import { request } from './http'
import type { PageResult } from './types'

/** 活跃会话（令牌仅返回前缀，不暴露明文） */
export interface UserTokenDetail {
  id: number
  userId: number
  userName: string
  tokenPrefix: string
  loginIp: string | null
  loginUa: string | null
  createTime: string
  lastActiveTime: string
  expireTime: string
}

/** 分页读用户活跃会话，可按用户筛选 */
export async function listUserTokens(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<PageResult<UserTokenDetail>> {
  const res = await request<PageResult<UserTokenDetail>>('/admin/user-tokens', {
    query: { page, pageSize, userId },
  })
  return res.data
}

/** 吊销单个用户会话 */
export async function revokeUserToken(id: number): Promise<void> {
  await request<null>(`/admin/user-tokens/${id}`, { method: 'DELETE' })
}
