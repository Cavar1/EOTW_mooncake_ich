/** 管理端对话路由测试：mock service 层，验证鉴权、提示词管理与对话记录的增删改查 */
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/service/adminAuth.js', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  status: vi.fn(),
  authenticate: vi.fn(),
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
vi.mock('../../src/service/chatStream.js', () => ({
  assertOwnedMessage: vi.fn(),
  subscribeMessage: vi.fn(),
  pageAdminSessions: vi.fn(),
  getAdminSessionDetail: vi.fn(),
  deleteAdminSession: vi.fn(),
}))

import { createApp } from '../../src/app.js'
import * as adminAuthService from '../../src/service/adminAuth.js'
import * as chatPromptService from '../../src/service/chatPrompt.js'
import * as chatStreamService from '../../src/service/chatStream.js'
import { BusinessError } from '../../src/service/errors.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const AUTH = 'Bearer test-token'
const currentAdmin = { id: 1, name: 'root', createTime }

const prompt = {
  id: 1,
  promptContent: '你是月饼文化讲解员',
  enabled: false,
  createTime,
  creatorId: 1,
  updateTime: createTime,
  updaterId: 1,
}

/** 让鉴权中间件通过 */
function authedApp(): ReturnType<typeof createApp> {
  vi.mocked(adminAuthService.authenticate).mockResolvedValue(currentAdmin)
  return createApp()
}

describe('routes/admin/chat/prompts', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('未登录访问提示词列表返回 401', async () => {
    const res = await request(createApp()).get('/api/admin/chat/prompts')

    expect(res.status).toBe(401)
  })

  it('分页读提示词', async () => {
    vi.mocked(chatPromptService.pagePrompts).mockResolvedValue({
      list: [prompt],
      total: 1,
      page: 1,
      pageSize: 20,
    })

    const res = await request(authedApp()).get('/api/admin/chat/prompts').set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.data.total).toBe(1)
  })

  it('新增提示词', async () => {
    vi.mocked(chatPromptService.createPrompt).mockResolvedValue(prompt)

    const res = await request(authedApp())
      .post('/api/admin/chat/prompts')
      .send({ prompt_content: '你是月饼文化讲解员' })
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(chatPromptService.createPrompt).toHaveBeenCalledWith('你是月饼文化讲解员', 1)
  })

  it('新增提示词缺少内容返回 400', async () => {
    const res = await request(authedApp())
      .post('/api/admin/chat/prompts')
      .send({})
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(chatPromptService.createPrompt).not.toHaveBeenCalled()
  })

  it('启用指定提示词', async () => {
    vi.mocked(chatPromptService.enablePrompt).mockResolvedValue({ ...prompt, enabled: true })

    const res = await request(authedApp())
      .put('/api/admin/chat/prompts/1/enable')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.data.enabled).toBe(true)
  })

  it('停用当前启用项', async () => {
    const res = await request(authedApp())
      .put('/api/admin/chat/prompts/disable')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(chatPromptService.disablePrompt).toHaveBeenCalledWith(1)
  })

  it('删除启用中的提示词返回 400', async () => {
    vi.mocked(chatPromptService.deletePrompt).mockRejectedValue(
      new BusinessError(400, '启用中的提示词不可删除，请先停用'),
    )

    const res = await request(authedApp())
      .delete('/api/admin/chat/prompts/1')
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(res.body.message).toContain('不可删除')
  })
})

describe('routes/admin/chat/sessions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('分页读会话并支持按用户筛选', async () => {
    vi.mocked(chatStreamService.pageAdminSessions).mockResolvedValue({
      list: [
        { id: 1, userId: 7, title: '对话', banned: false, createTime, updateTime: createTime },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    })

    const res = await request(authedApp())
      .get('/api/admin/chat/sessions?userId=7')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(chatStreamService.pageAdminSessions).toHaveBeenCalledWith(1, 20, 7)
  })

  it('用户 id 非法返回 400', async () => {
    const res = await request(authedApp())
      .get('/api/admin/chat/sessions?userId=abc')
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(chatStreamService.pageAdminSessions).not.toHaveBeenCalled()
  })

  it('读会话详情', async () => {
    vi.mocked(chatStreamService.getAdminSessionDetail).mockResolvedValue({
      session: {
        id: 1,
        userId: 7,
        title: '对话',
        banned: false,
        createTime,
        updateTime: createTime,
      },
      messages: [],
    })

    const res = await request(authedApp())
      .get('/api/admin/chat/sessions/1')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(chatStreamService.getAdminSessionDetail).toHaveBeenCalledWith(1)
  })

  it('删除会话', async () => {
    const res = await request(authedApp())
      .delete('/api/admin/chat/sessions/1')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(chatStreamService.deleteAdminSession).toHaveBeenCalledWith(1)
  })
})
