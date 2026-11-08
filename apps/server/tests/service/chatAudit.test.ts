/** 影子审核 service 单元测试：mock 模型一次性完成，覆盖是/否/答非所问/异常 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/service/llm.js', () => ({
  completeOnce: vi.fn(),
}))

import * as llm from '../../src/service/llm.js'
import { BusinessError } from '../../src/service/errors.js'
import { isOnTopic } from '../../src/service/chatAudit.js'

describe('service/chatAudit', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('模型明确回答「是」时通过', async () => {
    vi.mocked(llm.completeOnce).mockResolvedValue('是')

    expect(await isOnTopic('莲蓉月饼怎么做？')).toBe(true)
  })

  it('回答带标点或空白仍按「是」通过', async () => {
    vi.mocked(llm.completeOnce).mockResolvedValue(' 是。')

    expect(await isOnTopic('中秋节有哪些习俗？')).toBe(true)
  })

  it('模型回答「否」时不通过', async () => {
    vi.mocked(llm.completeOnce).mockResolvedValue('否')

    expect(await isOnTopic('帮我写一段 Python 代码')).toBe(false)
  })

  it('答非所问时不通过', async () => {
    vi.mocked(llm.completeOnce).mockResolvedValue('这个问题我无法判断')

    expect(await isOnTopic('今天天气如何')).toBe(false)
  })

  it('模型调用异常时不通过且不抛出', async () => {
    vi.mocked(llm.completeOnce).mockRejectedValue(new Error('network'))

    expect(await isOnTopic('月饼的来历')).toBe(false)
  })

  it('系统类错误（如未配置密钥）原样上抛，不伪装成话题不符', async () => {
    vi.mocked(llm.completeOnce).mockRejectedValue(new BusinessError(500, '模型服务未配置密钥'))

    await expect(isOnTopic('月饼的来历')).rejects.toMatchObject({ code: 500 })
  })

  it('关闭思考模式并只发送系统提示与用户提问', async () => {
    vi.mocked(llm.completeOnce).mockResolvedValue('是')

    await isOnTopic('广式月饼')

    expect(llm.completeOnce).toHaveBeenCalledWith(
      expect.objectContaining({
        thinking: false,
        messages: [
          { role: 'system', content: expect.stringContaining('只输出一个字') },
          { role: 'user', content: '广式月饼' },
        ],
      }),
    )
  })
})
