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
