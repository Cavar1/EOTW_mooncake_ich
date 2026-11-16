/** 对话任务队列封装单元测试：mock redis 客户端，覆盖读写、回收、租约与「失败不降级」 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('redis', () => ({ createClient: vi.fn() }))

/** 构造假的 redis 客户端（connect 解析为自身，模拟真实客户端行为） */
function fakeClient(overrides: Record<string, unknown> = {}) {
  const client: Record<string, unknown> = {
    isReady: true,
    on: vi.fn(),
    connect: vi.fn(),
    xAdd: vi.fn().mockResolvedValue('1700000000000-0'),
    xAck: vi.fn().mockResolvedValue(1),
    xReadGroup: vi.fn().mockResolvedValue(null),
    xAutoClaim: vi.fn().mockResolvedValue({
      nextId: '0-0',
      messages: [],
      deletedMessages: [],
    }),
    xGroupCreate: vi.fn().mockResolvedValue('OK'),
    set: vi.fn().mockResolvedValue('OK'),
    get: vi.fn().mockResolvedValue(null),
    expire: vi.fn().mockResolvedValue(1),
    del: vi.fn().mockResolvedValue(1),
    ping: vi.fn().mockResolvedValue('PONG'),
    close: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn(),
    ...overrides,
  }
  vi.mocked(client.connect as () => unknown).mockResolvedValue(client)
  return client
}

/** 重置模块状态后加载被测模块，并把假客户端接到 createClient 上 */
async function loadModules(client: unknown = fakeClient()) {
  const { createClient } = await import('redis')
  const queue = await import('../../src/store/queue.js')
  vi.mocked(createClient).mockReturnValue(client as never)
  return { createClient: vi.mocked(createClient), queue }
}

/** 一条待执行任务 */
const task = {
  messageId: 12,
  userId: 7,
  sessionId: 3,
  attempts: 0,
  enqueuedAt: '2026-11-16T10:00:00.000Z',
}

describe('store/queue', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.resetModules()
    vi.resetAllMocks()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    errorSpy.mockRestore()
  })

  it('入队时写入主队列并返回条目 ID', async () => {
    const xAdd = vi.fn().mockResolvedValue('1700000000000-0')
    const { queue } = await loadModules(fakeClient({ xAdd }))

    expect(await queue.addRunTask(task)).toBe('1700000000000-0')

    const [key, id, fields, options] = xAdd.mock.calls[0]
    expect(key).toBe('chat:run')
    expect(id).toBe('*')
    expect(fields).toEqual({
      messageId: '12',
      userId: '7',
      sessionId: '3',
      attempts: '0',
      enqueuedAt: '2026-11-16T10:00:00.000Z',
    })
    expect(options.TRIM.strategy).toBe('MAXLEN')
    expect(options.TRIM.strategyModifier).toBe('~')
  })

  it('死信写入独立 stream 并附带原因', async () => {
    const xAdd = vi.fn().mockResolvedValue('1-0')
    const { queue } = await loadModules(fakeClient({ xAdd }))

    await queue.addDeadTask(task, 'max-attempts')

    const [key, , fields] = xAdd.mock.calls[0]
    expect(key).toBe('chat:run:dead')
    expect(fields.reason).toBe('max-attempts')
    expect(fields.failedAt).toEqual(expect.any(String))
  })

  it('读取任务时解析 RESP3 Map 形状的字段', async () => {
    const xReadGroup = vi.fn().mockResolvedValue([
      {
        name: 'chat:run',
        messages: [
          {
            id: '1-0',
            message: new Map([
              ['messageId', '12'],
              ['userId', '7'],
              ['sessionId', '3'],
              ['attempts', '1'],
              ['enqueuedAt', '2026-11-16T10:00:00.000Z'],
            ]),
          },
        ],
      },
    ])
    const { queue } = await loadModules(fakeClient({ xReadGroup }))

    expect(await queue.readTasks(1, 5000)).toEqual([
      {
        id: '1-0',
        task: {
          messageId: 12,
          userId: 7,
          sessionId: 3,
          attempts: 1,
          enqueuedAt: '2026-11-16T10:00:00.000Z',
        },
      },
    ])
    expect(xReadGroup.mock.calls[0]).toEqual([
      'chat-workers',
      expect.any(String),
      { key: 'chat:run', id: '>' },
      { COUNT: 1, BLOCK: 5000 },
    ])
  })

  it('无新消息时返回空数组', async () => {
    const { queue } = await loadModules(fakeClient({ xReadGroup: vi.fn().mockResolvedValue(null) }))

    expect(await queue.readTasks(1, 100)).toEqual([])
  })

  it('跳过缺字段的脏条目', async () => {
    const xReadGroup = vi.fn().mockResolvedValue([
      {
        name: 'chat:run',
        messages: [{ id: '2-0', message: { userId: '7' } }],
      },
    ])
    const { queue } = await loadModules(fakeClient({ xReadGroup }))

    expect(await queue.readTasks(1, 100)).toEqual([])
  })

  it('ACK 时使用主队列与消费组', async () => {
    const xAck = vi.fn().mockResolvedValue(1)
    const { queue } = await loadModules(fakeClient({ xAck }))

    await queue.ackTask('1-0')

    expect(xAck.mock.calls[0]).toEqual(['chat:run', 'chat-workers', '1-0'])
  })

  it('回收 pending 时跳过空条目', async () => {
    const xAutoClaim = vi.fn().mockResolvedValue({
      nextId: '0-0',
      messages: [
        null,
        {
          id: '3-0',
          message: { messageId: '9', userId: '1', sessionId: '2', attempts: '0' },
        },
      ],
      deletedMessages: [],
    })
    const { queue } = await loadModules(fakeClient({ xAutoClaim }))

    const claimed = await queue.claimStaleTasks(90_000, 10)

    expect(claimed).toHaveLength(1)
    expect(claimed[0].id).toBe('3-0')
    expect(claimed[0].task.messageId).toBe(9)
  })

  it('消费组已存在时 ensureGroup 不抛错', async () => {
    const client = fakeClient({
      xGroupCreate: vi
        .fn()
        .mockRejectedValue(new Error('BUSYGROUP Consumer Group name already exists')),
    })
    const { queue } = await loadModules(client)

    await expect(queue.ensureGroup()).resolves.toBeUndefined()
  })

  it('建组失败（非 BUSYGROUP）时上抛', async () => {
    const client = fakeClient({
      xGroupCreate: vi.fn().mockRejectedValue(new Error('WRONGTYPE')),
    })
    const { queue } = await loadModules(client)

    await expect(queue.ensureGroup()).rejects.toThrow('WRONGTYPE')
  })

  it('租约抢占成功返回 true，被占用返回 false', async () => {
    const set = vi.fn().mockResolvedValue('OK')
    const first = await loadModules(fakeClient({ set }))
    expect(await first.queue.acquireLease(12, 'w1')).toBe(true)
    expect(set.mock.calls[0]).toEqual([
      'chat:run:lease:12',
      'w1',
      { condition: 'NX', expiration: { type: 'EX', value: 90 } },
    ])

    vi.resetModules()
    const occupiedSet = vi.fn().mockResolvedValue(null)
    const second = await loadModules(fakeClient({ set: occupiedSet }))
    expect(await second.queue.acquireLease(12, 'w2')).toBe(false)
  })

  it('续期与释放仅在持有者一致时生效', async () => {
    const expire = vi.fn().mockResolvedValue(1)
    const del = vi.fn().mockResolvedValue(1)
    const mine = fakeClient({ get: vi.fn().mockResolvedValue('w1'), expire, del })
    const first = await loadModules(mine)

    expect(await first.queue.renewLease(12, 'w1')).toBe(true)
    expect(expire.mock.calls[0]).toEqual(['chat:run:lease:12', 90])
    await expect(first.queue.releaseLease(12, 'w1')).resolves.toBeUndefined()
    expect(del.mock.calls[0]).toEqual(['chat:run:lease:12'])

    vi.resetModules()
    const otherExpire = vi.fn().mockResolvedValue(1)
    const otherDel = vi.fn().mockResolvedValue(1)
    const other = fakeClient({
      get: vi.fn().mockResolvedValue('w2'),
      expire: otherExpire,
      del: otherDel,
    })
    const second = await loadModules(other)

    expect(await second.queue.renewLease(12, 'w1')).toBe(false)
    await expect(second.queue.releaseLease(12, 'w1')).resolves.toBeUndefined()
    expect(otherExpire).not.toHaveBeenCalled()
    expect(otherDel).not.toHaveBeenCalled()
  })

  it('Redis 不可用时直接抛错，不降级放行', async () => {
    const destroy = vi.fn()
    const client = fakeClient({ destroy })
    vi.mocked(client.connect as () => unknown).mockRejectedValue(new Error('connect ECONNREFUSED'))
    const { queue } = await loadModules(client)

    await expect(queue.addRunTask(task)).rejects.toThrow('ECONNREFUSED')
    expect(destroy).toHaveBeenCalled()
  })
})
