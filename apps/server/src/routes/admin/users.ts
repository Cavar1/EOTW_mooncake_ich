/** 管理端用户管理路由：分页、详情、增改删、吊销令牌（统一要求管理员令牌） */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { UserPage } from '../../store/user.js'
import { requireAdmin } from '../../middlewares/admin-auth.js'
import * as adminUserService from '../../service/adminUsers.js'
import * as userTokenService from '../../service/userTokens.js'
import {
  MAX_NAME_CHARS,
  MAX_PASSWORD_CHARS,
  optionalString,
  optionalStringQuery,
  parseId,
  parsePageQuery,
  requireString,
} from '../params.js'

export const adminUsersRouter = Router()

adminUsersRouter.use(requireAdmin)

/** 分页读用户，可按用户名模糊过滤 */
adminUsersRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const name = optionalStringQuery(req, 'name', '用户名', MAX_NAME_CHARS)
    const data: UserPage = await adminUserService.pageUsers(page, pageSize, name)
    const body: ApiResponse<UserPage> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 新增用户 */
adminUsersRouter.post('/', async (req, res, next) => {
  try {
    const name = requireString(req.body, 'name', '用户名', MAX_NAME_CHARS)
    const password = requireString(req.body, 'password', '密码', MAX_PASSWORD_CHARS)
    const data = await adminUserService.createUser(name, password)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读一个用户 */
adminUsersRouter.get('/:id', async (req, res, next) => {
  try {
    const data = await adminUserService.getUser(parseId(req))
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 修改用户：改密码时会吊销该用户全部会话 */
adminUsersRouter.put('/:id', async (req, res, next) => {
  try {
    const id = parseId(req)
    const name = optionalString(req.body, 'name', '用户名', MAX_NAME_CHARS)
    const password = optionalString(req.body, 'password', '密码', MAX_PASSWORD_CHARS)
    const data = await adminUserService.updateUser(id, { name, password })
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 吊销指定用户的全部登录会话 */
adminUsersRouter.delete('/:id/tokens', async (req, res, next) => {
  try {
    await userTokenService.revokeAllByUser(parseId(req))
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 删除用户 */
adminUsersRouter.delete('/:id', async (req, res, next) => {
  try {
    await adminUserService.deleteUser(parseId(req))
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
