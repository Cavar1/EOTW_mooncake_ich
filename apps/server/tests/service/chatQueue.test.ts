/** 生成任务消费编排单元测试：mock 数据层、队列与事务，覆盖判重、残留、租约与重试策略 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/chatMessage.js', () => ({
  findById: vi.fn(),
  finish: vi.fn(),
  countIntermediateAfter: vi.fn(),
  markStreaming: vi.fn(),
}))
vi.mock('../../src/store/chatSession.js', () => ({
  findById: vi.fn(),
}))
vi.mock('../../src/store/queue.js', () => ({
  addRunTask: vi.fn(),
  addDeadTask: vi.fn(),
  acquireLease: vi.fn(),
  renewLease: vi.fn(),
  releaseLease: vi.fn(),
}))
vi.mock('../../src/service/chat.js', () => ({
  runConversation: vi.fn(),
}))

import * as chatMessageStore from '../../src/store/chatMessage.js'
import * as chatSessionStore from '../../src/store/chatSession.js'
import * as queue from '../../src/store/queue.js'
import * as chatService from '../../src/service/chat.js'
import { consumeTask } from '../../src/service/chatQueue.js'

const createTime = new Date('2026-01-01T00:00:00Z')

/** 进行中的占位消息 */
const message = {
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
}

/** 所属会话 */
const session = {
  id: 1,
  userId: 7,
  title: '新会话',
  banned: false,
  createTime,
  updateTime: createTime,
}

/** 一条待消费的队列条目 */
const entry = {
  id: '1700000000000-0',
  task: {
    messageId: 20,
    userId: 7,
    sessionId: 1,
    attempts: 0,
    enqueuedAt: '2026-11-16T10:00:00.000Z',
  },
}

describe('service/chatQueue', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(chatMessageStore.findById).mockResolvedValue(message)
    vi.mocked(chatMessageStore.countIntermediateAfter).mockResolvedValue(0)
    vi.mocked(chatSessionStore.findById).mockResolvedValue(session)
    vi.mocked(queue.acquireLease).mockResolvedValue(true)
    vi.mocked(queue.renewLease).mockResolvedValue(true)
    vi.mocked(queue.releaseLease).mockResolvedValue(undefined)
    vi.mocked(queue.addRunTask).mockResolvedValue('1700000000001-0')
    vi.mocked(queue.addDeadTask).mockResolvedValue(undefined)
    vi.mocked(chatService.runConversation).mockResolvedValue({ ok: true })
  })

  it('消息不存在时直接丢弃', async () => {
    vi.mocked(chatMessageStore.findById).mockResolvedValue(null)

    expect(await consumeTask(entry, 'w1')).toBe('done')
    expect(queue.acquireLease).not.toHaveBeenCalled()
  })

  it('消息已结束时直接丢弃，重复消费无副作用', async () => {
    vi.mocked(chatMessageStore.findById).mockResolvedValue({ ...message, status: 'done' })

    expect(await consumeTask(entry, 'w1')).toBe('done')
    expect(chatService.runConversation).not.toHaveBeenCalled()
    expect(queue.acquireLease).not.toHaveBeenCalled()
  })

  it('会话已软删时标记中断并丢弃', async () => {
    vi.mocked(chatSessionStore.findById).mockResolvedValue(null)

    expect(await consumeTask(entry, 'w1')).toBe('done')
    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ status: 'aborted' }),
    )
    expect(chatService.runConversation).not.toHaveBeenCalled()
  })

  it('会话已封禁时标记中断并丢弃', async () => {
    vi.mocked(chatSessionStore.findById).mockResolvedValue({ ...session, banned: true })

    expect(await consumeTask(entry, 'w1')).toBe('done')
    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ status: 'aborted' }),
    )
    expect(chatService.runConversation).not.toHaveBeenCalled()
  })

  it('存在上次执行残留的中间行时放弃并进死信', async () => {
    vi.mocked(chatMessageStore.countIntermediateAfter).mockResolvedValue(2)

    expect(await consumeTask(entry, 'w1')).toBe('done')
    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ status: 'aborted' }),
    )
    expect(queue.addDeadTask).toHaveBeenCalledWith(entry.task, 'residual')
    expect(chatService.runConversation).not.toHaveBeenCalled()
    expect(queue.acquireLease).not.toHaveBeenCalled()
  })

  it('租约被他人持有时返回 skip，交给回收流程重判', async () => {
    vi.mocked(queue.acquireLease).mockResolvedValue(false)

    expect(await consumeTask(entry, 'w2')).toBe('skip')
    expect(chatService.runConversation).not.toHaveBeenCalled()
    expect(queue.releaseLease).not.toHaveBeenCalled()
  })

  it('执行成功返回 done 并释放租约', async () => {
    expect(await consumeTask(entry, 'w1')).toBe('done')

    expect(queue.acquireLease).toHaveBeenCalledWith(20, 'w1')
    expect(chatService.runConversation).toHaveBeenCalledWith(7, 1, 20, expect.anything())
    expect(queue.releaseLease).toHaveBeenCalledWith(20, 'w1')
    expect(queue.addDeadTask).not.toHaveBeenCalled()
    expect(queue.addRunTask).not.toHaveBeenCalled()
  })

  it('超时中断不重试也不进死信', async () => {
    vi.mocked(chatService.runConversation).mockResolvedValue({ ok: false, reason: 'timeout' })

    expect(await consumeTask(entry, 'w1')).toBe('done')
    expect(queue.addRunTask).not.toHaveBeenCalled()
    expect(queue.addDeadTask).not.toHaveBeenCalled()
  })

  it('失败未达上限时重置状态并重新入队', async () => {
    vi.mocked(chatService.runConversation).mockResolvedValue({
      ok: false,
      reason: 'error',
      error: new Error('模型抖动'),
    })

    expect(await consumeTask(entry, 'w1')).toBe('retry')
    expect(chatMessageStore.markStreaming).toHaveBeenCalledWith(20)
    expect(queue.addRunTask).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: 20, userId: 7, sessionId: 1, attempts: 1 }),
    )
    expect(queue.addDeadTask).not.toHaveBeenCalled()
    expect(queue.releaseLease).toHaveBeenCalledWith(20, 'w1')
  })

  it('失败达到上限时进死信并结束', async () => {
    vi.mocked(chatService.runConversation).mockResolvedValue({
      ok: false,
      reason: 'error',
      error: new Error('模型抖动'),
    })
    const retried = { ...entry, task: { ...entry.task, attempts: 1 } }

    expect(await consumeTask(retried, 'w1')).toBe('done')
    expect(queue.addDeadTask).toHaveBeenCalledWith(retried.task, 'max-attempts')
    expect(queue.addRunTask).not.toHaveBeenCalled()
  })

  it('执行抛错时仍释放租约', async () => {
    vi.mocked(chatService.runConversation).mockRejectedValue(new Error('意外错误'))

    await expect(consumeTask(entry, 'w1')).rejects.toThrow('意外错误')
    expect(queue.releaseLease).toHaveBeenCalledWith(20, 'w1')
  })

  it('按租约 TTL 的三分之一节流续期', async () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    try {
      vi.mocked(chatService.runConversation).mockImplementation((async (
        _userId: number,
        _sessionId: number,
        _messageId: number,
        options?: { onProgress?: () => void },
      ) => {
        // 首次进度仅记时间，未到续期窗口不调用
        options?.onProgress?.()
        // 越过 TTL/3（30 秒）后再触发一次
        nowSpy.mockReturnValue(1_000_000 + 31_000)
        options?.onProgress?.()
        return { ok: true }
      }) as never)

      await consumeTask(entry, 'w1')
    } finally {
      nowSpy.mockRestore()
    }

    expect(queue.renewLease).toHaveBeenCalledTimes(1)
    expect(queue.renewLease).toHaveBeenCalledWith(20, 'w1')
  })
})
