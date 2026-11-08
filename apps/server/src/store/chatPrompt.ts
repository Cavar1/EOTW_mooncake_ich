/** cake_chat_prompt 表的数据访问接口（对话注入提示词，出口统一 camelCase） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows, withTransaction } from './db.js'

/** 提示词业务对象 */
export interface ChatPromptEntity {
  id: number
  promptContent: string
  enabled: boolean
  createTime: Date
  creatorId: number
  updateTime: Date
  updaterId: number
}

/** 提示词分页结果 */
export interface ChatPromptPage {
  list: ChatPromptEntity[]
  total: number
  page: number
  pageSize: number
}

/** 内部：提示词查询行（tinyint 由驱动转 boolean） */
interface ChatPromptRow extends RowDataPacket, ChatPromptEntity {}

/** 内部：COUNT 行 */
interface TotalRow extends RowDataPacket {
  total: number
}

/** 基础查询 */
const PROMPT_SELECT = `SELECT id, prompt_content AS promptContent, enabled, create_time AS createTime,
  creator_id AS creatorId, update_time AS updateTime, updater_id AS updaterId
  FROM cake_chat_prompt`

/** 分页查询提示词（按 id 倒序） */
export async function page(pageNo: number, pageSize: number): Promise<ChatPromptPage> {
  const offset = (pageNo - 1) * pageSize
  const list = await queryRows<ChatPromptRow>(
    `${PROMPT_SELECT} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [pageSize, offset],
  )
  const totals = await queryRows<TotalRow>('SELECT COUNT(*) AS total FROM cake_chat_prompt')
  return { list, total: totals[0]?.total ?? 0, page: pageNo, pageSize }
}

/** 按主键查提示词，未命中返回 null */
export async function findById(id: number): Promise<ChatPromptEntity | null> {
  return queryRow<ChatPromptRow>(`${PROMPT_SELECT} WHERE id = ?`, [id])
}

/** 取启用中的提示词；无启用项或多条启用时取 id 最大者，未命中返回 null */
export async function findEnabled(): Promise<ChatPromptEntity | null> {
  return queryRow<ChatPromptRow>(`${PROMPT_SELECT} WHERE enabled = 1 ORDER BY id DESC LIMIT 1`)
}

/** 新增提示词（默认不启用），返回自增主键 */
export async function create(promptContent: string, adminId: number): Promise<number> {
  const result = await execute(
    'INSERT INTO cake_chat_prompt (prompt_content, creator_id, updater_id) VALUES (?, ?, ?)',
    [promptContent, adminId, adminId],
  )
  return result.insertId
}

/** 修改提示词内容（更新者取当前管理员） */
export async function update(id: number, promptContent: string, adminId: number): Promise<void> {
  await execute('UPDATE cake_chat_prompt SET prompt_content = ?, updater_id = ? WHERE id = ?', [
    promptContent,
    adminId,
    id,
  ])
}

/** 启用指定提示词（事务内互斥清除其它启用项） */
export async function enable(id: number, adminId: number): Promise<void> {
  await withTransaction(async (tx) => {
    await tx.execute('UPDATE cake_chat_prompt SET enabled = 0 WHERE enabled = 1 AND id <> ?', [id])
    await tx.execute('UPDATE cake_chat_prompt SET enabled = 1, updater_id = ? WHERE id = ?', [
      adminId,
      id,
    ])
  })
}

/** 取消当前启用项 */
export async function disableAll(adminId: number): Promise<void> {
  await execute('UPDATE cake_chat_prompt SET enabled = 0, updater_id = ? WHERE enabled = 1', [
    adminId,
  ])
}

/** 按主键删除提示词 */
export async function remove(id: number): Promise<void> {
  await execute('DELETE FROM cake_chat_prompt WHERE id = ?', [id])
}
