/** 管理端注入提示词路由：分页、新增、修改、启用/停用、删除 */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import { currentAdmin, requireAdmin } from '../../middlewares/admin-auth.js'
import * as chatPromptService from '../../service/chatPrompt.js'
import { parseId, parsePageQuery, requireString } from '../params.js'

export const adminChatPromptsRouter = Router()

adminChatPromptsRouter.use(requireAdmin)

/** 分页读提示词 */
adminChatPromptsRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const data = await chatPromptService.pagePrompts(page, pageSize)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 新增提示词 */
adminChatPromptsRouter.post('/', async (req, res, next) => {
  try {
    const content = requireString(req.body, 'prompt_content', '提示词内容')
    const data = await chatPromptService.createPrompt(content, currentAdmin(res).admin.id)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 停用当前启用项（须在 /:id 之前注册） */
adminChatPromptsRouter.put('/disable', async (_req, res, next) => {
  try {
    await chatPromptService.disablePrompt(currentAdmin(res).admin.id)
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 修改提示词内容 */
adminChatPromptsRouter.put('/:id', async (req, res, next) => {
  try {
    const content = requireString(req.body, 'prompt_content', '提示词内容')
    const data = await chatPromptService.updatePrompt(
      parseId(req),
      content,
      currentAdmin(res).admin.id,
    )
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 启用指定提示词 */
adminChatPromptsRouter.put('/:id/enable', async (req, res, next) => {
  try {
    const data = await chatPromptService.enablePrompt(parseId(req), currentAdmin(res).admin.id)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 删除提示词（启用中的不可删） */
adminChatPromptsRouter.delete('/:id', async (req, res, next) => {
  try {
    await chatPromptService.deletePrompt(parseId(req))
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
