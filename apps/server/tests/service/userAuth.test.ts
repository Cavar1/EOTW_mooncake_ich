/** 前台用户认证 service 单元测试：mock 数据层与缓存，覆盖注册/登录/下线/状态/令牌缓存各分支 */
import bcrypt from 'bcryptjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/user.js', () => ({
  existsByName: vi.fn(),
  findAuthByName: vi.fn(),
  findById: vi.fn(),
  create: vi.fn(),
}))
vi.mock('../../src/store/authToken.js', () => ({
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
import * as userStore from '../../src/store/user.js'
import * as tokenStore from '../../src/store/authToken.js'
import * as cache from '../../src/store/redis.js'
import { authenticate, login, logout, register, status } from '../../src/service/userAuth.js'
import { BusinessError } from '../../src/service/errors.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const ttl = env.auth.userTokenTtl

describe('service/userAuth', () => {
  let passwordHash = ''

  beforeEach(async () => {
    vi.resetAllMocks()
    passwordHash = await bcrypt.hash('correct-password', 4)
  })

  it('注册时用户名已存在返回 409 且不写库', async () => {
    vi.mocked(userStore.existsByName).mockResolvedValue(true)

    await expect(register('tester', 'p@ss')).rejects.toBeInstanceOf(BusinessError)
    await expect(register('tester', 'p@ss')).rejects.toMatchObject({ code: 409 })
    expect(userStore.create).not.toHaveBeenCalled()
  })

  it('注册成功时哈希密码入库并返回用户信息', async () => {
    vi.mocked(userStore.existsByName).mockResolvedValue(false)
    vi.mocked(userStore.create).mockImplementation(async (input) => ({
      id: 2,
      name: input.name,
      createTime,
    }))

    const result = await register('tester', 'p@ss')

    expect(result).toEqual({ id: 2, name: 'tester' })
    const created = vi.mocked(userStore.create).mock.calls[0][0]
    expect(created.name).toBe('tester')
    expect(created.password).not.toBe('p@ss')
    expect(await bcrypt.compare('p@ss', created.password)).toBe(true)
  })

  it('注册并发撞唯一键时映射为 409', async () => {
    vi.mocked(userStore.existsByName).mockResolvedValue(false)
    vi.mocked(userStore.create).mockRejectedValue({ code: 'ER_DUP_ENTRY' })

    await expect(register('tester', 'p@ss')).rejects.toMatchObject({ code: 409 })
  })

  it('注册时密码 UTF-8 超过 72 字节返回 400 且不判重不写库', async () => {
    const tooLong = '🜀'.repeat(24) // 24 个四字节字符 = 96 字节

    await expect(register('tester', tooLong)).rejects.toMatchObject({ code: 400 })
    expect(userStore.existsByName).not.toHaveBeenCalled()
    expect(userStore.create).not.toHaveBeenCalled()
  })

  it('登录时密码 UTF-8 超过 72 字节返回 400 且不查库', async () => {
    await expect(login('tester', '🜀'.repeat(24))).rejects.toMatchObject({ code: 400 })
    expect(userStore.findAuthByName).not.toHaveBeenCalled()
    expect(tokenStore.create).not.toHaveBeenCalled()
  })

  it('登录成功时签发带过期时间的令牌并返回用户信息', async () => {
    vi.mocked(userStore.findAuthByName).mockResolvedValue({
      id: 1,
      name: 'tester',
      password: passwordHash,
      createTime,
    })
    vi.mocked(tokenStore.create).mockResolvedValue(undefined)

    const result = await login('tester', 'correct-password')

    expect(result.user).toEqual({ id: 1, name: 'tester' })
    expect(result.token).toMatch(/^[0-9a-f]{64}$/)
    expect(tokenStore.create).toHaveBeenCalledWith(result.token, 1, ttl, null, null)
    expect(tokenStore.cleanExpired).toHaveBeenCalledTimes(1)
  })

  it('登录时记录来源 IP 与 UA，超长 UA 截断到 255 字符', async () => {
    vi.mocked(userStore.findAuthByName).mockResolvedValue({
      id: 1,
      name: 'tester',
      password: passwordHash,
      createTime,
    })

    await login('tester', 'correct-password', { ip: '203.0.113.7', ua: 'a'.repeat(300) })

    expect(tokenStore.create).toHaveBeenCalledWith(
      expect.any(String),
      1,
      ttl,
      '203.0.113.7',
      'a'.repeat(255),
    )
  })

  it('用户名不存在时返回 400，且执行一次同成本比对避免时序差异', async () => {
    vi.mocked(userStore.findAuthByName).mockResolvedValue(null)
    const compareSpy = vi.spyOn(bcrypt, 'compare')

    const promise = login('nobody', 'any')
    await expect(promise).rejects.toMatchObject({ code: 400 })
    expect(compareSpy).toHaveBeenCalledTimes(1)
    expect(tokenStore.create).not.toHaveBeenCalled()

    compareSpy.mockRestore()
  })

  it('密码错误时返回 400', async () => {
    vi.mocked(userStore.findAuthByName).mockResolvedValue({
      id: 1,
      name: 'tester',
      password: passwordHash,
      createTime,
    })

    await expect(login('tester', 'wrong-password')).rejects.toMatchObject({ code: 400 })
    expect(tokenStore.create).not.toHaveBeenCalled()
  })

  it('下线时使当前令牌失效并清除令牌缓存', async () => {
    await logout('token-abc')

    expect(tokenStore.disable).toHaveBeenCalledWith('token-abc')
    expect(cache.cacheDel).toHaveBeenCalledWith(['auth:user-token:token-abc'], { retries: 1 })
  })

  it('未携带令牌时状态为未登录', async () => {
    const result = await status(undefined)

    expect(result).toEqual({ logged_in: false, user: null })
    expect(tokenStore.findActiveByToken).not.toHaveBeenCalled()
  })

  it('令牌无效或已过期时状态为未登录', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue(null)

    expect(await status('bad-token')).toEqual({ logged_in: false, user: null })
    expect(tokenStore.renewIfNeeded).not.toHaveBeenCalled()
  })

  it('令牌有效时状态为已登录并返回用户信息', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue({ userId: 1, expireTime: createTime })
    vi.mocked(userStore.findById).mockResolvedValue({ id: 1, name: 'tester', createTime })

    expect(await status('good-token')).toEqual({
      logged_in: true,
      user: { id: 1, name: 'tester' },
    })
    expect(tokenStore.renewIfNeeded).toHaveBeenCalledWith('good-token', ttl)
  })

  it('authenticate 在令牌无效时返回 null', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue(null)

    expect(await authenticate('bad-token')).toBeNull()
    expect(userStore.findById).not.toHaveBeenCalled()
  })

  it('authenticate 在用户已不存在时返回 null', async () => {
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue({ userId: 7, expireTime: createTime })
    vi.mocked(userStore.findById).mockResolvedValue(null)

    expect(await authenticate('token-7')).toBeNull()
  })

  it('authenticate 令牌与用户的缓存都命中时不查库也不续期', async () => {
    const cachedUser = { id: 1, name: 'tester' }
    vi.mocked(cache.cacheGet).mockResolvedValueOnce('1').mockResolvedValueOnce(cachedUser)

    expect(await authenticate('token-1')).toEqual(cachedUser)
    expect(tokenStore.findActiveByToken).not.toHaveBeenCalled()
    expect(tokenStore.renewIfNeeded).not.toHaveBeenCalled()
    expect(userStore.findById).not.toHaveBeenCalled()
  })

  it('authenticate 未命中缓存时查库、续期并回填令牌与用户缓存', async () => {
    vi.mocked(cache.cacheGet).mockResolvedValue(null)
    vi.mocked(tokenStore.findActiveByToken).mockResolvedValue({ userId: 1, expireTime: createTime })
    vi.mocked(userStore.findById).mockResolvedValue({ id: 1, name: 'tester', createTime })

    expect(await authenticate('token-1')).toEqual({ id: 1, name: 'tester' })
    expect(tokenStore.renewIfNeeded).toHaveBeenCalledWith('token-1', ttl)
    expect(cache.cacheSet).toHaveBeenCalledWith('auth:user-token:token-1', '1')
    expect(cache.cacheSet).toHaveBeenCalledWith('user:1', { id: 1, name: 'tester' })
  })
})
