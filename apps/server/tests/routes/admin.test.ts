/** 管理端路由接口测试：mock service 层，用 supertest 验证鉴权、参数校验与响应信封 */
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/service/adminAuth.js', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  status: vi.fn(),
  authenticate: vi.fn(),
}))
vi.mock('../../src/service/admin.js', () => ({
  pageAdmins: vi.fn(),
  getAdmin: vi.fn(),
  createAdmin: vi.fn(),
  updateAdmin: vi.fn(),
  deleteAdmin: vi.fn(),
}))
vi.mock('../../src/service/doc.js', () => ({
  pageDocs: vi.fn(),
  getDocDetail: vi.fn(),
  createDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
}))
vi.mock('../../src/service/adminTokens.js', () => ({
  pageActiveTokens: vi.fn(),
  revokeToken: vi.fn(),
  revokeAllByAdmin: vi.fn(),
}))

import { createApp } from '../../src/app.js'
import * as adminAuthService from '../../src/service/adminAuth.js'
import * as adminService from '../../src/service/admin.js'
import * as adminTokenService from '../../src/service/adminTokens.js'
import * as docService from '../../src/service/doc.js'
import { BusinessError } from '../../src/service/errors.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const currentAdmin = { id: 1, name: 'root', createTime }

/** 让鉴权中间件通过，返回唯一的 app 实例 */
function authedApp(): ReturnType<typeof createApp> {
  vi.mocked(adminAuthService.authenticate).mockResolvedValue(currentAdmin)
  return createApp()
}

describe('routes/admin', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('未携带令牌访问受保护接口返回 401', async () => {
    const res = await request(createApp()).get('/api/admin/docs')

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ code: 401, message: expect.any(String), data: null })
  })

  it('令牌无效访问受保护接口返回 401', async () => {
    vi.mocked(adminAuthService.authenticate).mockResolvedValue(null)

    const res = await request(createApp())
      .get('/api/admin/docs')
      .set('Authorization', 'Bearer bad-token')

    expect(res.status).toBe(401)
    expect(res.body.code).toBe(401)
  })

  it('文档分页缺省参数为 page=1、pageSize=20', async () => {
    const pageData = { list: [], total: 0, page: 1, pageSize: 20 }
    vi.mocked(docService.pageDocs).mockResolvedValue(pageData)

    const res = await request(authedApp())
      .get('/api/admin/docs')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: pageData })
    expect(docService.pageDocs).toHaveBeenCalledWith(1, 20)
  })

  it('分页参数非法返回 400', async () => {
    const res = await request(authedApp())
      .get('/api/admin/docs?page=0')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(400)
    expect(res.body.code).toBe(400)
    expect(docService.pageDocs).not.toHaveBeenCalled()
  })

  it('pageSize 超过上限 100 返回 400', async () => {
    const res = await request(authedApp())
      .get('/api/admin/docs?pageSize=101')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(400)
    expect(res.body.code).toBe(400)
    expect(docService.pageDocs).not.toHaveBeenCalled()
  })

  it('登录成功透传 service 结果', async () => {
    const loginData = { token: 'tok', admin: currentAdmin }
    vi.mocked(adminAuthService.login).mockResolvedValue(loginData)

    const res = await request(createApp())
      .post('/api/admin/auth/login')
      .send({ name: 'root', password: 'p@ss' })

    expect(res.status).toBe(200)
    expect(res.body.code).toBe(0)
    expect(res.body.data.token).toBe('tok')
    expect(res.body.data.admin.name).toBe('root')
    expect(adminAuthService.login).toHaveBeenCalledWith(
      'root',
      'p@ss',
      expect.objectContaining({ ip: expect.any(String) }),
    )
  })

  it('登录缺少密码返回 400 且不调用 service', async () => {
    const res = await request(createApp()).post('/api/admin/auth/login').send({ name: 'root' })

    expect(res.status).toBe(400)
    expect(res.body.code).toBe(400)
    expect(adminAuthService.login).not.toHaveBeenCalled()
  })

  it('未携带令牌查询登录状态返回未登录', async () => {
    vi.mocked(adminAuthService.status).mockResolvedValue({ logged_in: false, admin: null })

    const res = await request(createApp()).get('/api/admin/auth/status')

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ logged_in: false, admin: null })
    expect(adminAuthService.status).toHaveBeenCalledWith(undefined)
  })

  it('下线接口把当前令牌交给 service', async () => {
    vi.mocked(adminAuthService.logout).mockResolvedValue(undefined)

    const res = await request(authedApp())
      .post('/api/admin/auth/logout')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(200)
    expect(adminAuthService.logout).toHaveBeenCalledWith('good-token')
  })

  it('新增管理员缺少用户名返回 400', async () => {
    const res = await request(authedApp())
      .post('/api/admin/admins')
      .set('Authorization', 'Bearer good-token')
      .send({ password: 'p@ss' })

    expect(res.status).toBe(400)
    expect(adminService.createAdmin).not.toHaveBeenCalled()
  })

  it('新增管理员用户名超过 50 字符返回 400 且不调用 service', async () => {
    const res = await request(authedApp())
      .post('/api/admin/admins')
      .set('Authorization', 'Bearer good-token')
      .send({ name: 'a'.repeat(51), password: 'p@ss' })

    expect(res.status).toBe(400)
    expect(adminService.createAdmin).not.toHaveBeenCalled()
  })

  it('新增管理员密码超过 24 字符返回 400 且不调用 service', async () => {
    const res = await request(authedApp())
      .post('/api/admin/admins')
      .set('Authorization', 'Bearer good-token')
      .send({ name: 'root', password: 'a'.repeat(25) })

    expect(res.status).toBe(400)
    expect(adminService.createAdmin).not.toHaveBeenCalled()
  })

  it('修改管理员密码超过 24 字符返回 400 且不调用 service', async () => {
    const res = await request(authedApp())
      .put('/api/admin/admins/1')
      .set('Authorization', 'Bearer good-token')
      .send({ password: 'a'.repeat(25) })

    expect(res.status).toBe(400)
    expect(adminService.updateAdmin).not.toHaveBeenCalled()
  })

  it('新增重名管理员的业务错误映射为 409', async () => {
    vi.mocked(adminService.createAdmin).mockRejectedValue(new BusinessError(409, '用户名已存在'))

    const res = await request(authedApp())
      .post('/api/admin/admins')
      .set('Authorization', 'Bearer good-token')
      .send({ name: 'root', password: 'p@ss' })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ code: 409, message: '用户名已存在', data: null })
  })

  it('修改管理员时把当前令牌交给 service', async () => {
    vi.mocked(adminService.updateAdmin).mockResolvedValue(currentAdmin)

    const res = await request(authedApp())
      .put('/api/admin/admins/1')
      .set('Authorization', 'Bearer good-token')
      .send({ name: 'next' })

    expect(res.status).toBe(200)
    expect(adminService.updateAdmin).toHaveBeenCalledWith(1, { name: 'next' }, 'good-token')
  })

  it('令牌分页缺省参数为 page=1、pageSize=20 且不传管理员筛选', async () => {
    const pageData = { list: [], total: 0, page: 1, pageSize: 20 }
    vi.mocked(adminTokenService.pageActiveTokens).mockResolvedValue(pageData)

    const res = await request(authedApp())
      .get('/api/admin/tokens')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ code: 0, message: 'ok', data: pageData })
    expect(adminTokenService.pageActiveTokens).toHaveBeenCalledWith(1, 20, undefined)
  })

  it('令牌分页按管理员筛选并透传 id', async () => {
    const pageData = { list: [], total: 0, page: 1, pageSize: 20 }
    vi.mocked(adminTokenService.pageActiveTokens).mockResolvedValue(pageData)

    const res = await request(authedApp())
      .get('/api/admin/tokens?adminId=2')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(200)
    expect(adminTokenService.pageActiveTokens).toHaveBeenCalledWith(1, 20, 2)
  })

  it('令牌分页 adminId 非法返回 400', async () => {
    const res = await request(authedApp())
      .get('/api/admin/tokens?adminId=0')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(400)
    expect(res.body.code).toBe(400)
    expect(adminTokenService.pageActiveTokens).not.toHaveBeenCalled()
  })

  it('吊销单个会话时把当前令牌交给 service', async () => {
    const res = await request(authedApp())
      .delete('/api/admin/tokens/3')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(200)
    expect(adminTokenService.revokeToken).toHaveBeenCalledWith(3, 'good-token')
  })

  it('吊销某管理员全部会话时把当前管理员 id 交给 service', async () => {
    const res = await request(authedApp())
      .delete('/api/admin/admins/2/tokens')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(200)
    expect(adminTokenService.revokeAllByAdmin).toHaveBeenCalledWith(2, 1)
  })

  it('新增文档缺少正文返回 400 且不调用 service', async () => {
    const res = await request(authedApp())
      .post('/api/admin/docs')
      .set('Authorization', 'Bearer good-token')
      .send({
        doc_title: '标题',
        doc_category_id: 1,
        doc_reference: '来源',
        doc_reference_link: '链接',
      })

    expect(res.status).toBe(400)
    expect(docService.createDoc).not.toHaveBeenCalled()
  })

  it('新增文档时把当前管理员 id 交给 service', async () => {
    const detail = {
      id: 2,
      docTitle: '标题',
      docCategoryId: 1,
      docReference: '来源',
      docReferenceLink: '链接',
      docBody: '正文',
      createTime,
      creatorId: 1,
      updateTime: createTime,
      updaterId: 1,
    }
    vi.mocked(docService.createDoc).mockResolvedValue(detail)

    const res = await request(authedApp())
      .post('/api/admin/docs')
      .set('Authorization', 'Bearer good-token')
      .send({
        doc_title: '标题',
        doc_category_id: 1,
        doc_reference: '来源',
        doc_reference_link: '链接',
        doc_body: '正文',
      })

    expect(res.status).toBe(200)
    expect(res.body.data.id).toBe(2)
    expect(res.body.data.docBody).toBe('正文')
    expect(res.body.data.createTime).toBe(createTime.toISOString())
    expect(docService.createDoc).toHaveBeenCalledWith(
      {
        docTitle: '标题',
        docCategoryId: 1,
        docReference: '来源',
        docReferenceLink: '链接',
        docBody: '正文',
      },
      1,
    )
  })

  it('路径 id 非法返回 400', async () => {
    const res = await request(authedApp())
      .get('/api/admin/docs/abc')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(400)
    expect(docService.getDocDetail).not.toHaveBeenCalled()
  })

  it('修改文档传空标题返回 400 且不调用 service', async () => {
    const res = await request(authedApp())
      .put('/api/admin/docs/1')
      .set('Authorization', 'Bearer good-token')
      .send({ doc_title: '' })

    expect(res.status).toBe(400)
    expect(docService.updateDoc).not.toHaveBeenCalled()
  })

  it('service 抛未知错误时返回 500 与固定文案', async () => {
    vi.mocked(docService.getDocDetail).mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await request(authedApp())
      .get('/api/admin/docs/1')
      .set('Authorization', 'Bearer good-token')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ code: 500, message: '服务器内部错误', data: null })

    errorSpy.mockRestore()
  })
})
