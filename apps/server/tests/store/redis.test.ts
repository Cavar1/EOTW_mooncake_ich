/** Redis 缓存封装单元测试：mock redis 客户端，覆盖命中/未命中/降级/批量删除 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '../../src/config/env.js'

vi.mock('redis', () => ({ createClient: vi.fn() }))

/** 构造假的 redis 客户端 */
function fakeClient(overrides: Record<string, unknown> = {}) {
  return {
    on: vi.fn(),
    connect: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
    scanIterator: vi.fn(),
    destroy: vi.fn(),
    ...overrides,
  }
}

/** 重置模块状态后加载被测模块，并把假客户端接到 createClient 上 */
async function loadModules(client: unknown = fakeClient()) {
  const { createClient } = await import('redis')
  const cache = await import('../../src/store/redis.js')
  vi.mocked(createClient).mockReturnValue(client as never)
  return { createClient: vi.mocked(createClient), cache }
}

describe('store/redis', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.resetModules()
    vi.resetAllMocks()
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
  })

  it('命中缓存时返回反序列化结果', async () => {
    const client = fakeClient({ get: vi.fn().mockResolvedValue(JSON.stringify({ id: 1 })) })
    const { cache } = await loadModules(client)

    expect(await cache.cacheGet('admin:1')).toEqual({ id: 1 })
    expect(client.get).toHaveBeenCalledWith('admin:1')
  })

  it('未命中缓存时返回 null', async () => {
    const { cache } = await loadModules()

    expect(await cache.cacheGet('admin:1')).toBeNull()
  })

  it('连接失败时降级为未命中且不抛错，冷却期内不再重连', async () => {
    const client = fakeClient({
      connect: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')),
    })
    const { createClient, cache } = await loadModules(client)

    expect(await cache.cacheGet('admin:1')).toBeNull()
    expect(warnSpy).toHaveBeenCalled()
    expect(client.destroy).toHaveBeenCalled()

    expect(await cache.cacheGet('admin:2')).toBeNull()
    expect(createClient).toHaveBeenCalledTimes(1)
  })

  it('并发读取只建立一次连接', async () => {
    const { createClient, cache } = await loadModules()

    await Promise.all([cache.cacheGet('a'), cache.cacheGet('b')])

    expect(createClient).toHaveBeenCalledTimes(1)
  })

  it('创建客户端时禁用内置自动重连', async () => {
    const { createClient, cache } = await loadModules()

    await cache.cacheGet('a')

    expect(createClient).toHaveBeenCalledWith(
      expect.objectContaining({
        socket: expect.objectContaining({ reconnectStrategy: false }),
      }),
    )
  })

  it('运行期断线后立即进入冷却期，后续请求直接降级', async () => {
    let errorHandler: ((err: Error) => void) | undefined
    const client = fakeClient({
      on: vi.fn((event: string, handler: (err: Error) => void) => {
        if (event === 'error') {
          errorHandler = handler
        }
      }),
    })
    const { createClient, cache } = await loadModules(client)

    expect(await cache.cacheGet('admin:1')).toBeNull()
    expect(createClient).toHaveBeenCalledTimes(1)

    errorHandler?.(new Error('read ECONNRESET'))

    expect(client.destroy).toHaveBeenCalled()
    expect(warnSpy).toHaveBeenCalled()
    // 冷却期内不再重连，直接返回 null 降级
    expect(await cache.cacheGet('admin:2')).toBeNull()
    expect(createClient).toHaveBeenCalledTimes(1)
  })

  it('写缓存时使用统一 TTL', async () => {
    const client = fakeClient()
    const { cache } = await loadModules(client)

    await cache.cacheSet('doc:detail:1', { id: 1 })

    expect(client.set).toHaveBeenCalledWith('doc:detail:1', JSON.stringify({ id: 1 }), {
      EX: env.redis.cacheTtl,
    })
  })

  it('命令异常时降级且不向外抛错', async () => {
    const client = fakeClient({ get: vi.fn().mockRejectedValue(new Error('connection lost')) })
    const { cache } = await loadModules(client)

    expect(await cache.cacheGet('doc:detail:1')).toBeNull()
    expect(warnSpy).toHaveBeenCalled()
    expect(client.destroy).toHaveBeenCalled()
  })

  it('按 key 精确删除', async () => {
    const client = fakeClient()
    const { cache } = await loadModules(client)

    await cache.cacheDel(['admin:1', 'doc:detail:2'])

    expect(client.del).toHaveBeenCalledWith(['admin:1', 'doc:detail:2'])
  })

  it('删除失败按指定次数重试，重试成功不进冷却期', async () => {
    const client = fakeClient({
      del: vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(1),
    })
    const { createClient, cache } = await loadModules(client)

    await cache.cacheDel(['admin:1'], { retries: 1 })

    expect(client.del).toHaveBeenCalledTimes(2)
    // 重试成功不算降级，不应误报 warn
    expect(warnSpy).not.toHaveBeenCalled()

    // 未进冷却期：重试时立即重建了连接且后续操作可正常执行
    expect(createClient).toHaveBeenCalledTimes(2)
    await cache.cacheGet('admin:1')
    expect(client.get).toHaveBeenCalled()
  })

  it('重试次数用尽仍失败则降级并进入冷却期', async () => {
    const client = fakeClient({ del: vi.fn().mockRejectedValue(new Error('down')) })
    const { createClient, cache } = await loadModules(client)

    await cache.cacheDel(['admin:1'], { retries: 1 })

    expect(client.del).toHaveBeenCalledTimes(2)
    expect(warnSpy).toHaveBeenCalled()

    // 重试各建连一次；冷却期内后续操作不再重连
    expect(createClient).toHaveBeenCalledTimes(2)
    await cache.cacheGet('admin:1')
    expect(createClient).toHaveBeenCalledTimes(2)
    expect(client.get).not.toHaveBeenCalled()
  })

  it('按通配符通过 SCAN 分批删除', async () => {
    const scanIterator = vi.fn(async function* () {
      yield ['doc:page:1:20', 'doc:page:2:20']
      yield ['doc:page:3:20']
    })
    const client = fakeClient({ scanIterator })
    const { cache } = await loadModules(client)

    await cache.cacheDelPattern('doc:page:*')

    expect(scanIterator).toHaveBeenCalledWith({ MATCH: 'doc:page:*', COUNT: 100 })
    expect(client.del).toHaveBeenCalledWith(['doc:page:1:20', 'doc:page:2:20'])
    expect(client.del).toHaveBeenCalledWith(['doc:page:3:20'])
  })

  it('缓存 key 构造规则', async () => {
    const { cache } = await loadModules()

    expect(cache.cacheKeys.admin(7)).toBe('admin:7')
    expect(cache.cacheKeys.adminPage(2, 10)).toBe('admin:page:2:10')
    expect(cache.cacheKeys.adminToken('abc')).toBe('auth:admin-token:abc')
    expect(cache.cacheKeys.docDetail(3)).toBe('doc:detail:3')
    expect(cache.cacheKeys.docPage(1, 20)).toBe('doc:page:1:20')
  })
})
