/** 管理员鉴权中间件：校验 Bearer 令牌并把当前管理员挂到 res.locals */
import type { RequestHandler } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { AdminEntity } from '../store/admin.js'
import { authenticate } from '../service/adminAuth.js'

/** res.locals 中保存当前登录管理员与令牌的键 */
export interface AdminLocals {
  admin: AdminEntity
  adminToken: string
}

/** 从请求头解析 Bearer 令牌，缺失或格式错误返回 null */
export function readBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null
  }
  const [scheme, token] = header.split(' ')
  if (scheme !== 'Bearer' || !token) {
    return null
  }
  return token
}

/** 要求有效的管理员令牌；失败直接 401，不进业务层 */
export const requireAdmin: RequestHandler = async (req, res, next) => {
  const token = readBearerToken(req.headers.authorization)
  if (!token) {
    const body: ApiResponse<null> = { code: 401, message: '未登录或令牌无效', data: null }
    res.status(401).json(body)
    return
  }

  try {
    const admin = await authenticate(token)
    if (!admin) {
      const body: ApiResponse<null> = { code: 401, message: '未登录或令牌无效', data: null }
      res.status(401).json(body)
      return
    }
    res.locals.admin = admin
    res.locals.adminToken = token
    next()
  } catch (err) {
    next(err)
  }
}

/** 读取中间件写入的当前管理员（仅在 requireAdmin 之后调用） */
export function currentAdmin(res: { locals: Record<string, unknown> }): AdminLocals {
  return res.locals as unknown as AdminLocals
}
