/** 模型接入层：OpenAI 兼容客户端、流式完成（含思维链与工具调用解析）、一次性完成 */
import OpenAI from 'openai'
import { env } from '../config/env.js'
import type { ChatToolCall } from '../store/chatMessage.js'
import { BusinessError } from './errors.js'

/** 单条发给模型的对话消息（宽松类型，兼容 reasoning_content / tool_calls 等非标准字段） */
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  /** DeepSeek 约束：携带 tools 的请求需回传 assistant 的思维链，否则 400 */
  reasoning_content?: string | null
  tool_calls?: ChatToolCall[] | null
  tool_call_id?: string
}

/** 工具定义（传给模型的 function schema） */
export interface LlmToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

/** 流式增量回调入参 */
export interface LlmDelta {
  content: string
  reasoning: string
  /** 本次增量是否包含工具调用（用于前端阶段提示） */
  hasToolCall: boolean
}

/** 一轮流式完成的累积结果 */
export interface LlmRoundResult {
  content: string
  reasoning: string
  toolCalls: ChatToolCall[]
}

/** 单轮请求参数 */
export interface StreamRoundParams {
  model: string
  messages: LlmMessage[]
  tools?: LlmToolDefinition[]
  /** 是否开启思考模式（影子审核关闭） */
  thinking: boolean
  /** 增量回调，用于向 Redis 累积快照（可异步，逐个 await 保证写入顺序） */
  onDelta?: (delta: LlmDelta) => void | Promise<void>
  /** 中断信号（看门狗超时时中止流式读取） */
  signal?: AbortSignal
}

/** 一次性（非流式）请求参数 */
export interface CompleteOnceParams {
  model: string
  messages: LlmMessage[]
  thinking: boolean
  timeoutMs?: number
}

/** 单例客户端（首次使用时创建） */
let client: OpenAI | null = null

/** 取得客户端；未配置密钥时抛业务错误 */
function getClient(): OpenAI {
  if (!env.llm.apiKey) {
    throw new BusinessError(500, '模型服务未配置密钥')
  }
  if (!client) {
    client = new OpenAI({ apiKey: env.llm.apiKey, baseURL: env.llm.baseUrl })
  }
  return client
}

/** 按 DeepSeek 约定拼装请求参数（thinking 经 extra_body 传递，SDK 侧以宽松对象透传） */
function buildParams(params: StreamRoundParams, stream: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: params.model,
    messages: params.messages,
    stream,
  }
  if (params.thinking) {
    body.thinking = { type: 'enabled' }
    body.reasoning_effort = env.llm.reasoningEffort
  }
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools
    body.tool_choice = 'auto'
  }
  return body
}

/** 流式完成一轮：累积正文、思维链与工具调用分片，逐增量回调 */
export async function streamRound(params: StreamRoundParams): Promise<LlmRoundResult> {
  const openai = getClient()
  let content = ''
  let reasoning = ''
  const toolCalls: ChatToolCall[] = []

  const stream = (await openai.chat.completions.create(buildParams(params, true) as never, {
    signal: params.signal ?? null,
  })) as unknown as AsyncIterable<{
    choices: {
      delta?: {
        content?: string | null
        reasoning_content?: string | null
        tool_calls?: {
          index: number
          id?: string
          type?: 'function'
          function?: { name?: string; arguments?: string }
        }[]
      }
    }[]
  }>

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta
    if (!delta) {
      continue
    }
    const contentDelta = delta.content ?? ''
    const reasoningDelta = delta.reasoning_content ?? ''
    if (contentDelta) {
      content += contentDelta
    }
    if (reasoningDelta) {
      reasoning += reasoningDelta
    }
    for (const part of delta.tool_calls ?? []) {
      const slot = toolCalls[part.index] ?? {
        id: '',
        type: 'function' as const,
        function: { name: '', arguments: '' },
      }
      if (part.id) {
        slot.id = part.id
      }
      if (part.function?.name) {
        slot.function.name += part.function.name
      }
      if (part.function?.arguments) {
        slot.function.arguments += part.function.arguments
      }
      toolCalls[part.index] = slot
    }
    const hasToolCall = (delta.tool_calls?.length ?? 0) > 0
    if ((contentDelta || reasoningDelta || hasToolCall) && params.onDelta) {
      await params.onDelta({ content: contentDelta, reasoning: reasoningDelta, hasToolCall })
    }
  }

  return {
    content,
    reasoning,
    // 过滤稀疏数组空洞（个别 index 未出现时占位为空对象）
    toolCalls: toolCalls.filter((call) => call && call.id),
  }
}

/** 一次性完成，返回正文（失败原样抛出，由调用方决定如何降级） */
export async function completeOnce(params: CompleteOnceParams): Promise<string> {
  const openai = getClient()
  const response = await openai.chat.completions.create(
    buildParams(
      { model: params.model, messages: params.messages, thinking: params.thinking },
      false,
    ) as never,
    { signal: AbortSignal.timeout(params.timeoutMs ?? 15_000) },
  )
  const message = (response as { choices?: { message?: { content?: string | null } }[] })
    .choices?.[0]?.message
  return message?.content ?? ''
}
