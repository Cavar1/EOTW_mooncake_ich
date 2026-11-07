/** 管理端用户令牌管理路由：活跃会话分页、单条吊销（统一要求管理员令牌） */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { UserTokenPage } from '../../store/authToken.js'
import { requireAdmin } from '../../middlewares/admin-auth.js'
import * as userTokenService from '../../service/userTokens.js'
import { optionalPositiveIntQuery, parseId, parsePageQuery } from '../params.js'

export const adminUserTokensRouter = Router()

adminUserTokensRouter.use(requireAdmin)

/** 分页读活跃会话，可按用户筛选 */
adminUserTokensRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const userId = optionalPositiveIntQuery(req, 'userId', 'userId')
    const data: UserTokenPage = await userTokenService.pageActiveTokens(page, pageSize, userId)
    const body: ApiResponse<UserTokenPage> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 吊销单个会话 */
adminUserTokensRouter.delete('/:id', async (req, res, next) => {
  try {
    await userTokenService.revokeToken(parseId(req))
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
