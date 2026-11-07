/** 前台用户认证接口：注册、登录、下线、登录状态 */
import { request } from './http'

/** 当前前台用户信息 */
export interface UserSelf {
  id: number
  name: string
}

/** 登录结果 */
export interface UserLoginResult {
  token: string
  user: UserSelf
}

/** 登录状态 */
export interface UserLoginStatus {
  logged_in: boolean
  user: UserSelf | null
}

/** 注册：凭用户名密码创建账号，返回新用户信息 */
export async function register(name: string, password: string): Promise<UserSelf> {
  const res = await request<UserSelf>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, password }),
  })
  return res.data
}

/** 登录：凭用户名密码换令牌 */
export async function login(name: string, password: string): Promise<UserLoginResult> {
  const res = await request<UserLoginResult>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ name, password }),
  })
  return res.data
}

/** 下线：使当前令牌在服务端失效 */
export async function logout(): Promise<void> {
  await request<null>('/auth/logout', { method: 'POST' })
}

/** 查询登录状态（令牌无效时返回未登录而不是报错） */
export async function status(): Promise<UserLoginStatus> {
  const res = await request<UserLoginStatus>('/auth/status')
  return res.data
}
