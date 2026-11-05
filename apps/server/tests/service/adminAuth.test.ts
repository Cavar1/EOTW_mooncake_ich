/** 管理员认证 service 单元测试：mock 数据层与缓存，覆盖登录签发/过期续期/下线/状态各分支 */
import bcrypt from 'bcryptjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/admin.js', () => ({
  findAuthByName: vi.fn(),
  findById: vi.fn(),
}))
vi.mock('../../src/store/adminAuthToken.js', () => ({
  create: vi.fn(),
  findActiveByToken: vi.fn(),
  renewIfNeeded: vi.fn(),
  cleanExpired: vi.fn(),
  disable: vi.fn(),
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

import { env } from '../../src/config/env.js'
import * as adminStore from '../../src/store/admin.js'
import * as tokenStore from '../../src/store/adminAuthToken.js'
import * as cache from '../../src/store/redis.js'
import { authenticate, login, logout, status } from '../../src/service/adminAuth.js'
import { BusinessError } from '../../src/service/errors.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const ttl = env.auth.adminTokenTtl

describe('service/adminAuth', () => {
  let passwordHash = ''

  beforeEach(async () => {
    vi.resetAllMocks()
    passwordHash = await bcrypt.hash('correct-password', 4)
  })

  it('登录成功时签发带过期时间的令牌并返回管理员信息', async () => {
    vi.mocked(adminStore.findAuthByName).mockResolvedValue({
      id: 1,
      name: 'root',
      password: passwordHash,
      createTime,
    })
    vi.mocked(tokenStore.create).mockResolvedValue(undefined)

    const result = await login('root', 'correct-password')

    expect(result.admin).toEqual({ id: 1, name: 'root', createTime })
    expect(result.token).toMatch(/^[0-9a-f]{64}$/)
    expect(tokenStore.create).toHaveBeenCalledWith(result.token, 1, ttl, null, null)
    expect(tokenStore.cleanExpired).toHaveBeenCalledTimes(1)
  })

  it('登录时记录来源 IP 与 UA 并按字段宽度截断', async () => {
    vi.mocked(adminStore.findAuthByName).mockResolvedValue({
      id: 1,
      name: 'root',
      password: passwordHash,
      createTime,
    })

    await login('root', 'correct-password', { ip: '203.0.113.7', ua: 'x'.repeat(300) })

    expect(tokenStore.create).toHaveBeenCalledWith(
      expect.any(String),
      1,
      ttl,
      '203.0.113.7',
      'x'.repeat(255),
    )
  })

  it('登录时密码 UTF-8 超过 72 字节返回 400 且不查库', async () => {
    await expect(login('root', '🜀'.repeat(24))).rejects.toMatchObject({ code: 400 })
    expect(adminStore.findAuthByName).not.toHaveBeenCalled()
    expect(tokenStore.create).not.toHaveBeenCalled()
  })

  it('用户名不存在时返回 400，且执行一次同成本比对避免时序差异', async () => {
    vi.mocked(adminStore.findAuthByName).mockResolvedValue(null)
    const compareSpy = vi.spyOn(bcrypt, 'compare')

    const promise = login('nobody', 'any')
    await expect(promise).rejects.toBeInstanceOf(BusinessError)
    await expect(promise).rejects.toMatchObject({ code: 400 })
    expect(compareSpy).toHaveBeenCalledTimes(1)
    expect(tokenStore.create).not.toHaveBeenCalled()

    compareSpy.mockRestore()
  })

  it('密码错误时返回 400', async () => {
    vi.mocked(adminStore.findAuthByName).mockResolvedValue({
      id: 1,
      name: 'root',
      password: passwordHash,
      createTime,
    })

    await expect(login('root', 'wrong-password')).rejects.toMatchObject({ code: 400 })
    expect(tokenStore.create).not.toHaveBeenCalled()
  })

  it('下线时使当前令牌失效并清除令牌缓存', async () => {
    await logout('token-abc')
    expect(tokenStore.disable).toHaveBeenCalledWith('token-abc')
    expect(cache.cacheDel).toHaveBeenCalledWith(['auth:admin-token:token-abc'], { retries: 1 })
  })

  it('未携带令牌时状态为未登录', async () => {
    const result = await status(undefined)

    expect(result).toEqual({ logged_in: false, admin: null })
    expect(tokenStore.findActiveByToken).not.toHaveBeenCalled()
  })

  it('令牌无效或已过期时状态为未登录', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue(null)

    const result = await status('bad-token')

    expect(result).toEqual({ logged_in: false, admin: null })
    expect(tokenStore.renewIfNeeded).not.toHaveBeenCalled()
  })

  it('令牌有效时状态为已登录并返回管理员信息', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue({
      adminId: 1,
      expireTime: createTime,
    })
    vi.mocked(adminStore.findById).mockResolvedValue({ id: 1, name: 'root', createTime })

    const result = await status('good-token')

    expect(result).toEqual({
      logged_in: true,
      admin: { id: 1, name: 'root', createTime },
    })
    expect(tokenStore.renewIfNeeded).toHaveBeenCalledWith('good-token', ttl)
  })

  it('authenticate 在令牌无效时返回 null', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue(null)

    expect(await authenticate('bad-token')).toBeNull()
    expect(adminStore.findById).not.toHaveBeenCalled()
  })

  it('authenticate 在管理员已不存在时返回 null', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue({
      adminId: 7,
      expireTime: createTime,
    })
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    expect(await authenticate('token-7')).toBeNull()
  })

  it('authenticate 令牌与管理员的缓存都命中时不查库也不续期', async () => {
    const cachedAdmin = { id: 1, name: 'root', createTime }
    vi.mocked(cache.cacheGet).mockResolvedValueOnce('1').mockResolvedValueOnce(cachedAdmin)

    expect(await authenticate('token-1')).toEqual(cachedAdmin)
    expect(tokenStore.findActiveByToken).not.toHaveBeenCalled()
    expect(tokenStore.renewIfNeeded).not.toHaveBeenCalled()
    expect(adminStore.findById).not.toHaveBeenCalled()
  })

  it('authenticate 未命中缓存时查库、续期并回填令牌与管理员缓存', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue({
      adminId: 1,
      expireTime: createTime,
    })
    vi.mocked(adminStore.findById).mockResolvedValue({ id: 1, name: 'root', createTime })

    expect(await authenticate('token-1')).toEqual({ id: 1, name: 'root', createTime })
    expect(tokenStore.renewIfNeeded).toHaveBeenCalledWith('token-1', ttl)
    expect(cache.cacheSet).toHaveBeenCalledWith('auth:admin-token:token-1', '1')
    expect(cache.cacheSet).toHaveBeenCalledWith('admin:1', { id: 1, name: 'root', createTime })
  })
})
