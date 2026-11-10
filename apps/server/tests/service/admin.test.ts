/** 管理员管理 service 单元测试：mock 数据层与缓存，覆盖判重/哈希/存在性/自删保护/缓存失效/会话吊销 */
import bcrypt from 'bcryptjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/admin.js', () => ({
  page: vi.fn(),
  findById: vi.fn(),
  existsByName: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('../../src/store/adminAuthToken.js', () => ({
  listActiveTokensByAdmin: vi.fn(),
  disableByAdminId: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/store/redis.js')>()
  return {
    ...actual,
    cacheGet: vi.fn(),
    cacheSet: vi.fn(),
    cacheDel: vi.fn(),
    cacheDelPattern: vi.fn(),
  }
})

import * as adminStore from '../../src/store/admin.js'
import * as tokenStore from '../../src/store/adminAuthToken.js'
import * as cache from '../../src/store/redis.js'
import {
  createAdmin,
  deleteAdmin,
  getAdmin,
  pageAdmins,
  updateAdmin,
} from '../../src/service/admin.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const admin = { id: 1, name: 'root', createTime }

describe('service/admin', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(tokenStore.listActiveTokensByAdmin).mockResolvedValue([])
    vi.mocked(tokenStore.disableByAdminId).mockResolvedValue(undefined)
  })

  it('分页查询直透数据层并回填缓存', async () => {
    const pageData = { list: [admin], total: 1, page: 2, pageSize: 10 }
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(adminStore.page).mockResolvedValue(pageData)

    expect(await pageAdmins(2, 10)).toEqual(pageData)
    expect(adminStore.page).toHaveBeenCalledWith(2, 10, undefined)
    expect(cache.cacheSet).toHaveBeenCalledWith('admin:page:2:10', pageData)
  })

  it('按用户名查找时透传关键词并使用含关键词的缓存 key', async () => {
    const pageData = { list: [admin], total: 1, page: 1, pageSize: 10 }
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(adminStore.page).mockResolvedValue(pageData)

    expect(await pageAdmins(1, 10, 'ro')).toEqual(pageData)
    expect(adminStore.page).toHaveBeenCalledWith(1, 10, 'ro')
    expect(cache.cacheGet).toHaveBeenCalledWith('admin:page:1:10:name:ro')
    expect(cache.cacheSet).toHaveBeenCalledWith('admin:page:1:10:name:ro', pageData)
  })

  it('分页查询命中缓存时不查库', async () => {
    const pageData = { list: [admin], total: 1, page: 2, pageSize: 10 }
    vi.mocked(cache.cacheGet).mockResolvedValue(pageData)

    expect(await pageAdmins(2, 10)).toEqual(pageData)
    expect(adminStore.page).not.toHaveBeenCalled()
    expect(cache.cacheSet).not.toHaveBeenCalled()
  })

  it('查询管理员命中缓存时不查库', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(admin)

    expect(await getAdmin(1)).toEqual(admin)
    expect(adminStore.findById).not.toHaveBeenCalled()
  })

  it('查询管理员未命中时查库并回填缓存', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    expect(await getAdmin(1)).toEqual(admin)
    expect(cache.cacheSet).toHaveBeenCalledWith('admin:1', admin)
  })

  it('查询不存在的管理员返回 404', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    await expect(getAdmin(9)).rejects.toMatchObject({ code: 404 })
  })

  it('新增重名管理员返回 409', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(true)

    await expect(createAdmin('root', 'p@ss')).rejects.toMatchObject({ code: 409 })
    expect(adminStore.create).not.toHaveBeenCalled()
  })

  it('并发重名被唯一索引拦截时新增返回 409', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(false)
    vi.mocked(adminStore.create).mockRejectedValue(
      Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }),
    )

    await expect(createAdmin('root', 'p@ss')).rejects.toMatchObject({ code: 409 })
  })

  it('新增管理员密码 UTF-8 超过 72 字节返回 400 且不写库', async () => {
    const tooLong = '🜀'.repeat(24) // 24 个四字节字符 = 96 字节

    await expect(createAdmin('root', tooLong)).rejects.toMatchObject({ code: 400 })
    expect(adminStore.existsByName).not.toHaveBeenCalled()
    expect(adminStore.create).not.toHaveBeenCalled()
  })

  it('并发改名被唯一索引拦截时修改返回 409', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)
    vi.mocked(adminStore.existsByName).mockResolvedValue(false)
    vi.mocked(adminStore.update).mockRejectedValue(
      Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }),
    )

    await expect(updateAdmin(1, { name: 'taken' }, 'tok-1')).rejects.toMatchObject({ code: 409 })
  })

  it('新增管理员时密码以哈希形式入库', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(false)
    vi.mocked(adminStore.create).mockResolvedValue(admin)

    await createAdmin('root', 'p@ss')

    const input = vi.mocked(adminStore.create).mock.calls[0][0]
    expect(input.name).toBe('root')
    expect(input.password).not.toBe('p@ss')
    expect(await bcrypt.compare('p@ss', input.password)).toBe(true)
  })

  it('修改不存在的管理员返回 404', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    await expect(updateAdmin(9, { name: 'next' }, 'tok-1')).rejects.toMatchObject({ code: 404 })
    expect(adminStore.update).not.toHaveBeenCalled()
  })

  it('改名与他人冲突时返回 409', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)
    vi.mocked(adminStore.existsByName).mockResolvedValue(true)

    await expect(updateAdmin(1, { name: 'taken' }, 'tok-1')).rejects.toMatchObject({ code: 409 })
    expect(adminStore.update).not.toHaveBeenCalled()
  })

  it('提交与原名相同的名称不触发判重', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await updateAdmin(1, { name: 'root' }, 'tok-1')

    expect(adminStore.existsByName).not.toHaveBeenCalled()
    expect(adminStore.update).toHaveBeenCalledWith(1, {})
  })

  it('修改密码时以哈希形式入库', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await updateAdmin(1, { password: 'new-p@ss' }, 'tok-1')

    const patch = vi.mocked(adminStore.update).mock.calls[0][1]
    expect(patch.name).toBeUndefined()
    expect(await bcrypt.compare('new-p@ss', patch.password ?? '')).toBe(true)
  })

  it('修改管理员密码 UTF-8 超过 72 字节返回 400 且不写库', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await expect(updateAdmin(1, { password: '🜀'.repeat(24) }, 'tok-1')).rejects.toMatchObject({
      code: 400,
    })
    expect(adminStore.update).not.toHaveBeenCalled()
  })

  it('删除不存在的管理员返回 404', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    await expect(deleteAdmin(9, 1)).rejects.toMatchObject({ code: 404 })
    expect(adminStore.remove).not.toHaveBeenCalled()
  })

  it('不允许删除当前登录的管理员', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await expect(deleteAdmin(1, 1)).rejects.toMatchObject({ code: 400 })
    expect(adminStore.remove).not.toHaveBeenCalled()
  })

  it('删除其他管理员时调用数据层并失效缓存', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue({ id: 2, name: 'other', createTime })
    vi.mocked(adminStore.remove).mockResolvedValue(undefined)

    await deleteAdmin(2, 1)

    expect(adminStore.remove).toHaveBeenCalledWith(2)
    expect(cache.cacheDel).toHaveBeenCalledWith(['admin:2'])
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('admin:page:*')
  })

  it('新增管理员成功后才失效分页缓存', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(false)
    vi.mocked(adminStore.create).mockResolvedValue(admin)

    await createAdmin('root', 'p@ss')

    expect(cache.cacheDelPattern).toHaveBeenCalledWith('admin:page:*')
  })

  it('新增管理员失败时不失效缓存', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(true)

    await expect(createAdmin('root', 'p@ss')).rejects.toMatchObject({ code: 409 })
    expect(cache.cacheDelPattern).not.toHaveBeenCalled()
  })

  it('修改管理员后失效详情与分页缓存', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)
    vi.mocked(adminStore.update).mockResolvedValue(undefined)

    await updateAdmin(1, { name: 'next' }, 'tok-1')

    expect(cache.cacheDel).toHaveBeenCalledWith(['admin:1'])
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('admin:page:*')
  })

  it('修改密码时吊销该管理员其它会话但保留当前令牌', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)
    vi.mocked(tokenStore.listActiveTokensByAdmin).mockResolvedValue(['tok-1', 'tok-2'])

    await updateAdmin(1, { password: 'new-p@ss' }, 'tok-1')

    expect(tokenStore.disableByAdminId).toHaveBeenCalledWith(1, 'tok-1')
    expect(cache.cacheDel).toHaveBeenCalledWith(['auth:admin-token:tok-2'], { retries: 1 })
  })

  it('仅改用户名时不吊销会话', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await updateAdmin(1, { name: 'next' }, 'tok-1')

    expect(tokenStore.disableByAdminId).not.toHaveBeenCalled()
  })

  it('删除管理员时吊销其全部令牌并清除缓存', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue({ id: 2, name: 'other', createTime })
    vi.mocked(adminStore.remove).mockResolvedValue(undefined)
    vi.mocked(tokenStore.listActiveTokensByAdmin).mockResolvedValue(['tok-a'])

    await deleteAdmin(2, 1)

    expect(tokenStore.disableByAdminId).toHaveBeenCalledWith(2, undefined)
    expect(cache.cacheDel).toHaveBeenCalledWith(['auth:admin-token:tok-a'], { retries: 1 })
  })
})
