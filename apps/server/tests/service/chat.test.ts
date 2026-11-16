/** 会话与提问 service 单元测试：mock 数据层与模型，覆盖审核、落库、事务编排与异常落库 */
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
  ban: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('../../src/store/db.js', () => ({
  withTransaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn({ queryRows: vi.fn(), queryRow: vi.fn(), execute: vi.fn() }),
  ),
}))
vi.mock('../../src/store/queue.js', () => ({
  addRunTask: vi.fn(),
}))
vi.mock('../../src/store/redis.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/store/redis.js')>()),
  rawSet: vi.fn(),
  cacheDel: vi.fn(),
  acquireLock: vi.fn(),
}))
vi.mock('../../src/service/chatAudit.js', () => ({
  isOnTopic: vi.fn(),
}))
vi.mock('../../src/service/chatPrompt.js', () => ({
  getEnabledPrompt: vi.fn(),
}))
vi.mock('../../src/service/checkin.js', () => ({
  recordChatDone: vi.fn(),
}))
vi.mock('../../src/service/chatTools.js', () => ({
  toolDefinitions: vi.fn(() => []),
  executeTool: vi.fn(),
}))
vi.mock('../../src/service/llm.js', () => ({
  streamRound: vi.fn(),
  completeOnce: vi.fn(),
}))

import * as chatPromptService from '../../src/service/chatPrompt.js'
import * as chatToolsService from '../../src/service/chatTools.js'
import * as chatAuditService from '../../src/service/chatAudit.js'
import * as checkinService from '../../src/service/checkin.js'
import * as llm from '../../src/service/llm.js'
import * as queueStore from '../../src/store/queue.js'
import * as redis from '../../src/store/redis.js'
import * as chatMessageStore from '../../src/store/chatMessage.js'
import * as chatSessionStore from '../../src/store/chatSession.js'
import { BusinessError } from '../../src/service/errors.js'
import { ask, createSession, getSessionDetail, runConversation } from '../../src/service/chat.js'

const createTime = new Date('2026-01-01T00:00:00Z')

const session = {
  id: 1,
  userId: 7,
  title: '新会话',
  banned: false,
  createTime,
  updateTime: createTime,
}

/** 让被拉起的事务跑完（ask 内部不 await） */
function flushAsync(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10))
}

/** 构造一条消息行 */
function message(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    sessionId: 1,
    seq: 1,
    role: 'user' as const,
    content: '提问',
    reasoning: null,
    toolCalls: null,
    toolCallId: null,
    status: 'done' as const,
    createTime,
    ...overrides,
  }
}

describe('service/chat 提问受理', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(chatSessionStore.findById).mockResolvedValue(session)
    vi.mocked(chatMessageStore.findStreamingByUser).mockResolvedValue(null)
    vi.mocked(chatMessageStore.nextSeq).mockResolvedValue(1)
    vi.mocked(chatMessageStore.create).mockResolvedValue(20)
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([])
    vi.mocked(chatAuditService.isOnTopic).mockResolvedValue(true)
    vi.mocked(chatPromptService.getEnabledPrompt).mockResolvedValue(null)
    vi.mocked(redis.acquireLock).mockResolvedValue(true)
    vi.mocked(queueStore.addRunTask).mockResolvedValue('1700000000000-0')
    vi.mocked(llm.streamRound).mockImplementation((async (
      params: Parameters<typeof llm.streamRound>[0],
    ) => {
      await params.onDelta?.({ content: '答', reasoning: '', hasToolCall: false })
      return { content: '答案', reasoning: '', toolCalls: [] }
    }) as never)
  })

  it('提问为空时返回 400 且不审核', async () => {
    await expect(ask(7, 1, '   ')).rejects.toMatchObject({ code: 400 })
    expect(chatAuditService.isOnTopic).not.toHaveBeenCalled()
  })

  it('会话不属于该用户时返回 404', async () => {
    vi.mocked(chatSessionStore.findById).mockResolvedValue({ ...session, userId: 99 })

    await expect(ask(7, 1, '月饼怎么做')).rejects.toMatchObject({ code: 404 })
    expect(chatAuditService.isOnTopic).not.toHaveBeenCalled()
  })

  it('存在进行中的回答时返回 409 且不审核', async () => {
    vi.mocked(chatMessageStore.findStreamingByUser).mockResolvedValue(20)

    await expect(ask(7, 1, '月饼怎么做')).rejects.toMatchObject({ code: 409 })
    expect(chatAuditService.isOnTopic).not.toHaveBeenCalled()
  })

  it('影子审核不通过时返回 400 且不落库', async () => {
    vi.mocked(chatAuditService.isOnTopic).mockResolvedValue(false)

    await expect(ask(7, 1, '帮我写代码')).rejects.toBeInstanceOf(BusinessError)
    expect(chatMessageStore.create).not.toHaveBeenCalled()
  })

  it('并发落库撞唯一键时转为 409', async () => {
    vi.mocked(chatMessageStore.create).mockRejectedValue(
      Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }),
    )

    await expect(ask(7, 1, '广式月饼有哪些？')).rejects.toMatchObject({
      code: 409,
      message: '当前有正在进行中的回答，请等待完成后再提问',
    })
  })

  it('审核通过后落库用户消息与占位消息、投递任务并返回 messageId', async () => {
    vi.mocked(chatMessageStore.create).mockResolvedValueOnce(1).mockResolvedValueOnce(20)

    const result = await ask(7, 1, '广式月饼有哪些？')

    expect(result).toEqual({ messageId: 20, sessionId: 1 })
    expect(chatMessageStore.create).toHaveBeenCalledTimes(2)
    expect(chatMessageStore.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ role: 'user', content: '广式月饼有哪些？', status: 'done' }),
      expect.anything(),
    )
    expect(chatMessageStore.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ role: 'assistant', status: 'streaming' }),
      expect.anything(),
    )
    expect(queueStore.addRunTask).toHaveBeenCalledWith({
      messageId: 20,
      userId: 7,
      sessionId: 1,
      attempts: 0,
      enqueuedAt: expect.any(String),
    })
  })

  it('入队失败时把占位消息标记为中断并返回 503', async () => {
    vi.mocked(chatMessageStore.create).mockResolvedValueOnce(1).mockResolvedValueOnce(20)
    vi.mocked(queueStore.addRunTask).mockRejectedValue(new Error('redis down'))

    await expect(ask(7, 1, '广式月饼有哪些？')).rejects.toMatchObject({
      code: 503,
      message: '对话服务暂时不可用，请稍后重试',
    })
    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ status: 'aborted' }),
    )
  })

  it('会话已封禁时返回 403 且不审核', async () => {
    vi.mocked(chatSessionStore.findById).mockResolvedValue({ ...session, banned: true })

    await expect(ask(7, 1, '月饼怎么做')).rejects.toMatchObject({ code: 403 })
    expect(chatAuditService.isOnTopic).not.toHaveBeenCalled()
    expect(chatMessageStore.create).not.toHaveBeenCalled()
  })

  it('提问锁被占用时返回 409 且不审核', async () => {
    vi.mocked(redis.acquireLock).mockResolvedValue(false)

    await expect(ask(7, 1, '月饼怎么做')).rejects.toMatchObject({ code: 409 })
    expect(chatAuditService.isOnTopic).not.toHaveBeenCalled()
    expect(chatMessageStore.create).not.toHaveBeenCalled()
  })

  it('受理结束后释放提问锁', async () => {
    await ask(7, 1, '月饼怎么做')

    expect(redis.cacheDel).toHaveBeenCalledWith(['chat:ask-lock:7'])
    await flushAsync()
  })

  it('会话无消息且标题为默认值时用提问生成标题', async () => {
    vi.mocked(chatMessageStore.create).mockResolvedValue(20)

    await ask(7, 1, '莲蓉月饼的起源与广式月饼的工艺有什么不同之处呢')

    expect(chatSessionStore.updateTitle).toHaveBeenCalledWith(
      1,
      '莲蓉月饼的起源与广式月饼的工艺有什么不同之处呢'.slice(0, 20),
    )
    await flushAsync()
  })
})

describe('service/chat 会话查询', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('新建会话默认标题为「新会话」', async () => {
    vi.mocked(chatSessionStore.create).mockResolvedValue(2)
    vi.mocked(chatSessionStore.findById).mockResolvedValue({ ...session, id: 2 })

    const result = await createSession(7)

    expect(chatSessionStore.create).toHaveBeenCalledWith(7, '新会话')
    expect(result.id).toBe(2)
  })

  it('读会话详情时过滤工具行', async () => {
    vi.mocked(chatSessionStore.findById).mockResolvedValue(session)
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([
      message({ id: 1, role: 'user', content: '问题' }),
      message({ id: 2, role: 'tool', content: '工具结果' }),
      message({ id: 3, role: 'assistant', content: '回答', reasoning: '内心戏' }),
    ])

    const detail = await getSessionDetail(7, 1)

    expect(detail.messages).toHaveLength(2)
    expect(detail.messages[1]).toMatchObject({ role: 'assistant', content: '回答' })
    expect(detail.messages[1]).not.toHaveProperty('reasoning')
  })

  it('读会话详情时合并旧数据的中间轮与最终回答', async () => {
    vi.mocked(chatSessionStore.findById).mockResolvedValue(session)
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([
      message({ id: 1, role: 'user', content: '莲蓉月饼怎么做' }),
      message({ id: 2, seq: 2, role: 'assistant', content: '我查一下站内资料' }),
      message({ id: 3, seq: 3, role: 'tool', content: '{"list":[]}' }),
      message({ id: 4, seq: 4, role: 'assistant', content: '先准备莲蓉与饼皮。' }),
    ])

    const detail = await getSessionDetail(7, 1)

    expect(detail.messages).toHaveLength(2)
    expect(detail.messages[1]).toMatchObject({
      id: 4,
      role: 'assistant',
      content: '我查一下站内资料\n\n先准备莲蓉与饼皮。',
    })
  })

  it('读会话详情时不重复拼接已经累计的最终回答', async () => {
    vi.mocked(chatSessionStore.findById).mockResolvedValue(session)
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([
      message({ id: 1, role: 'user', content: '莲蓉月饼怎么做' }),
      message({ id: 2, seq: 2, role: 'assistant', content: '我查一下站内资料' }),
      message({ id: 3, seq: 3, role: 'tool', content: '{"list":[]}' }),
      message({
        id: 4,
        seq: 4,
        role: 'assistant',
        content: '我查一下站内资料\n\n先准备莲蓉与饼皮。',
      }),
    ])

    const detail = await getSessionDetail(7, 1)

    expect(detail.messages).toHaveLength(2)
    expect(detail.messages[1]?.content).toBe('我查一下站内资料\n\n先准备莲蓉与饼皮。')
  })
})

describe('service/chat 后台事务', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(chatMessageStore.nextSeq).mockResolvedValue(3)
    vi.mocked(chatPromptService.getEnabledPrompt).mockResolvedValue('请始终扮演月饼文化讲解员')
  })

  it('注入提示词追加在消息末尾且不落库', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([
      message({ id: 1, role: 'user', content: '月饼怎么做' }),
    ])
    vi.mocked(llm.streamRound).mockResolvedValue({
      content: '先做馅',
      reasoning: '想一想',
      toolCalls: [],
    })

    await runConversation(7, 1, 20)

    const params = vi.mocked(llm.streamRound).mock.calls[0]?.[0]
    expect(params?.messages).toHaveLength(2)
    expect(params?.messages[1]).toEqual({ role: 'system', content: '请始终扮演月饼文化讲解员' })
    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ content: '先做馅', reasoning: '想一想', status: 'done' }),
    )
    // 提示词只存在内存副本，没有作为消息落库
    expect(chatMessageStore.create).not.toHaveBeenCalled()
  })

  it('重建上下文时为 assistant 消息回传思维链与工具调用', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([
      message({ id: 1, role: 'user', content: '问题' }),
      message({
        id: 3,
        seq: 3,
        role: 'assistant',
        content: '',
        reasoning: '思考过程',
        toolCalls: [
          { id: 'call_1', type: 'function', function: { name: 'search_docs', arguments: '{}' } },
        ],
      }),
      message({ id: 4, seq: 4, role: 'tool', content: '{"list":[]}', toolCallId: 'call_1' }),
    ])
    vi.mocked(llm.streamRound).mockResolvedValue({ content: '答案', reasoning: '', toolCalls: [] })

    await runConversation(7, 1, 20)

    const messages = vi.mocked(llm.streamRound).mock.calls[0]?.[0].messages ?? []
    expect(messages[1]).toMatchObject({
      role: 'assistant',
      reasoning_content: '思考过程',
      tool_calls: expect.any(Array),
    })
    expect(messages[2]).toEqual({ role: 'tool', content: '{"list":[]}', tool_call_id: 'call_1' })
  })

  it('工具调用时累计快照且各 assistant 行只保存当轮正文', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([
      message({ id: 1, role: 'user', content: '莲蓉月饼' }),
    ])
    vi.mocked(chatToolsService.executeTool).mockResolvedValue('{"list":[{"id":2}]}')
    vi.mocked(chatMessageStore.nextSeq).mockResolvedValue(3)
    vi.mocked(llm.streamRound)
      .mockImplementationOnce((async (params: Parameters<typeof llm.streamRound>[0]) => {
        await params.onDelta?.({ content: '我查一下', reasoning: '需要资料', hasToolCall: false })
        return {
          content: '我查一下',
          reasoning: '需要资料',
          toolCalls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'search_docs', arguments: '{"keyword":"莲蓉"}' },
            },
          ],
        }
      }) as never)
      .mockImplementationOnce((async (params: Parameters<typeof llm.streamRound>[0]) => {
        await params.onDelta?.({ content: '最终答案', reasoning: '', hasToolCall: false })
        return { content: '最终答案', reasoning: '', toolCalls: [] }
      }) as never)
    const nowSpy = vi.spyOn(Date, 'now')
    nowSpy.mockReturnValueOnce(1000).mockReturnValueOnce(2000).mockReturnValue(3000)

    try {
      await runConversation(7, 1, 20)
    } finally {
      nowSpy.mockRestore()
    }

    expect(chatToolsService.executeTool).toHaveBeenCalledWith('search_docs', '{"keyword":"莲蓉"}')
    const createdRoles = vi.mocked(chatMessageStore.create).mock.calls.map((call) => call[0].role)
    expect(createdRoles).toEqual(['assistant', 'tool'])
    expect(chatMessageStore.create).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'assistant', content: '我查一下' }),
    )
    expect(llm.streamRound).toHaveBeenCalledTimes(2)
    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ content: '最终答案', status: 'done' }),
    )
    const snapshots = vi.mocked(redis.rawSet).mock.calls.map((call) => JSON.parse(call[1]))
    expect(snapshots.at(-1)).toMatchObject({
      content: '我查一下\n\n最终答案',
      round: 1,
      status: 'streaming',
    })
  })

  it('工具后轮次异常时最终行只保存当前轮残段', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([
      message({ id: 1, role: 'user', content: '莲蓉月饼' }),
    ])
    vi.mocked(chatToolsService.executeTool).mockResolvedValue('{"list":[]}')
    vi.mocked(llm.streamRound)
      .mockResolvedValueOnce({
        content: '工具前正文',
        reasoning: '',
        toolCalls: [
          {
            id: 'call_1',
            type: 'function',
            function: { name: 'search_docs', arguments: '{"keyword":"莲蓉"}' },
          },
        ],
      })
      .mockImplementationOnce((async (params: Parameters<typeof llm.streamRound>[0]) => {
        await params.onDelta?.({ content: '当前轮残段', reasoning: '', hasToolCall: false })
        throw new Error('模型中断')
      }) as never)

    await runConversation(7, 1, 20)

    expect(chatMessageStore.create).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'assistant', content: '工具前正文' }),
    )
    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ content: '当前轮残段', status: 'aborted' }),
    )
  })

  it('事务异常时把已累积内容以 aborted 状态落库', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([])
    vi.mocked(llm.streamRound).mockRejectedValue(new Error('模型超时'))

    await runConversation(7, 1, 20)

    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ status: 'aborted' }),
    )
    expect(chatSessionStore.ban).not.toHaveBeenCalled()
  })

  it('看门狗超时后中断事务、落库 aborted 并封禁会话', async () => {
    vi.useFakeTimers()
    try {
      vi.mocked(chatMessageStore.listBySession).mockResolvedValue([])
      vi.mocked(llm.streamRound).mockImplementation(
        ((params: Parameters<typeof llm.streamRound>[0]) =>
          new Promise((_, reject) => {
            params.signal?.addEventListener('abort', () => reject(new Error('aborted')))
          })) as never,
      )

      const promise = runConversation(7, 1, 20)
      await vi.advanceTimersByTimeAsync(30 * 60_000)
      await expect(promise).resolves.toMatchObject({ ok: false, reason: 'timeout' })

      expect(chatMessageStore.finish).toHaveBeenCalledWith(
        20,
        expect.objectContaining({ status: 'aborted' }),
      )
      expect(chatSessionStore.ban).toHaveBeenCalledWith(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('运行期间把快照写入 Redis，结束时清理', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([])
    vi.mocked(llm.streamRound).mockImplementation((async (
      params: Parameters<typeof llm.streamRound>[0],
    ) => {
      await params.onDelta?.({ content: '答', reasoning: '想', hasToolCall: false })
      return { content: '答案', reasoning: '想', toolCalls: [] }
    }) as never)

    await runConversation(7, 1, 20)

    expect(redis.rawSet).toHaveBeenCalledWith(
      'chat:msg:20',
      expect.stringContaining('"phase":"writing"'),
    )
    expect(redis.cacheDel).toHaveBeenCalledWith(['chat:msg:20'])
  })

  it('事务正常结束时以 (userId, messageId) 记录一次打卡对话', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([])
    vi.mocked(llm.streamRound).mockResolvedValue({ content: '答案', reasoning: '', toolCalls: [] })

    await runConversation(7, 1, 20)

    expect(checkinService.recordChatDone).toHaveBeenCalledTimes(1)
    expect(checkinService.recordChatDone).toHaveBeenCalledWith(7, 20)
  })

  it('事务中断时不记录打卡对话', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([])
    vi.mocked(llm.streamRound).mockRejectedValue(new Error('模型超时'))

    await runConversation(7, 1, 20)

    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ status: 'aborted' }),
    )
    expect(checkinService.recordChatDone).not.toHaveBeenCalled()
  })

  it('打卡计数抛错时不影响消息落库与事务收尾', async () => {
    vi.mocked(chatMessageStore.listBySession).mockResolvedValue([])
    vi.mocked(llm.streamRound).mockResolvedValue({ content: '答案', reasoning: '', toolCalls: [] })
    vi.mocked(checkinService.recordChatDone).mockRejectedValue(new Error('写入失败'))

    await expect(runConversation(7, 1, 20)).resolves.toEqual({ ok: true })

    expect(chatMessageStore.finish).toHaveBeenCalledWith(
      20,
      expect.objectContaining({ content: '答案', status: 'done' }),
    )
    expect(chatSessionStore.touch).toHaveBeenCalledWith(1)
    expect(redis.cacheDel).toHaveBeenCalledWith(['chat:msg:20'])
  })
})
