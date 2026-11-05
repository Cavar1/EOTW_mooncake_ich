/** 管理端令牌管理路由：活跃会话分页、单条吊销（统一要求管理员令牌） */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { AdminTokenPage } from '../../store/adminAuthToken.js'
import { currentAdmin, requireAdmin } from '../../middlewares/admin-auth.js'
import * as adminTokenService from '../../service/adminTokens.js'
import { optionalPositiveIntQuery, parseId, parsePageQuery } from '../params.js'

export const adminTokensRouter = Router()

adminTokensRouter.use(requireAdmin)

/** 分页读活跃会话，可按管理员筛选 */
adminTokensRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const adminId = optionalPositiveIntQuery(req, 'adminId', 'adminId')
    const data: AdminTokenPage = await adminTokenService.pageActiveTokens(page, pageSize, adminId)
    const body: ApiResponse<AdminTokenPage> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 吊销单个会话 */
adminTokensRouter.delete('/:id', async (req, res, next) => {
  try {
    await adminTokenService.revokeToken(parseId(req), currentAdmin(res).adminToken)
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
