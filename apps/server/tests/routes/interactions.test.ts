/** 管理端交互统计路由测试：mock service 层，验证鉴权、分页参数、userId 校验与统一信封 */
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/service/adminAuth.js', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  status: vi.fn(),
  authenticate: vi.fn(),
}))
vi.mock('../../src/service/interactionStats.js', () => ({
  getReadStats: vi.fn(),
  getChatStats: vi.fn(),
  getCheckinStats: vi.fn(),
}))

import { createApp } from '../../src/app.js'
import * as adminAuthService from '../../src/service/adminAuth.js'
import * as interactionStatsService from '../../src/service/interactionStats.js'

const AUTH = 'Bearer test-token'
const currentAdmin = { id: 1, name: 'root', createTime: new Date() }

const readStatsAggregate = {
  mode: 'aggregate' as const,
  summary: { totalReads: 30, readUserCount: 4, readDocCount: 12 },
  total: 12,
  page: 1,
  pageSize: 20,
  list: [
    { docId: 1, title: '广式月饼源流', readCount: 5, lastReadTime: '2026-01-01T00:00:00.000Z' },
  ],
}

/** 让鉴权中间件通过 */
function authedApp(): ReturnType<typeof createApp> {
  vi.mocked(adminAuthService.authenticate).mockResolvedValue(currentAdmin)
  return createApp()
}

describe('routes/admin/interactions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('未登录访问返回 401', async () => {
    const res = await request(createApp()).get('/api/admin/interactions/reads')

    expect(res.status).toBe(401)
  })

  it('文章读完统计默认全局排行', async () => {
    vi.mocked(interactionStatsService.getReadStats).mockResolvedValue(readStatsAggregate)

    const res = await request(authedApp())
      .get('/api/admin/interactions/reads')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.code).toBe(0)
    expect(res.body.data.mode).toBe('aggregate')
    expect(interactionStatsService.getReadStats).toHaveBeenCalledWith(1, 20, undefined)
  })

  it('文章读完统计按用户查明细', async () => {
    vi.mocked(interactionStatsService.getReadStats).mockResolvedValue({
      ...readStatsAggregate,
      mode: 'records',
      list: [{ docId: 1, title: '广式月饼源流', readTime: '2026-01-01T00:00:00.000Z' }],
    })

    const res = await request(authedApp())
      .get('/api/admin/interactions/reads?userId=7&page=2&pageSize=10')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.data.mode).toBe('records')
    expect(interactionStatsService.getReadStats).toHaveBeenCalledWith(2, 10, 7)
  })

  it('用户 id 非法返回 400', async () => {
    const res = await request(authedApp())
      .get('/api/admin/interactions/reads?userId=abc')
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
    expect(interactionStatsService.getReadStats).not.toHaveBeenCalled()
  })

  it('pageSize 超上限返回 400', async () => {
    const res = await request(authedApp())
      .get('/api/admin/interactions/reads?pageSize=200')
      .set('Authorization', AUTH)

    expect(res.status).toBe(400)
  })

  it('有效对话统计按用户查明细', async () => {
    vi.mocked(interactionStatsService.getChatStats).mockResolvedValue({
      mode: 'records',
      summary: { totalChats: 9, chatUserCount: 2 },
      total: 1,
      page: 1,
      pageSize: 20,
      list: [{ messageId: 11, chatTime: '2026-01-01T00:00:00.000Z' }],
    })

    const res = await request(authedApp())
      .get('/api/admin/interactions/chats?userId=7')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.data.mode).toBe('records')
    expect(interactionStatsService.getChatStats).toHaveBeenCalledWith(1, 20, 7)
  })

  it('打卡记录分页并附总人数', async () => {
    vi.mocked(interactionStatsService.getCheckinStats).mockResolvedValue({
      summary: { totalCheckins: 6 },
      total: 6,
      page: 1,
      pageSize: 20,
      list: [{ userId: 7, userName: '小明', checkinTime: '2026-01-01T00:00:00.000Z' }],
    })

    const res = await request(authedApp())
      .get('/api/admin/interactions/checkins')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(res.body.data.summary.totalCheckins).toBe(6)
    expect(res.body.data.list[0].userId).toBe(7)
  })

  it('打卡记录按用户筛选', async () => {
    vi.mocked(interactionStatsService.getCheckinStats).mockResolvedValue({
      summary: { totalCheckins: 6 },
      total: 1,
      page: 1,
      pageSize: 20,
      list: [{ userId: 7, userName: '小明', checkinTime: '2026-01-01T00:00:00.000Z' }],
    })

    const res = await request(authedApp())
      .get('/api/admin/interactions/checkins?userId=7')
      .set('Authorization', AUTH)

    expect(res.status).toBe(200)
    expect(interactionStatsService.getCheckinStats).toHaveBeenCalledWith(1, 20, 7)
  })
})
