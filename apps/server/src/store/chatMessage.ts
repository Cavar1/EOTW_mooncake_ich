/** cake_chat_message 表的数据访问接口（对话消息，出口统一 camelCase） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows, type TxHelpers } from './db.js'

/** 消息角色 */
export type ChatRole = 'user' | 'assistant' | 'tool'

/** 消息状态（仅 assistant 有意义） */
export type ChatMessageStatus = 'streaming' | 'done' | 'aborted'

/** 消息阶段（思考中 / 查资料中 / 生成中） */
export type ChatPhase = 'thinking' | 'tool' | 'writing'

/** 模型发起的单个工具调用（落库形状） */
export interface ChatToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

/** 消息业务对象 */
export interface ChatMessageEntity {
  id: number
  sessionId: number
  seq: number
  role: ChatRole
  content: string
  reasoning: string | null
  toolCalls: ChatToolCall[] | null
  toolCallId: string | null
  status: ChatMessageStatus
  createTime: Date
}

/** 内部：消息查询行（tool_calls 由驱动反序列化为对象） */
interface ChatMessageRow extends RowDataPacket, ChatMessageEntity {}

/** 内部：序号行 */
interface SeqRow extends RowDataPacket {
  maxSeq: number | null
}

/** 内部：STREAMING 行 */
interface StreamingRow extends RowDataPacket {
  id: number
}

/** 内部：COUNT 行 */
interface CountRow extends RowDataPacket {
  total: number
}

/** 基础查询 */
const MESSAGE_SELECT = `SELECT id, session_id AS sessionId, seq, role, content,
  reasoning, tool_calls AS toolCalls, tool_call_id AS toolCallId, status,
  create_time AS createTime FROM cake_chat_message`

/** 取会话内消息全量（按序号升序，重建上下文用） */
export async function listBySession(sessionId: number): Promise<ChatMessageEntity[]> {
  return queryRows<ChatMessageRow>(`${MESSAGE_SELECT} WHERE session_id = ? ORDER BY seq ASC`, [
    sessionId,
  ])
}

/** 按主键查消息，未命中返回 null */
export async function findById(id: number): Promise<ChatMessageEntity | null> {
  return queryRow<ChatMessageRow>(`${MESSAGE_SELECT} WHERE id = ?`, [id])
}

/** 取会话下一可用序号（无消息时为 1） */
export async function nextSeq(sessionId: number, tx?: TxHelpers): Promise<number> {
  const runner = tx ?? { queryRows, queryRow, execute }
  const rows = await runner.queryRows<SeqRow>(
    'SELECT MAX(seq) AS maxSeq FROM cake_chat_message WHERE session_id = ?',
    [sessionId],
  )
  return (rows[0]?.maxSeq ?? 0) + 1
}

/** 新增消息，返回自增主键 */
export async function create(
  input: {
    sessionId: number
    seq: number
    role: ChatRole
    content: string
    reasoning?: string | null
    toolCalls?: ChatToolCall[] | null
    toolCallId?: string | null
    status?: ChatMessageStatus
  },
  tx?: TxHelpers,
): Promise<number> {
  const runner = tx ?? { queryRows, queryRow, execute }
  const result = await runner.execute(
    `INSERT INTO cake_chat_message (session_id, seq, role, content, reasoning, tool_calls,
      tool_call_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.sessionId,
      input.seq,
      input.role,
      input.content,
      input.reasoning ?? null,
      input.toolCalls ? JSON.stringify(input.toolCalls) : null,
      input.toolCallId ?? null,
      input.status ?? 'done',
    ],
  )
  return result.insertId
}

/** 事务结束后更新 assistant 消息（正文、思维链、工具调用、状态；seq 可重排到末尾） */
export async function finish(
  id: number,
  input: {
    content: string
    reasoning: string | null
    toolCalls: ChatToolCall[] | null
    status: ChatMessageStatus
    seq?: number
  },
): Promise<void> {
  const sets = ['content = ?', 'reasoning = ?', 'tool_calls = ?', 'status = ?']
  const params: unknown[] = [
    input.content,
    input.reasoning,
    input.toolCalls ? JSON.stringify(input.toolCalls) : null,
    input.status,
  ]
  if (input.seq !== undefined) {
    sets.push('seq = ?')
    params.push(input.seq)
  }
  params.push(id)
  await execute(`UPDATE cake_chat_message SET ${sets.join(', ')} WHERE id = ?`, params as never)
}

/** 把消息状态改回 streaming：任务重投前重置，保持「在队列中 ⇔ streaming」的状态机 */
export async function markStreaming(id: number): Promise<void> {
  await execute("UPDATE cake_chat_message SET status = 'streaming' WHERE id = ?", [id])
}

/** 统计占位消息之后已落库的 assistant/tool 行数：用于判断上次执行是否留下副作用 */
export async function countIntermediateAfter(
  sessionId: number,
  seq: number,
  excludeId: number,
): Promise<number> {
  const row = await queryRow<CountRow>(
    `SELECT COUNT(*) AS total FROM cake_chat_message
      WHERE session_id = ? AND seq > ? AND id <> ? AND role IN ('assistant', 'tool')`,
    [sessionId, seq, excludeId],
  )
  return row?.total ?? 0
}

/** 查某用户是否存在进行中的消息（单事务判定用） */
export async function findStreamingByUser(userId: number): Promise<number | null> {
  const row = await queryRow<StreamingRow>(
    `SELECT m.id FROM cake_chat_message m JOIN cake_chat_session s ON s.id = m.session_id
      WHERE s.user_id = ? AND m.status = 'streaming' LIMIT 1`,
    [userId],
  )
  return row?.id ?? null
}

/** 按会话删除全部消息 */
export async function removeBySession(sessionId: number, tx?: TxHelpers): Promise<void> {
  const runner = tx ?? { queryRows, queryRow, execute }
  await runner.execute('DELETE FROM cake_chat_message WHERE session_id = ?', [sessionId])
}
