/** 管理端管理员管理路由：分页、详情、增改删、吊销令牌（统一要求管理员令牌） */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { AdminPage } from '../../store/admin.js'
import { currentAdmin, requireAdmin } from '../../middlewares/admin-auth.js'
import * as adminService from '../../service/admin.js'
import * as adminTokenService from '../../service/adminTokens.js'
import {
  MAX_NAME_CHARS,
  MAX_PASSWORD_CHARS,
  optionalString,
  optionalStringQuery,
  parseId,
  parsePageQuery,
  requireString,
} from '../params.js'

export const adminAdminsRouter = Router()

adminAdminsRouter.use(requireAdmin)

/** 分页读管理员，可按用户名模糊过滤 */
adminAdminsRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const name = optionalStringQuery(req, 'name', '用户名', MAX_NAME_CHARS)
    const data: AdminPage = await adminService.pageAdmins(page, pageSize, name)
    const body: ApiResponse<AdminPage> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 新增管理员 */
adminAdminsRouter.post('/', async (req, res, next) => {
  try {
    const name = requireString(req.body, 'name', '用户名', MAX_NAME_CHARS)
    const password = requireString(req.body, 'password', '密码', MAX_PASSWORD_CHARS)
    const data = await adminService.createAdmin(name, password)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读一个管理员 */
adminAdminsRouter.get('/:id', async (req, res, next) => {
  try {
    const data = await adminService.getAdmin(parseId(req))
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 修改管理员：改密码时会吊销该管理员其它会话 */
adminAdminsRouter.put('/:id', async (req, res, next) => {
  try {
    const id = parseId(req)
    const name = optionalString(req.body, 'name', '用户名', MAX_NAME_CHARS)
    const password = optionalString(req.body, 'password', '密码', MAX_PASSWORD_CHARS)
    const data = await adminService.updateAdmin(
      id,
      { name, password },
      currentAdmin(res).adminToken,
    )
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 吊销指定管理员的全部登录会话 */
adminAdminsRouter.delete('/:id/tokens', async (req, res, next) => {
  try {
    await adminTokenService.revokeAllByAdmin(parseId(req), currentAdmin(res).admin.id)
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 删除管理员 */
adminAdminsRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = parseId(req)
    await adminService.deleteAdmin(id, currentAdmin(res).admin.id)
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
