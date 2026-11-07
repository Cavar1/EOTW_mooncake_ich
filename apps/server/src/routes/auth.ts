/** 前台认证路由：注册、登录、下线、登录状态 */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import { readBearerToken } from '../middlewares/bearer.js'
import { currentUser, requireUser } from '../middlewares/user-auth.js'
import * as userAuthService from '../service/userAuth.js'
import { MAX_NAME_CHARS, MAX_PASSWORD_CHARS, requireString } from './params.js'

export const authRouter = Router()

/** 注册：注册成功不自动登录 */
authRouter.post('/register', async (req, res, next) => {
  try {
    const name = requireString(req.body, 'name', '用户名', MAX_NAME_CHARS)
    const password = requireString(req.body, 'password', '密码', MAX_PASSWORD_CHARS)
    const data = await userAuthService.register(name, password)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 登录：凭用户名密码换令牌，同时记录来源 IP 与 UA 供会话管理审计 */
authRouter.post('/login', async (req, res, next) => {
  try {
    const name = requireString(req.body, 'name', '用户名', MAX_NAME_CHARS)
    const password = requireString(req.body, 'password', '密码', MAX_PASSWORD_CHARS)
    const data = await userAuthService.login(name, password, {
      ip: req.ip ?? null,
      ua: req.headers['user-agent'] ?? null,
    })
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 下线：使当前令牌失效 */
authRouter.post('/logout', requireUser, async (_req, res, next) => {
  try {
    await userAuthService.logout(currentUser(res).userToken)
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 登录状态：无令牌或令牌失效均返回未登录 */
authRouter.get('/status', async (req, res, next) => {
  try {
    const token = readBearerToken(req.headers.authorization) ?? undefined
    const data = await userAuthService.status(token)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
