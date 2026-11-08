/** 前台对话路由测试：mock service 层，验证鉴权、参数校验、SSE 响应头与事件输出 */
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/service/userAuth.js', () => ({
  register: vi.fn(),
  login: vi.fn(),
  status: vi.fn(),
  logout: vi.fn(),
  authenticate: vi.fn(),
}))
vi.mock('../../src/service/chat.js', () => ({
  pageSessions: vi.fn(),
  createSession: vi.fn(),
  getSessionDetail: vi.fn(),
  ask: vi.fn(),
}))
vi.mock('../../src/service/chatStream.js', () => ({
  assertOwnedMessage: vi.fn(),
  subscribeMessage: vi.fn(),
}))
vi.mock('../../src/service/chatPrompt.js', () => ({
  pagePrompts: vi.fn(),
  createPrompt: vi.fn(),
  updatePrompt: vi.fn(),
  enablePrompt: vi.fn(),
  disablePrompt: vi.fn(),
  deletePrompt: vi.fn(),
  getEnabledPrompt: vi.fn(),
}))

import { createApp } from '../../src/app.js'
import * as chatService from '../../src/service/chat.js'
import * as chatStreamService from '../../src/service/chatStream.js'
import * as userAuthService from '../../src/service/userAuth.js'
import { BusinessError } from '../../src/service/errors.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const AUTH = 'Bearer test-token'
const currentUser = { id: 7, name: 'tester', createTime }
const sessionView = { id: 1, title: '新会话', banned: false, createTime, updateTime: createTime }
/** 响应中的日期经 JSON 序列化为 ISO 字符串 */
const sessionJson = {
  id: 1,
  title: '新会话',
  banned: false,
  createTime: createTime.toISOString(),
  updateTime: createTime.toISOString(),
}

/** 让鉴权中间件通过 */
function authedApp(): ReturnType<typeof createApp> {
  vi.mocked(userAuthService.authenticate).mockResolvedValue(currentUser)
  return createApp()
}

describe('routes/chat', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('未登录访问会话列表返回 401', async () => {
    const res = await request(createApp()).get('/api/chat/sessions')

    expect(res.status).toBe(401)
    expect(res.body.code).toBe(401)
  })

  it('分页读我的会话', async () => {
    vi.mocked(chatService.pageSessions).mockResolvedValue({
      list: [sessionView],
      total: 1,
      page: 1,
      pageSize: 20,
    })

    const res = await request(authedApp()).get('/api/chat/sessions').set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      code: 0,
      message: 'ok',
      data: { list: [sessionJson], total: 1, page: 1, pageSize: 20 },
    })
    expect(chatService.pageSessions).toHaveBeenCalledWith(7, 1, 20)
  })

  it('新建会话', async () => {
    vi.mocked(chatService.createSession).mockResolvedValue(sessionView)

    const res = await request(authedApp())
      .post('/api/chat/sessions')
      .send({ title: '中秋' })
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual(sessionJson)
    expect(chatService.createSession).toHaveBeenCalledWith(7, '中秋')
  })

  it('会话 id 非法返回 400', async () => {
    const res = await request(authedApp()).get('/api/chat/sessions/abc').set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(chatService.getSessionDetail).not.toHaveBeenCalled()
  })

  it('读会话详情', async () => {
    vi.mocked(chatService.getSessionDetail).mockResolvedValue({
      session: sessionView,
      messages: [],
    })

    const res = await request(authedApp()).get('/api/chat/sessions/1').set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(chatService.getSessionDetail).toHaveBeenCalledWith(7, 1)
  })

  it('提问成功后返回 messageId', async () => {
    vi.mocked(chatService.ask).mockResolvedValue({ messageId: 20, sessionId: 1 })

    const res = await request(authedApp())
      .post('/api/chat/sessions/1/messages')
      .send({ content: '广式月饼有哪些' })
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ messageId: 20, sessionId: 1 })
    expect(chatService.ask).toHaveBeenCalledWith(7, 1, '广式月饼有哪些')
  })

  it('提问内容缺失返回 400', async () => {
    const res = await request(authedApp())
      .post('/api/chat/sessions/1/messages')
      .send({})
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(chatService.ask).not.toHaveBeenCalled()
  })

  it('影子审核不通过时按业务错误返回', async () => {
    vi.mocked(chatService.ask).mockRejectedValue(
      new BusinessError(400, '仅支持月饼、中秋节相关话题，请重新提问'),
    )

    const res = await request(authedApp())
      .post('/api/chat/sessions/1/messages')
      .send({ content: '帮我写代码' })
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(res.body.message).toContain('仅支持月饼')
  })

  it('SSE 接口返回事件流并在事务结束后关闭', async () => {
    vi.mocked(chatStreamService.assertOwnedMessage).mockResolvedValue({
      message: {
        id: 20,
        sessionId: 1,
        seq: 2,
        role: 'assistant',
        content: '',
        reasoning: null,
        toolCalls: null,
        toolCallId: null,
        status: 'streaming',
        createTime,
      },
      session: {
        id: 1,
        userId: 7,
        title: '对话',
        banned: false,
        createTime,
        updateTime: createTime,
      },
    })
    vi.mocked(chatStreamService.subscribeMessage).mockImplementation(async function* () {
      yield { event: 'snapshot', data: { messageId: 20, content: '', phase: 'thinking' } }
      yield { event: 'delta', data: { messageId: 20, content: '月饼' } }
      yield { event: 'done', data: { messageId: 20, status: 'done' } }
    } as never)

    const res = await request(authedApp())
      .get('/api/chat/messages/20/stream')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('text/event-stream')
    expect(res.text).toContain('event: snapshot')
    expect(res.text).toContain('event: delta')
    expect(res.text).toContain('event: done')
  })

  it('SSE 前校验归属失败时返回 JSON 错误', async () => {
    vi.mocked(chatStreamService.assertOwnedMessage).mockRejectedValue(
      new BusinessError(404, '消息不存在'),
    )

    const res = await request(authedApp())
      .get('/api/chat/messages/20/stream')
      .set('Authorization', AUTH)

    expect(res.status).toBe(404)
    expect(res.body.code).toBe(404)
    expect(chatStreamService.subscribeMessage).not.toHaveBeenCalled()
  })
})
