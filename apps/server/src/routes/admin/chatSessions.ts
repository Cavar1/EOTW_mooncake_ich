/** 管理端对话记录路由：会话分页、会话详情（含工具调用全过程）、删除会话 */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import { requireAdmin } from '../../middlewares/admin-auth.js'
import * as chatStreamService from '../../service/chatStream.js'
import { optionalPositiveIntQuery, parseId, parsePageQuery } from '../params.js'

export const adminChatSessionsRouter = Router()

adminChatSessionsRouter.use(requireAdmin)

/** 分页读会话，可按 userId 筛选 */
adminChatSessionsRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const userId = optionalPositiveIntQuery(req, 'userId', '用户ID')
    const data = await chatStreamService.pageAdminSessions(page, pageSize, userId)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读会话详情 */
adminChatSessionsRouter.get('/:id', async (req, res, next) => {
  try {
    const data = await chatStreamService.getAdminSessionDetail(parseId(req))
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 软删除会话（消息与有效对话统计保留） */
adminChatSessionsRouter.delete('/:id', async (req, res, next) => {
  try {
    await chatStreamService.deleteAdminSession(parseId(req))
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
