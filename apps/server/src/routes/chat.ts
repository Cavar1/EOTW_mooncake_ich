/** 前台对话路由：会话分页/新建/详情、提问受理、消息 SSE 流式读取 */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import { currentUser, requireUser } from '../middlewares/user-auth.js'
import * as chatService from '../service/chat.js'
import * as chatStreamService from '../service/chatStream.js'
import { optionalString, parseId, parsePageQuery, requireString } from './params.js'

export const chatRouter = Router()

chatRouter.use(requireUser)

/** 分页读我的会话 */
chatRouter.get('/sessions', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const data = await chatService.pageSessions(currentUser(res).user.id, page, pageSize)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 新建会话 */
chatRouter.post('/sessions', async (req, res, next) => {
  try {
    const title = optionalString(req.body, 'title', '会话标题', 50)
    const data = await chatService.createSession(currentUser(res).user.id, title)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读会话详情（含消息历史） */
chatRouter.get('/sessions/:id', async (req, res, next) => {
  try {
    const data = await chatService.getSessionDetail(currentUser(res).user.id, parseId(req))
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 提问：审核通过后受理并拉起后台事务，立即返回 messageId */
chatRouter.post('/sessions/:id/messages', async (req, res, next) => {
  try {
    const content = requireString(req.body, 'content', '提问内容')
    const data = await chatService.ask(currentUser(res).user.id, parseId(req), content)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 消息流式读取（SSE）：先快照再增量续推，直到事务结束 */
chatRouter.get('/messages/:id/stream', async (req, res, next) => {
  try {
    const { user } = currentUser(res)
    const messageId = parseId(req)
    // 先校验归属，避免响应头发出后才发现不存在
    await chatStreamService.assertOwnedMessage(user.id, messageId)

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders()

    let closed = false
    req.on('close', () => {
      closed = true
    })

    for await (const event of chatStreamService.subscribeMessage(user.id, messageId)) {
      if (closed) {
        break
      }
      res.write(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`)
    }
    res.end()
  } catch (err) {
    if (res.headersSent) {
      res.end()
      return
    }
    next(err)
  }
})
