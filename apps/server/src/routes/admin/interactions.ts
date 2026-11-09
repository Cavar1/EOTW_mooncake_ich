/** 管理端交互统计路由：文章读完、有效对话、打卡完成记录（统一要求管理员令牌） */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import { requireAdmin } from '../../middlewares/admin-auth.js'
import * as interactionStatsService from '../../service/interactionStats.js'
import { optionalPositiveIntQuery, parsePageQuery } from '../params.js'

export const adminInteractionsRouter = Router()

adminInteractionsRouter.use(requireAdmin)

/** 文章读完统计：全局排行，可按用户 ID 查其读完明细 */
adminInteractionsRouter.get('/reads', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const userId = optionalPositiveIntQuery(req, 'userId', '用户ID')
    const data = await interactionStatsService.getReadStats(page, pageSize, userId)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 有效对话统计：全局排行，可按用户 ID 查其有效对话明细 */
adminInteractionsRouter.get('/chats', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const userId = optionalPositiveIntQuery(req, 'userId', '用户ID')
    const data = await interactionStatsService.getChatStats(page, pageSize, userId)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 打卡完成记录分页，可按用户 ID 筛选 */
adminInteractionsRouter.get('/checkins', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const userId = optionalPositiveIntQuery(req, 'userId', '用户ID')
    const data = await interactionStatsService.getCheckinStats(page, pageSize, userId)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
