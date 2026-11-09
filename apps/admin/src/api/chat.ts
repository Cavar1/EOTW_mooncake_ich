/** 管理端对话接口：注入提示词维护，以及会话记录分页、详情与删除 */
import { request } from './http'
import type { PageResult } from './types'

/** 注入提示词 */
export interface ChatPrompt {
  id: number
  promptContent: string
  enabled: boolean
  createTime: string
  creatorId: number
  updateTime: string
  updaterId: number
}

/** 管理端会话（带所属用户） */
export interface ChatSession {
  id: number
  userId: number
  title: string
  /** 是否已封禁（对话超时终止） */
  banned: boolean
  createTime: string
  updateTime: string
}

/** 消息角色：用户提问 / 助手回答 / 工具返回 */
export type ChatMessageRole = 'user' | 'assistant' | 'tool'

/** 消息状态：生成中 / 完成 / 中断 */
export type ChatMessageStatus = 'streaming' | 'done' | 'aborted'

/** 管理端视角的消息（含思维链与工具调用全过程） */
export interface AdminChatMessage {
  id: number
  sessionId: number
  seq: number
  role: ChatMessageRole
  content: string
  reasoning: string | null
  toolCalls: unknown | null
  toolCallId: string | null
  status: ChatMessageStatus
  createTime: string
}

/** 会话详情（会话信息 + 全部消息） */
export interface ChatSessionDetail {
  session: ChatSession
  messages: AdminChatMessage[]
}

/** 分页读提示词 */
export async function listPrompts(page: number, pageSize: number): Promise<PageResult<ChatPrompt>> {
  const res = await request<PageResult<ChatPrompt>>('/admin/chat/prompts', {
    query: { page, pageSize },
  })
  return res.data
}

/** 新增提示词（默认不启用） */
export async function createPrompt(promptContent: string): Promise<ChatPrompt> {
  const res = await request<ChatPrompt>('/admin/chat/prompts', {
    method: 'POST',
    body: JSON.stringify({ prompt_content: promptContent }),
  })
  return res.data
}

/** 修改提示词内容 */
export async function updatePrompt(id: number, promptContent: string): Promise<ChatPrompt> {
  const res = await request<ChatPrompt>(`/admin/chat/prompts/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ prompt_content: promptContent }),
  })
  return res.data
}

/** 启用指定提示词（互斥，全表至多一条启用） */
export async function enablePrompt(id: number): Promise<ChatPrompt> {
  const res = await request<ChatPrompt>(`/admin/chat/prompts/${id}/enable`, { method: 'PUT' })
  return res.data
}

/** 停用当前启用项 */
export async function disablePrompt(): Promise<void> {
  await request<null>('/admin/chat/prompts/disable', { method: 'PUT' })
}

/** 删除提示词（启用中的会被后端拒绝） */
export async function deletePrompt(id: number): Promise<void> {
  await request<null>(`/admin/chat/prompts/${id}`, { method: 'DELETE' })
}

/** 分页读会话记录，可按 userId 筛选 */
export async function listSessions(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<PageResult<ChatSession>> {
  const res = await request<PageResult<ChatSession>>('/admin/chat/sessions', {
    query: { page, pageSize, userId },
  })
  return res.data
}

/** 读会话详情（含全部消息、思维链与工具调用） */
export async function getSessionDetail(id: number): Promise<ChatSessionDetail> {
  const res = await request<ChatSessionDetail>(`/admin/chat/sessions/${id}`)
  return res.data
}

/** 软删除会话（消息与有效对话统计保留） */
export async function deleteSession(id: number): Promise<void> {
  await request<null>(`/admin/chat/sessions/${id}`, { method: 'DELETE' })
}
