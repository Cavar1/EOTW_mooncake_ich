/** 管理端认证接口：登录、下线、登录状态 */
import { request } from './http'

/** 当前管理员信息 */
export interface AdminSelf {
  id: number
  name: string
  createTime: string
}

/** 登录结果 */
export interface AdminLoginResult {
  token: string
  admin: AdminSelf
}

/** 登录状态 */
export interface AdminLoginStatus {
  logged_in: boolean
  admin: AdminSelf | null
}

/** 登录：凭用户名密码换令牌 */
export async function login(name: string, password: string): Promise<AdminLoginResult> {
  const res = await request<AdminLoginResult>('/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ name, password }),
  })
  return res.data
}

/** 下线：使当前令牌在服务端失效 */
export async function logout(): Promise<void> {
  await request<null>('/admin/auth/logout', { method: 'POST' })
}

/** 查询登录状态（令牌无效时返回未登录而不是报错） */
export async function status(): Promise<AdminLoginStatus> {
  const res = await request<AdminLoginStatus>('/admin/auth/status')
  return res.data
}
