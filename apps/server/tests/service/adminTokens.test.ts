/** 令牌管理 service 单元测试：mock 数据层与缓存，覆盖分页、单条吊销、批量吊销与保护规则 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/admin.js', () => ({
  findById: vi.fn(),
}))
vi.mock('../../src/store/adminAuthToken.js', () => ({
  pageActive: vi.fn(),
  findActiveById: vi.fn(),
  disableById: vi.fn(),
  listActiveTokensByAdmin: vi.fn(),
  disableByAdminId: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/store/redis.js')>()
  return {
    ...actual,
    cacheDel: vi.fn(),
  }
})

import * as adminStore from '../../src/store/admin.js'
import * as tokenStore from '../../src/store/adminAuthToken.js'
import * as cache from '../../src/store/redis.js'
import {
  pageActiveTokens,
  revokeAllByAdmin,
  revokeAdminTokens,
  revokeToken,
} from '../../src/service/adminTokens.js'

const createTime = new Date('2026-01-01T00:00:00Z')

/** 完整令牌行（含明文，仅 service 内部使用） */
const record = {
  id: 3,
  adminId: 2,
  adminName: 'editor',
  tokenPrefix: 'abcdefgh',
  token: 'abcdefgh-secret',
  loginIp: '203.0.113.7',
  loginUa: 'Mozilla/5.0',
  createTime,
  lastActiveTime: createTime,
  expireTime: createTime,
}

describe('service/adminTokens', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(tokenStore.listActiveTokensByAdmin).mockResolvedValue([])
    vi.mocked(tokenStore.disableByAdminId).mockResolvedValue(undefined)
  })

  it('分页查询直透数据层', async () => {
    const pageData = { list: [], total: 0, page: 1, pageSize: 20 }
    vi.mocked(tokenStore.pageActive).mockResolvedValue(pageData)

    expect(await pageActiveTokens(1, 20, 2)).toEqual(pageData)
    expect(tokenStore.pageActive).toHaveBeenCalledWith(2, 1, 20)
  })

  it('吊销不存在的会话返回 404', async () => {
    vi.mocked(tokenStore.findActiveById).mockResolvedValue(null)

    await expect(revokeToken(9, 'current-token')).rejects.toMatchObject({ code: 404 })
    expect(tokenStore.disableById).not.toHaveBeenCalled()
  })

  it('不允许吊销当前会话', async () => {
    vi.mocked(tokenStore.findActiveById).mockResolvedValue(record)

    await expect(revokeToken(3, 'abcdefgh-secret')).rejects.toMatchObject({ code: 400 })
    expect(tokenStore.disableById).not.toHaveBeenCalled()
  })

  it('吊销单个会话时下线并清除该令牌缓存', async () => {
    vi.mocked(tokenStore.findActiveById).mockResolvedValue(record)

    await revokeToken(3, 'current-token')

    expect(tokenStore.disableById).toHaveBeenCalledWith(3)
    expect(cache.cacheDel).toHaveBeenCalledWith(['auth:admin-token:abcdefgh-secret'], {
      retries: 1,
    })
  })

  it('不允许吊销自己的全部会话', async () => {
    await expect(revokeAllByAdmin(1, 1)).rejects.toMatchObject({ code: 400 })
    expect(tokenStore.disableByAdminId).not.toHaveBeenCalled()
  })

  it('吊销全部会话前校验管理员存在', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    await expect(revokeAllByAdmin(9, 1)).rejects.toMatchObject({ code: 404 })
    expect(tokenStore.disableByAdminId).not.toHaveBeenCalled()
  })

  it('吊销全部会话时下线并清除所有令牌缓存', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue({ id: 2, name: 'editor', createTime })
    vi.mocked(tokenStore.listActiveTokensByAdmin).mockResolvedValue(['tok-a', 'tok-b'])

    await revokeAllByAdmin(2, 1)

    expect(tokenStore.disableByAdminId).toHaveBeenCalledWith(2, undefined)
    expect(cache.cacheDel).toHaveBeenCalledWith(
      ['auth:admin-token:tok-a', 'auth:admin-token:tok-b'],
      { retries: 1 },
    )
  })

  it('保留指定令牌时不吊销且不清其缓存', async () => {
    vi.mocked(tokenStore.listActiveTokensByAdmin).mockResolvedValue(['tok-keep', 'tok-drop'])

    await revokeAdminTokens(2, 'tok-keep')

    expect(tokenStore.disableByAdminId).toHaveBeenCalledWith(2, 'tok-keep')
    expect(cache.cacheDel).toHaveBeenCalledWith(['auth:admin-token:tok-drop'], { retries: 1 })
  })

  it('无可吊销令牌时不触发缓存删除', async () => {
    await revokeAdminTokens(2)

    expect(tokenStore.disableByAdminId).toHaveBeenCalledWith(2, undefined)
    expect(cache.cacheDel).not.toHaveBeenCalled()
  })
})
