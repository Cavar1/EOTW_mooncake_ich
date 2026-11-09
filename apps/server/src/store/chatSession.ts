/** cake_chat_session 表的数据访问接口（对话会话，出口统一 camelCase） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows, type TxHelpers } from './db.js'

/** 会话业务对象 */
export interface ChatSessionEntity {
  id: number
  userId: number
  title: string
  /** 是否已封禁（对话超时终止后不可再提问） */
  banned: boolean
  createTime: Date
  updateTime: Date
}

/** 会话分页结果 */
export interface ChatSessionPage {
  list: ChatSessionEntity[]
  total: number
  page: number
  pageSize: number
}

/** 内部：会话查询行 */
interface ChatSessionRow extends RowDataPacket, ChatSessionEntity {}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 基础查询 */
const SESSION_SELECT = `SELECT id, user_id AS userId, title, banned, create_time AS createTime,
  update_time AS updateTime FROM cake_chat_session`

/** 按用户分页查未删除会话（按更新时间倒序） */
export async function pageByUser(
  userId: number,
  pageNo: number,
  pageSize: number,
): Promise<ChatSessionPage> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<ChatSessionRow>(
    `${SESSION_SELECT} WHERE user_id = ? AND delete_time IS NULL
     ORDER BY update_time DESC, id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(*) AS total FROM cake_chat_session WHERE user_id = ? AND delete_time IS NULL',
    [userId],
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 管理端分页查未删除会话（可按用户筛选，按更新时间倒序） */
export async function pageAll(
  pageNo: number,
  pageSize: number,
  userId?: number,
): Promise<ChatSessionPage> {
  const offset = (pageNo - 1) * pageSize
  if (userId === undefined) {
    const list = await queryRows<ChatSessionRow>(
      `${SESSION_SELECT} WHERE delete_time IS NULL
       ORDER BY update_time DESC, id DESC LIMIT ? OFFSET ?`,
      [pageSize, offset],
    )
    const totals = await queryRows<TotalRow>(
      'SELECT COUNT(*) AS total FROM cake_chat_session WHERE delete_time IS NULL',
    )
    return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
  }
  const list = await queryRows<ChatSessionRow>(
    `${SESSION_SELECT} WHERE user_id = ? AND delete_time IS NULL
     ORDER BY update_time DESC, id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(*) AS total FROM cake_chat_session WHERE user_id = ? AND delete_time IS NULL',
    [userId],
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查未删除会话，未命中或已删除返回 null */
export async function findById(id: number): Promise<ChatSessionEntity | null> {
  return queryRow<ChatSessionRow>(`${SESSION_SELECT} WHERE id = ? AND delete_time IS NULL`, [id])
}

/** 新增会话，返回自增主键 */
export async function create(userId: number, title: string): Promise<number> {
  const result = await execute('INSERT INTO cake_chat_session (user_id, title) VALUES (?, ?)', [
    userId,
    title,
  ])
  return result.insertId
}

/** 更新会话标题 */
export async function updateTitle(id: number, title: string, tx?: TxHelpers): Promise<void> {
  const runner = tx ?? { queryRows, queryRow, execute }
  await runner.execute('UPDATE cake_chat_session SET title = ? WHERE id = ?', [title, id])
}

/** 触碰会话更新时间 */
export async function touch(id: number, tx?: TxHelpers): Promise<void> {
  const runner = tx ?? { queryRows, queryRow, execute }
  await runner.execute(
    'UPDATE cake_chat_session SET update_time = CURRENT_TIMESTAMP WHERE id = ?',
    [id],
  )
}

/** 封禁会话（对话超时终止后不可再提问） */
export async function ban(id: number): Promise<void> {
  await execute('UPDATE cake_chat_session SET banned = 1 WHERE id = ?', [id])
}

/** 按主键软删除会话，保留消息与有效对话统计 */
export async function remove(id: number): Promise<void> {
  await execute(
    `UPDATE cake_chat_session SET delete_time = CURRENT_TIMESTAMP
     WHERE id = ? AND delete_time IS NULL`,
    [id],
  )
}
