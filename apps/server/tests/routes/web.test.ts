/** 前台路由接口测试：mock service 层，用 supertest 验证鉴权、参数校验与响应信封 */
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/service/userAuth.js', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  status: vi.fn(),
  authenticate: vi.fn(),
}))
vi.mock('../../src/service/webDoc.js', () => ({
  listCategories: vi.fn(),
  pageDocs: vi.fn(),
  getDoc: vi.fn(),
  getDocBody: vi.fn(),
  searchDocs: vi.fn(),
}))

import { createApp } from '../../src/app.js'
import * as userAuthService from '../../src/service/userAuth.js'
import * as webDocService from '../../src/service/webDoc.js'
import { BusinessError } from '../../src/service/errors.js'

const currentUser = { id: 1, name: 'tester' }

/** 让鉴权中间件通过，返回 app 实例 */
function authedApp(): ReturnType<typeof createApp> {
  vi.mocked(userAuthService.authenticate).mockResolvedValue(currentUser)
  return createApp()
}

describe('routes/web', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('未携带令牌访问下线接口返回 401', async () => {
    const res = await request(createApp()).post('/api/auth/logout')

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ code: 401, message: expect.any(String), data: null })
    expect(userAuthService.logout).not.toHaveBeenCalled()
  })

  it('注册成功透传 service 结果', async () => {
    vi.mocked(userAuthService.register).mockResolvedValue(currentUser)

    const res = await request(createApp())
      .post('/api/auth/register')
      .send({ name: 'tester', password: 'p@ss' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: currentUser })
    expect(userAuthService.register).toHaveBeenCalledWith('tester', 'p@ss')
  })

  it('注册缺少密码返回 400 且不调用 service', async () => {
    const res = await request(createApp()).post('/api/auth/register').send({ name: 'tester' })

    expect(res.status).toBe(400)
    expect(userAuthService.register).not.toHaveBeenCalled()
  })

  it('注册重名映射为 409', async () => {
    vi.mocked(userAuthService.register).mockRejectedValue(new BusinessError(409, '用户名已存在'))

    const res = await request(createApp())
      .post('/api/auth/register')
      .send({ name: 'tester', password: 'p@ss' })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ code: 409, message: '用户名已存在', data: null })
  })

  it('注册用户名超过 50 字符返回 400 且不调用 service', async () => {
    const res = await request(createApp())
      .post('/api/auth/register')
      .send({ name: 'a'.repeat(51), password: 'p@ss' })

    expect(res.status).toBe(400)
    expect(res.body.code).toBe(400)
    expect(userAuthService.register).not.toHaveBeenCalled()
  })

  it('注册密码超过 24 字符返回 400 且不调用 service', async () => {
    const res = await request(createApp())
      .post('/api/auth/register')
      .send({ name: 'tester', password: 'a'.repeat(25) })

    expect(res.status).toBe(400)
    expect(res.body.code).toBe(400)
    expect(userAuthService.register).not.toHaveBeenCalled()
  })

  it('用户名 50 字符、密码 24 字符的边界值正常透传 service', async () => {
    vi.mocked(userAuthService.register).mockResolvedValue(currentUser)
    const name = 'a'.repeat(50)
    const password = 'a'.repeat(24)

    const res = await request(createApp()).post('/api/auth/register').send({ name, password })

    expect(res.status).toBe(200)
    expect(userAuthService.register).toHaveBeenCalledWith(name, password)
  })

  it('登录密码超过 24 字符返回 400 且不调用 service', async () => {
    const res = await request(createApp())
      .post('/api/auth/login')
      .send({ name: 'tester', password: 'a'.repeat(25) })

    expect(res.status).toBe(400)
    expect(res.body.code).toBe(400)
    expect(userAuthService.login).not.toHaveBeenCalled()
  })

  it('登录成功透传令牌与用户信息', async () => {
    const loginData = { token: 'tok', user: currentUser }
    vi.mocked(userAuthService.login).mockResolvedValue(loginData)

    const res = await request(createApp())
      .post('/api/auth/login')
      .send({ name: 'tester', password: 'p@ss' })

    expect(res.status).toBe(200)
    expect(res.body.data.token).toBe('tok')
    expect(userAuthService.login).toHaveBeenCalledWith(
      'tester',
      'p@ss',
      expect.objectContaining({ ip: expect.any(String) }),
    )
  })

  it('未携带令牌查询登录状态返回未登录', async () => {
    vi.mocked(userAuthService.status).mockResolvedValue({ logged_in: false, user: null })

    const res = await request(createApp()).get('/api/auth/status')

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ logged_in: false, user: null })
    expect(userAuthService.status).toHaveBeenCalledWith(undefined)
  })

  it('下线接口把当前令牌交给 service', async () => {
    vi.mocked(userAuthService.logout).mockResolvedValue(undefined)

    const res = await request(authedApp())
      .post('/api/auth/logout')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(200)
    expect(userAuthService.logout).toHaveBeenCalledWith('good-token')
  })

  it('分类列表透传 service 结果', async () => {
    const list = [{ id: 1, categoryName: '历史' }]
    vi.mocked(webDocService.listCategories).mockResolvedValue(list)

    const res = await request(createApp()).get('/api/doc-categories')

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual(list)
  })

  it('文档分页缺省参数为 page=1、pageSize=20 且 categoryId 未传', async () => {
    const pageData = { list: [], total: 0, page: 1, pageSize: 20 }
    vi.mocked(webDocService.pageDocs).mockResolvedValue(pageData)

    const res = await request(createApp()).get('/api/docs')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: pageData })
    expect(webDocService.pageDocs).toHaveBeenCalledWith(1, 20, undefined)
  })

  it('文档分页透传 categoryId', async () => {
    const pageData = { list: [], total: 0, page: 1, pageSize: 20 }
    vi.mocked(webDocService.pageDocs).mockResolvedValue(pageData)

    await request(createApp()).get('/api/docs?categoryId=2')

    expect(webDocService.pageDocs).toHaveBeenCalledWith(1, 20, 2)
  })

  it('categoryId 非法返回 400 且不调用 service', async () => {
    const res = await request(createApp()).get('/api/docs?categoryId=abc')

    expect(res.status).toBe(400)
    expect(webDocService.pageDocs).not.toHaveBeenCalled()
  })

  it('文档详情不存在映射为 404', async () => {
    vi.mocked(webDocService.getDoc).mockRejectedValue(new BusinessError(404, '文档不存在'))

    const res = await request(createApp()).get('/api/docs/9')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ code: 404, message: '文档不存在', data: null })
  })

  it('文档正文透传 service 结果', async () => {
    vi.mocked(webDocService.getDocBody).mockResolvedValue({ docId: 1, docBody: '正文' })

    const res = await request(createApp()).get('/api/docs/1/body')

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ docId: 1, docBody: '正文' })
    expect(webDocService.getDocBody).toHaveBeenCalledWith(1)
  })

  it('文档搜索透传关键词与命中列表', async () => {
    const hits = [{ id: 1, docTitle: '广式莲蓉月饼', docCategoryId: 2, excerpt: '…莲蓉…' }]
    vi.mocked(webDocService.searchDocs).mockResolvedValue(hits)

    const res = await request(createApp()).get('/api/docs/search?keyword=莲蓉')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: hits })
    expect(webDocService.searchDocs).toHaveBeenCalledWith('莲蓉')
  })

  it('文档搜索缺少关键词时以空串交给 service 校验并映射 400', async () => {
    vi.mocked(webDocService.searchDocs).mockRejectedValue(new BusinessError(400, '关键词不能为空'))

    const res = await request(createApp()).get('/api/docs/search')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ code: 400, message: '关键词不能为空', data: null })
    expect(webDocService.searchDocs).toHaveBeenCalledWith('')
  })

  it('路径 id 非法返回 400 且不调用 service', async () => {
    const res = await request(createApp()).get('/api/docs/abc')

    expect(res.status).toBe(400)
    expect(webDocService.getDoc).not.toHaveBeenCalled()
  })
})
