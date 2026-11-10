/** 对话工具：站内资料按 id 查正文、按关键词检索（只返回基础信息与相关度） */
import { env } from '../config/env.js'
import * as docBodyStore from '../store/docBody.js'
import * as docStore from '../store/doc.js'
import type { LlmToolDefinition } from './llm.js'

/** 工具执行入参（由模型给出的 JSON 参数） */
type ToolArgs = Record<string, unknown>

/** 单个工具 */
export interface ChatTool {
  definition: LlmToolDefinition
  execute(args: ToolArgs): Promise<string>
}

/** 工具执行结果统一序列化为 JSON 字符串（作为 tool 消息内容回传给模型） */
function toJson(value: unknown): string {
  return JSON.stringify(value)
}

/** 按 id 查询站内文章正文 */
const getDocBodyTool: ChatTool = {
  definition: {
    type: 'function',
    function: {
      name: 'get_doc_body',
      description:
        '按文章 id 查询本站资料的完整正文。只有拿到关键词搜索结果的 id 或已知 id 时才使用。',
      parameters: {
        type: 'object',
        properties: {
          docId: { type: 'integer', description: '文章 id' },
        },
        required: ['docId'],
      },
    },
  },
  async execute(args) {
    const raw = args.docId
    const docId = typeof raw === 'string' ? Number(raw) : raw
    if (typeof docId !== 'number' || !Number.isInteger(docId) || docId <= 0) {
      return toJson({ error: 'docId 必须为正整数' })
    }
    const doc = await docStore.findById(docId)
    const body = await docBodyStore.findByDocId(docId)
    if (!doc || !body) {
      return toJson({ error: '文章不存在' })
    }
    return toJson({ id: doc.id, title: doc.docTitle, body: body.docBody })
  },
}

/** 按关键词检索站内文章（不返回正文） */
const searchDocsTool: ChatTool = {
  definition: {
    type: 'function',
    function: {
      name: 'search_docs',
      description:
        '按关键词检索本站月饼与中秋主题的资料。返回各文章的 id、标题、分类、参考来源与正文相关度，不含正文；需要正文时再用 get_doc_body 按 id 查询。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '搜索关键词，如「莲蓉」「五仁」「广式月饼」' },
        },
        required: ['keyword'],
      },
    },
  },
  async execute(args) {
    const keyword = typeof args.keyword === 'string' ? args.keyword.trim() : ''
    if (!keyword) {
      return toJson({ error: 'keyword 不能为空' })
    }
    const list = await docStore.searchByKeyword(keyword, env.chat.searchTopN)
    // 工具只回基础信息与相关度，不下发完整正文
    return toJson({
      keyword,
      total: list.length,
      list: list.map(({ docBody: _docBody, ...hit }) => hit),
    })
  },
}

/** 工具注册表 */
const registry: ChatTool[] = [getDocBodyTool, searchDocsTool]

/** 模型可见的工具定义列表 */
export function toolDefinitions(): LlmToolDefinition[] {
  return registry.map((tool) => tool.definition)
}

/** 按名称执行工具；未知工具返回错误 JSON（不抛错，交给模型自行处理） */
export async function executeTool(name: string, argsJson: string): Promise<string> {
  const tool = registry.find((item) => item.definition.function.name === name)
  if (!tool) {
    return toJson({ error: `未知工具：${name}` })
  }
  let args: ToolArgs = {}
  if (argsJson.trim()) {
    try {
      args = JSON.parse(argsJson) as ToolArgs
    } catch {
      return toJson({ error: '工具参数不是合法 JSON' })
    }
  }
  try {
    return await tool.execute(args)
  } catch (err) {
    return toJson({ error: `工具执行失败：${(err as Error | undefined)?.message ?? String(err)}` })
  }
}
