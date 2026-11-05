/** 管理端认证路由：登录、下线、登录状态 */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import { currentAdmin, requireAdmin } from '../../middlewares/admin-auth.js'
import { readBearerToken } from '../../middlewares/bearer.js'
import * as adminAuthService from '../../service/adminAuth.js'
import { MAX_NAME_CHARS, MAX_PASSWORD_CHARS, requireString } from '../params.js'

export const adminAuthRouter = Router()

/** 登录：凭用户名密码换令牌，同时记录来源 IP 与 UA 供会话管理审计 */
adminAuthRouter.post('/login', async (req, res, next) => {
  try {
    const name = requireString(req.body, 'name', '用户名', MAX_NAME_CHARS)
    const password = requireString(req.body, 'password', '密码', MAX_PASSWORD_CHARS)
    const data = await adminAuthService.login(name, password, {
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
adminAuthRouter.post('/logout', requireAdmin, async (_req, res, next) => {
  try {
    await adminAuthService.logout(currentAdmin(res).adminToken)
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 登录状态：无令牌或令牌失效均返回未登录 */
adminAuthRouter.get('/status', async (req, res, next) => {
  try {
    const token = readBearerToken(req.headers.authorization) ?? undefined
    const data = await adminAuthService.status(token)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
