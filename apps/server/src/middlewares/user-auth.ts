/** 前台用户鉴权中间件：校验 Bearer 令牌并把当前用户挂到 res.locals */
import type { RequestHandler } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { UserSelf } from '../service/userAuth.js'
import { authenticate } from '../service/userAuth.js'
import { readBearerToken } from './bearer.js'

/** res.locals 中保存当前登录用户与令牌的键 */
export interface UserLocals {
  user: UserSelf
  userToken: string
}

/** 要求有效的前台用户令牌；失败直接 401，不进业务层 */
export const requireUser: RequestHandler = async (req, res, next) => {
  const token = readBearerToken(req.headers.authorization)
  if (!token) {
    const body: ApiResponse<null> = { code: 401, message: '未登录或令牌无效', data: null }
    res.status(401).json(body)
    return
  }

  try {
    const user = await authenticate(token)
    if (!user) {
      const body: ApiResponse<null> = { code: 401, message: '未登录或令牌无效', data: null }
      res.status(401).json(body)
      return
    }
    res.locals.user = user
    res.locals.userToken = token
    next()
  } catch (err) {
    next(err)
  }
}

/** 读取中间件写入的当前用户（仅在 requireUser 之后调用） */
export function currentUser(res: { locals: Record<string, unknown> }): UserLocals {
  return res.locals as unknown as UserLocals
}
