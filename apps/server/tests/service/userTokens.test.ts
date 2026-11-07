/** 用户令牌管理 service 单元测试：mock 数据层与缓存，覆盖分页、单条吊销、按用户批量吊销 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/user.js', () => ({
  findById: vi.fn(),
}))
vi.mock('../../src/store/authToken.js', () => ({
  pageActive: vi.fn(),
  findActiveById: vi.fn(),
  disableById: vi.fn(),
  listActiveTokensByUser: vi.fn(),
  disableByUserId: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/store/redis.js')>()
  return {
    ...actual,
    cacheDel: vi.fn(),
  }
})

import * as userStore from '../../src/store/user.js'
import * as tokenStore from '../../src/store/authToken.js'
import * as cache from '../../src/store/redis.js'
import {
  pageActiveTokens,
  revokeAllByUser,
  revokeToken,
  revokeUserTokens,
} from '../../src/service/userTokens.js'

const createTime = new Date('2026-01-01T00:00:00Z')

/** 完整令牌行（含明文，仅 service 内部使用） */
const record = {
  id: 3,
  userId: 2,
  userName: 'tester',
  tokenPrefix: 'abcdefgh',
  token: 'abcdefgh-secret',
  loginIp: '203.0.113.7',
  loginUa: 'Mozilla/5.0',
  createTime,
  lastActiveTime: createTime,
  expireTime: createTime,
}

describe('service/userTokens', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(tokenStore.listActiveTokensByUser).mockResolvedValue([])
    vi.mocked(tokenStore.disableByUserId).mockResolvedValue(undefined)
  })

  it('分页查询直透数据层', async () => {
    const pageData = { list: [], total: 0, page: 1, pageSize: 20 }
    vi.mocked(tokenStore.pageActive).mockResolvedValue(pageData)

    expect(await pageActiveTokens(1, 20, 2)).toEqual(pageData)
    expect(tokenStore.pageActive).toHaveBeenCalledWith(2, 1, 20)
  })

  it('吊销不存在的会话返回 404', async () => {
    vi.mocked(tokenStore.findActiveById).mockResolvedValue(null)

    await expect(revokeToken(9)).rejects.toMatchObject({ code: 404 })
    expect(tokenStore.disableById).not.toHaveBeenCalled()
  })

  it('吊销单个会话时下线并清除该令牌缓存', async () => {
    vi.mocked(tokenStore.findActiveById).mockResolvedValue(record)

    await revokeToken(3)

    expect(tokenStore.disableById).toHaveBeenCalledWith(3)
    expect(cache.cacheDel).toHaveBeenCalledWith(['auth:user-token:abcdefgh-secret'], {
      retries: 1,
    })
  })

  it('按用户吊销前校验用户存在', async () => {
    vi.mocked(userStore.findById).mockResolvedValue(null)

    await expect(revokeAllByUser(9)).rejects.toMatchObject({ code: 404 })
    expect(tokenStore.disableByUserId).not.toHaveBeenCalled()
  })

  it('按用户吊销时下线并清除所有令牌缓存', async () => {
    vi.mocked(userStore.findById).mockResolvedValue({ id: 2, name: 'tester', createTime })
    vi.mocked(tokenStore.listActiveTokensByUser).mockResolvedValue(['tok-a', 'tok-b'])

    await revokeAllByUser(2)

    expect(tokenStore.disableByUserId).toHaveBeenCalledWith(2)
    expect(cache.cacheDel).toHaveBeenCalledWith(
      ['auth:user-token:tok-a', 'auth:user-token:tok-b'],
      { retries: 1 },
    )
  })

  it('无可吊销令牌时不触发缓存删除', async () => {
    await revokeUserTokens(2)

    expect(tokenStore.disableByUserId).toHaveBeenCalledWith(2)
    expect(cache.cacheDel).not.toHaveBeenCalled()
  })
})
