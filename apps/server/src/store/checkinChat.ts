/** cake_checkin_chat 表的数据访问接口（打卡对话记录，一条助手消息只计一次） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRows } from './db.js'

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 记录一次有效对话（助手消息流式生成完毕）；重复插入静默忽略 */
export async function insertIgnore(userId: number, messageId: number): Promise<void> {
  await execute('INSERT IGNORE INTO cake_checkin_chat (user_id, message_id) VALUES (?, ?)', [
    userId,
    messageId,
  ])
}

/** 统计某用户已完成的有效对话数 */
export async function countByUser(userId: number): Promise<number> {
  const rows = await queryRows<TotalRow>(
    'SELECT COUNT(*) AS total FROM cake_checkin_chat WHERE user_id = ?',
    [userId],
  )
  return rows[0]?.total ?? 0
}

/** 管理端统计：有效对话总次数、参与用户数 */
export interface ChatTotals {
  totalChats: number
  chatUserCount: number
}

/** 内部：双值统计行 */
interface ChatTotalsRow extends RowDataPacket {
  totalChats: number
  chatUserCount: number
}

/** 管理端统计：有效对话总次数、参与用户数 */
export async function countTotals(): Promise<ChatTotals> {
  const rows = await queryRows<ChatTotalsRow>(
    `SELECT COUNT(*) AS totalChats, COUNT(DISTINCT user_id) AS chatUserCount
     FROM cake_checkin_chat`,
  )
  const row = rows[0]
  return { totalChats: row?.totalChats ?? 0, chatUserCount: row?.chatUserCount ?? 0 }
}

/** 管理端统计：按用户聚合的有效对话排行项（用户名可能为 null，用户已删除） */
export interface ChatUserStatItem {
  userId: number
  userName: string | null
  chatCount: number
  lastChatTime: Date
}

/** 管理端统计：按用户聚合排行分页结果 */
export interface ChatUserStatPage {
  list: ChatUserStatItem[]
  total: number
  page: number
  pageSize: number
}

/** 内部：按用户聚合查询行 */
interface ChatUserStatRow extends RowDataPacket, ChatUserStatItem {}

/** 管理端统计：每个用户完成的有效对话数（按次数倒序分页） */
export async function pageGroupedByUser(
  pageNo: number,
  pageSize: number,
): Promise<ChatUserStatPage> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<ChatUserStatRow>(
    `SELECT c.user_id AS userId, u.name AS userName,
       COUNT(*) AS chatCount, MAX(c.create_time) AS lastChatTime
     FROM cake_checkin_chat c
     LEFT JOIN cake_user u ON u.id = c.user_id
     GROUP BY c.user_id, u.name
     ORDER BY chatCount DESC, c.user_id
     LIMIT ? OFFSET ?`,
    [pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(DISTINCT user_id) AS total FROM cake_checkin_chat',
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 管理端统计：某用户有效对话明细项 */
export interface ChatRecordItem {
  messageId: number
  chatTime: Date
}

/** 内部：有效对话明细查询行 */
interface ChatRecordRow extends RowDataPacket, ChatRecordItem {}

/** 管理端统计：某用户完成的有效对话明细（按完成时间倒序分页） */
export async function pageByUser(
  userId: number,
  pageNo: number,
  pageSize: number,
): Promise<{ list: ChatRecordItem[]; total: number; page: number; pageSize: number }> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<ChatRecordRow>(
    `SELECT message_id AS messageId, create_time AS chatTime
     FROM cake_checkin_chat
     WHERE user_id = ?
     ORDER BY create_time DESC, id DESC
     LIMIT ? OFFSET ?`,
    [userId, pageSize, offset],
  )
  const totals = await queryRows<TotalRow>(
    'SELECT COUNT(*) AS total FROM cake_checkin_chat WHERE user_id = ?',
    [userId],
  )
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}
