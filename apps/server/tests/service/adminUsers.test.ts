/** 用户管理 service 单元测试：mock 数据层与缓存，覆盖判重/哈希/存在性/会话吊销/缓存失效 */
import bcrypt from 'bcryptjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/user.js', () => ({
  page: vi.fn(),
  findById: vi.fn(),
  existsByName: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('../../src/service/userTokens.js', () => ({
  revokeUserTokens: vi.fn(),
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

import * as userStore from '../../src/store/user.js'
import * as userTokenService from '../../src/service/userTokens.js'
import * as cache from '../../src/store/redis.js'
import {
  createUser,
  deleteUser,
  getUser,
  pageUsers,
  updateUser,
} from '../../src/service/adminUsers.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const user = { id: 1, name: 'tester', createTime }

describe('service/adminUsers', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(userTokenService.revokeUserTokens).mockResolvedValue(undefined)
  })

  it('分页查询直透数据层并回填缓存', async () => {
    const pageData = { list: [user], total: 1, page: 2, pageSize: 10 }
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(userStore.page).mockResolvedValue(pageData)

    expect(await pageUsers(2, 10)).toEqual(pageData)
    expect(userStore.page).toHaveBeenCalledWith(2, 10, undefined)
    expect(cache.cacheSet).toHaveBeenCalledWith('user:page:2:10', pageData)
  })

  it('按用户名查找时透传关键词并使用含关键词的缓存 key', async () => {
    const pageData = { list: [user], total: 1, page: 1, pageSize: 10 }
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(userStore.page).mockResolvedValue(pageData)

    expect(await pageUsers(1, 10, 'test')).toEqual(pageData)
    expect(userStore.page).toHaveBeenCalledWith(1, 10, 'test')
    expect(cache.cacheGet).toHaveBeenCalledWith('user:page:1:10:name:test')
    expect(cache.cacheSet).toHaveBeenCalledWith('user:page:1:10:name:test', pageData)
  })

  it('分页查询命中缓存时不查库', async () => {
    const pageData = { list: [user], total: 1, page: 2, pageSize: 10 }
    vi.mocked(cache.cacheGet).mockResolvedValue(pageData)

    expect(await pageUsers(2, 10)).toEqual(pageData)
    expect(userStore.page).not.toHaveBeenCalled()
    expect(cache.cacheSet).not.toHaveBeenCalled()
  })

  it('查询用户直查数据层且不写缓存', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(user)

    expect(await getUser(1)).toEqual(user)
    expect(cache.cacheSet).not.toHaveBeenCalled()
  })

  it('查询不存在的用户返回 404', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(null)

    await expect(getUser(9)).rejects.toMatchObject({ code: 404 })
  })

  it('新增重名用户返回 409 且不写库', async () => {
    vi.mocked(userStore.existsByName).mockResolvedValue(true)

    await expect(createUser('tester', 'p@ss')).rejects.toMatchObject({ code: 409 })
    expect(userStore.create).not.toHaveBeenCalled()
  })

  it('并发重名被唯一索引拦截时新增返回 409', async () => {
    vi.mocked(userStore.existsByName).mockResolvedValue(false)
    vi.mocked(userStore.create).mockRejectedValue(
      Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }),
    )

    await expect(createUser('tester', 'p@ss')).rejects.toMatchObject({ code: 409 })
  })

  it('新增用户密码 UTF-8 超过 72 字节返回 400 且不判重不写库', async () => {
    await expect(createUser('tester', '🜀'.repeat(24))).rejects.toMatchObject({ code: 400 })
    expect(userStore.existsByName).not.toHaveBeenCalled()
    expect(userStore.create).not.toHaveBeenCalled()
  })

  it('新增用户时密码以哈希形式入库并失效分页缓存', async () => {
    vi.mocked(userStore.existsByName).mockResolvedValue(false)
    vi.mocked(userStore.create).mockResolvedValue(user)

    await createUser('tester', 'p@ss')

    const input = vi.mocked(userStore.create).mock.calls[0][0]
    expect(input.name).toBe('tester')
    expect(input.password).not.toBe('p@ss')
    expect(await bcrypt.compare('p@ss', input.password)).toBe(true)
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('user:page:*')
  })

  it('修改不存在的用户返回 404', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(null)

    await expect(updateUser(9, { name: 'next' })).rejects.toMatchObject({ code: 404 })
    expect(userStore.update).not.toHaveBeenCalled()
  })

  it('改名与他人冲突时返回 409', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(user)
    vi.mocked(userStore.existsByName).mockResolvedValue(true)

    await expect(updateUser(1, { name: 'taken' })).rejects.toMatchObject({ code: 409 })
    expect(userStore.update).not.toHaveBeenCalled()
  })

  it('提交与原名相同的名称不触发判重', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(user)

    await updateUser(1, { name: 'tester' })

    expect(userStore.existsByName).not.toHaveBeenCalled()
    expect(userStore.update).toHaveBeenCalledWith(1, {})
  })

  it('并发改名被唯一索引拦截时修改返回 409', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(user)
    vi.mocked(userStore.existsByName).mockResolvedValue(false)
    vi.mocked(userStore.update).mockRejectedValue(
      Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }),
    )

    await expect(updateUser(1, { name: 'taken' })).rejects.toMatchObject({ code: 409 })
  })

  it('修改密码时以哈希形式入库并吊销该用户全部会话', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(user)
    vi.mocked(userStore.update).mockResolvedValue(undefined)

    await updateUser(1, { password: 'new-p@ss' })

    const patch = vi.mocked(userStore.update).mock.calls[0][1]
    expect(await bcrypt.compare('new-p@ss', patch.password ?? '')).toBe(true)
    expect(userTokenService.revokeUserTokens).toHaveBeenCalledWith(1)
  })

  it('仅改用户名时不吊销会话', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(user)
    vi.mocked(userStore.update).mockResolvedValue(undefined)

    await updateUser(1, { name: 'next' })

    expect(userTokenService.revokeUserTokens).not.toHaveBeenCalled()
  })

  it('修改用户后失效用户缓存与分页缓存', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(user)
    vi.mocked(userStore.update).mockResolvedValue(undefined)

    await updateUser(1, { name: 'next' })

    expect(cache.cacheDel).toHaveBeenCalledWith(['user:1'])
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('user:page:*')
  })

  it('删除不存在的用户返回 404 且不写库', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(null)

    await expect(deleteUser(9)).rejects.toMatchObject({ code: 404 })
    expect(userStore.remove).not.toHaveBeenCalled()
  })

  it('删除用户时失效缓存并吊销其全部令牌', async () => {
    vi.mocked(userStore.findById).mockResolvedValue({ id: 2, name: 'other', createTime })
    vi.mocked(userStore.remove).mockResolvedValue(undefined)

    await deleteUser(2)

    expect(userStore.remove).toHaveBeenCalledWith(2)
    expect(cache.cacheDel).toHaveBeenCalledWith(['user:2'])
    expect(cache.cacheDelPattern).toHaveBeenCalledWith('user:page:*')
    expect(userTokenService.revokeUserTokens).toHaveBeenCalledWith(2)
  })
})
