/** 管理员认证 service 单元测试：mock 数据层，覆盖登录/下线/状态各分支 */
import bcrypt from 'bcryptjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/admin.js', () => ({
  findAuthByName: vi.fn(),
  findById: vi.fn(),
}))
vi.mock('../../src/store/adminAuthToken.js', () => ({
  create: vi.fn(),
  findAdminIdByToken: vi.fn(),
  disable: vi.fn(),
}))

import * as adminStore from '../../src/store/admin.js'
import * as tokenStore from '../../src/store/adminAuthToken.js'
import { authenticate, login, logout, status } from '../../src/service/adminAuth.js'
import { BusinessError } from '../../src/service/errors.js'

const createTime = new Date('2026-01-01T00:00:00Z')

describe('service/adminAuth', () => {
  let passwordHash = ''

  beforeEach(async () => {
    vi.resetAllMocks()
    passwordHash = await bcrypt.hash('correct-password', 4)
  })

  it('登录成功时签发令牌并返回管理员信息', async () => {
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
    expect(tokenStore.create).toHaveBeenCalledWith(result.token, 1)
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

  it('下线时使当前令牌失效', async () => {
    await logout('token-abc')
    expect(tokenStore.disable).toHaveBeenCalledWith('token-abc')
  })

  it('未携带令牌时状态为未登录', async () => {
    const result = await status(undefined)

    expect(result).toEqual({ logged_in: false, admin: null })
    expect(tokenStore.findAdminIdByToken).not.toHaveBeenCalled()
  })

  it('令牌无效时状态为未登录', async () => {
    vi.mocked(tokenStore.findAdminIdByToken).mockResolvedValue(null)

    const result = await status('bad-token')

    expect(result).toEqual({ logged_in: false, admin: null })
  })

  it('令牌有效时状态为已登录并返回管理员信息', async () => {
    vi.mocked(tokenStore.findAdminIdByToken).mockResolvedValue(1)
    vi.mocked(adminStore.findById).mockResolvedValue({ id: 1, name: 'root', createTime })

    const result = await status('good-token')

    expect(result).toEqual({
      logged_in: true,
      admin: { id: 1, name: 'root', createTime },
    })
  })

  it('authenticate 在令牌无效时返回 null', async () => {
    vi.mocked(tokenStore.findAdminIdByToken).mockResolvedValue(null)

    expect(await authenticate('bad-token')).toBeNull()
    expect(adminStore.findById).not.toHaveBeenCalled()
  })

  it('authenticate 在管理员已不存在时返回 null', async () => {
    vi.mocked(tokenStore.findAdminIdByToken).mockResolvedValue(7)
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    expect(await authenticate('token-7')).toBeNull()
  })
})
