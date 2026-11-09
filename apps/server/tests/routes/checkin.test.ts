/** 前台打卡路由测试：mock service 层，验证鉴权、参数校验与统一信封 */
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/service/userAuth.js', () => ({
  register: vi.fn(),
  login: vi.fn(),
  status: vi.fn(),
  logout: vi.fn(),
  authenticate: vi.fn(),
}))
vi.mock('../../src/service/checkin.js', () => ({
  getStatus: vi.fn(),
  complete: vi.fn(),
  reportRead: vi.fn(),
  hasRead: vi.fn(),
  listReadDocIds: vi.fn(),
}))

import { createApp } from '../../src/app.js'
import * as checkinService from '../../src/service/checkin.js'
import * as userAuthService from '../../src/service/userAuth.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const AUTH = 'Bearer test-token'
const currentUser = { id: 7, name: 'tester', createTime }
const status = {
  readCount: 20,
  readTarget: 20,
  chatCount: 3,
  chatTarget: 3,
  completed: true,
  completedTime: createTime.toISOString(),
}

/** 让鉴权中间件通过 */
function authedApp(): ReturnType<typeof createApp> {
  vi.mocked(userAuthService.authenticate).mockResolvedValue(currentUser)
  return createApp()
}

describe('routes/checkin', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('未登录访问打卡状态返回 401', async () => {
    const res = await request(createApp()).get('/api/checkin/status')

    expect(res.status).toBe(401)
    expect(res.body.code).toBe(401)
    expect(checkinService.getStatus).not.toHaveBeenCalled()
  })

  it('读打卡状态', async () => {
    vi.mocked(checkinService.getStatus).mockResolvedValue(status)

    const res = await request(authedApp()).get('/api/checkin/status').set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: status })
    expect(checkinService.getStatus).toHaveBeenCalledWith(7)
  })

  it('完成打卡返回最新状态', async () => {
    vi.mocked(checkinService.complete).mockResolvedValue(status)

    const res = await request(authedApp()).post('/api/checkin/complete').set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: status })
    expect(checkinService.complete).toHaveBeenCalledWith(7)
  })

  it('查全部已读文档 ID', async () => {
    vi.mocked(checkinService.listReadDocIds).mockResolvedValue([2, 3])

    const res = await request(authedApp()).get('/api/checkin/reads').set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: { docIds: [2, 3] } })
    expect(checkinService.listReadDocIds).toHaveBeenCalledWith(7)
  })

  it('未登录查询全部已读文档返回 401', async () => {
    const res = await request(createApp()).get('/api/checkin/reads')

    expect(res.status).toBe(401)
    expect(checkinService.listReadDocIds).not.toHaveBeenCalled()
  })

  it('上报阅读返回最新计数', async () => {
    vi.mocked(checkinService.reportRead).mockResolvedValue({ readCount: 12 })

    const res = await request(authedApp())
      .post('/api/checkin/reads')
      .send({ docId: 3 })
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: { readCount: 12 } })
    expect(checkinService.reportRead).toHaveBeenCalledWith(7, 3)
  })

  it('上报阅读 docId 非法返回 400', async () => {
    const res = await request(authedApp())
      .post('/api/checkin/reads')
      .send({ docId: 'abc' })
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(checkinService.reportRead).not.toHaveBeenCalled()
  })

  it('上报阅读 docId 缺失返回 400', async () => {
    const res = await request(authedApp())
      .post('/api/checkin/reads')
      .send({})
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(checkinService.reportRead).not.toHaveBeenCalled()
  })

  it('查单篇已读状态', async () => {
    vi.mocked(checkinService.hasRead).mockResolvedValue(true)

    const res = await request(authedApp()).get('/api/checkin/reads/3').set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: { read: true } })
    expect(checkinService.hasRead).toHaveBeenCalledWith(7, 3)
  })

  it('已读查询 docId 非法返回 400', async () => {
    const res = await request(authedApp()).get('/api/checkin/reads/abc').set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(checkinService.hasRead).not.toHaveBeenCalled()
  })
})
