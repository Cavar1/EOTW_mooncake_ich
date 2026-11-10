/** 消息读取 service 单元测试：mock 数据层与 Redis，覆盖已完成回放、进行中快照与增量、归属校验 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/chatMessage.js', () => ({
  listBySession: vi.fn(),
  findById: vi.fn(),
  nextSeq: vi.fn(),
  create: vi.fn(),
  finish: vi.fn(),
  findStreamingByUser: vi.fn(),
  removeBySession: vi.fn(),
}))
vi.mock('../../src/store/chatSession.js', () => ({
  pageByUser: vi.fn(),
  pageAll: vi.fn(),
  findById: vi.fn(),
  create: vi.fn(),
  updateTitle: vi.fn(),
  touch: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/store/redis.js')>()),
  rawGet: vi.fn(),
}))
vi.mock('../../src/service/chat.js', () => ({
  getSessionDetail: vi.fn(),
}))

import * as chatMessageStore from '../../src/store/chatMessage.js'
import * as chatSessionStore from '../../src/store/chatSession.js'
import * as redis from '../../src/store/redis.js'
import * as chatService from '../../src/service/chat.js'
import { subscribeMessage } from '../../src/service/chatStream.js'
import { BusinessError } from '../../src/service/errors.js'

const createTime = new Date('2026-01-01T00:00:00Z')

const session = {
  id: 1,
  userId: 7,
  title: '对话',
  banned: false,
  createTime,
  updateTime: createTime,
}

/** 构造消息 */
function message(overrides: Record<string, unknown> = {}) {
  return {
    id: 20,
    sessionId: 1,
    seq: 2,
    role: 'assistant' as const,
    content: '',
    reasoning: null,
    toolCalls: null,
    toolCallId: null,
    status: 'streaming' as const,
    createTime,
    ...overrides,
  }
}

const sessionView = {
  id: 1,
  title: '对话',
  banned: false,
  createTime,
  updateTime: createTime,
}

/** 模拟用户视角合并后的消息正文 */
function mockVisibleContent(content: string, status: 'done' | 'aborted' = 'done'): void {
  vi.mocked(chatService.getSessionDetail).mockResolvedValue({
    session: sessionView,
    messages: [
      {
        id: 20,
        sessionId: 1,
        seq: 2,
        role: 'assistant',
        content,
        status,
        createTime,
      },
    ],
  })
}

/** 收集生成器产出的全部事件（带最大次数保护） */
async function collect(
  gen: AsyncGenerator<{ event: string; data: Record<string, unknown> }>,
  limit = 20,
): Promise<{ event: string; data: Record<string, unknown> }[]> {
  const events: { event: string; data: Record<string, unknown> }[] = []
  for await (const item of gen) {
    events.push(item)
    if (events.length >= limit) {
      break
    }
  }
  return events
}

describe('service/chatStream 订阅消息', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(chatSessionStore.findById).mockResolvedValue(session)
    vi.mocked(chatService.getSessionDetail).mockResolvedValue({
      session: sessionView,
      messages: [],
    })
  })

  it('消息不属于当前用户时返回 404', async () => {
    vi.mocked(chatMessageStore.findById).mockResolvedValue(message())
    vi.mocked(chatSessionStore.findById).mockResolvedValue({ ...session, userId: 99 })

    await expect(collect(subscribeMessage(7, 20))).rejects.toBeInstanceOf(BusinessError)
  })

  it('已完成消息回放用户视角的合并正文并结束', async () => {
    vi.mocked(chatMessageStore.findById).mockResolvedValue(
      message({ status: 'done', content: '最终回答' }),
    )
    mockVisibleContent('工具前正文\n\n最终回答')

    const events = await collect(subscribeMessage(7, 20))

    expect(events.map((item) => item.event)).toEqual(['snapshot', 'done'])
    expect(events[0]?.data).toMatchObject({ content: '工具前正文\n\n最终回答', status: 'done' })
    expect(chatService.getSessionDetail).toHaveBeenCalledWith(7, 1)
    expect(redis.rawGet).not.toHaveBeenCalled()
  })

  it('进行中消息先推 Redis 快照再推增量与阶段，结束后以库内容收尾', async () => {
    vi.mocked(chatMessageStore.findById)
      .mockResolvedValueOnce(message())
      .mockResolvedValue(message({ status: 'done', content: '你好，月饼' }))
    vi.mocked(redis.rawGet)
      .mockResolvedValueOnce(
        JSON.stringify({
          content: '',
          reasoning: '',
          phase: 'thinking',
          status: 'streaming',
          round: 0,
        }),
      )
      .mockResolvedValue(
        JSON.stringify({
          content: '你好，月饼',
          reasoning: '思考',
          phase: 'writing',
          status: 'streaming',
          round: 0,
        }),
      )

    const events = await collect(subscribeMessage(7, 20, { pollMs: 5 }))
    const names = events.map((item) => item.event)

    expect(names[0]).toBe('snapshot')
    expect(events[0]?.data).toMatchObject({ content: '', phase: 'thinking', status: 'streaming' })
    expect(names).toContain('delta')
    expect(events.find((item) => item.event === 'delta')?.data).toEqual({
      messageId: 20,
      content: '你好，月饼',
    })
    expect(names).toContain('phase')
    expect(names.at(-1)).toBe('done')
  })

  it('Redis 无快照时仍按用户视角合并正文收尾', async () => {
    vi.mocked(chatMessageStore.findById)
      .mockResolvedValueOnce(message())
      .mockResolvedValue(message({ status: 'aborted', content: '半句话' }))
    mockVisibleContent('工具前正文\n\n半句话', 'aborted')
    vi.mocked(redis.rawGet).mockResolvedValue(null)

    const events = await collect(subscribeMessage(7, 20, { pollMs: 5 }))

    expect(events.map((item) => item.event)).toEqual(['snapshot', 'snapshot', 'done'])
    expect(events[1]?.data).toMatchObject({
      content: '工具前正文\n\n半句话',
      status: 'aborted',
    })
  })

  it('长时间无增量时下发 ping 心跳', async () => {
    vi.mocked(chatMessageStore.findById)
      .mockResolvedValueOnce(message())
      .mockResolvedValueOnce(message())
      .mockResolvedValue(message({ status: 'done', content: '完成' }))
    vi.mocked(redis.rawGet).mockResolvedValue(null)

    const events = await collect(subscribeMessage(7, 20, { pollMs: 10, heartbeatMs: 5 }))
    const pings = events.filter((item) => item.event === 'ping')

    expect(pings.length).toBeGreaterThanOrEqual(1)
    expect(pings[0]?.data).toEqual({ messageId: 20 })
    expect(events.at(-1)?.event).toBe('done')
  })

  it('跨轮次结束快照使用合并正文而非最终行的当轮正文', async () => {
    vi.mocked(chatMessageStore.findById)
      .mockResolvedValueOnce(message())
      .mockResolvedValue(message({ status: 'done', content: '最终' }))
    mockVisibleContent('我查一下资料\n\n最终')
    vi.mocked(redis.rawGet)
      .mockResolvedValueOnce(
        JSON.stringify({
          content: '我查一下资料',
          reasoning: '',
          phase: 'writing',
          status: 'streaming',
          round: 0,
        }),
      )
      .mockResolvedValue(
        JSON.stringify({
          content: '我查一下资料\n\n最终',
          reasoning: '',
          phase: 'writing',
          status: 'streaming',
          round: 1,
        }),
      )

    const events = await collect(subscribeMessage(7, 20, { pollMs: 5 }))
    const snapshots = events.filter((item) => item.event === 'snapshot')

    expect(snapshots.length).toBeGreaterThanOrEqual(2)
    expect(snapshots[1]?.data).toMatchObject({
      content: '我查一下资料\n\n最终',
      status: 'streaming',
    })
    expect(snapshots.at(-1)?.data).toMatchObject({
      content: '我查一下资料\n\n最终',
      status: 'done',
    })
  })

  it('新轮次内容长度恰好相等时也按轮次整体替换', async () => {
    vi.mocked(chatMessageStore.findById)
      .mockResolvedValueOnce(message())
      .mockResolvedValue(message({ status: 'done', content: '乙乙' }))
    vi.mocked(redis.rawGet)
      .mockResolvedValueOnce(
        JSON.stringify({
          content: '甲甲',
          reasoning: '',
          phase: 'writing',
          status: 'streaming',
          round: 0,
        }),
      )
      .mockResolvedValue(
        JSON.stringify({
          content: '乙乙',
          reasoning: '',
          phase: 'writing',
          status: 'streaming',
          round: 1,
        }),
      )

    const events = await collect(subscribeMessage(7, 20, { pollMs: 5 }))
    const snapshots = events.filter((item) => item.event === 'snapshot')

    expect(snapshots[1]?.data).toMatchObject({ content: '乙乙', status: 'streaming' })
    expect(events.filter((item) => item.event === 'delta')).toHaveLength(0)
  })

  it('畸形快照按无快照处理，不崩溃', async () => {
    vi.mocked(chatMessageStore.findById)
      .mockResolvedValueOnce(message())
      .mockResolvedValue(message({ status: 'done', content: '完成' }))
    vi.mocked(redis.rawGet).mockResolvedValue(JSON.stringify({ phase: 'writing' }))

    const events = await collect(subscribeMessage(7, 20, { pollMs: 5 }))

    expect(events.at(-1)?.event).toBe('done')
    expect(events.at(-1)?.data).toMatchObject({ status: 'done' })
  })
})
