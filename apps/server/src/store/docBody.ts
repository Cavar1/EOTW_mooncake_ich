/** cake_doc_body 表的数据访问接口（文档正文，出口统一 camelCase） */
import type { RowDataPacket } from 'mysql2'
import { execute, queryRow, queryRows, type TxHelpers } from './db.js'

/** 文档正文业务对象 */
export interface DocBodyEntity {
  docId: number
  docBody: string
  updateTime: Date
}

/** 内部：正文查询行 */
interface DocBodyRow extends RowDataPacket, DocBodyEntity {}

/** 基础查询 */
const DOC_BODY_SELECT =
  'SELECT doc_id AS docId, doc_body AS docBody, update_time AS updateTime FROM cake_doc_body'

/** 传入事务句柄时复用该连接，否则走连接池 */
function runner(tx?: TxHelpers): TxHelpers {
  return tx ?? { queryRows, queryRow, execute }
}

/** 按文档主键查正文，未命中返回 null */
export async function findByDocId(docId: number, tx?: TxHelpers): Promise<DocBodyEntity | null> {
  return runner(tx).queryRow<DocBodyRow>(`${DOC_BODY_SELECT} WHERE doc_id = ?`, [docId])
}

/** 新增正文（docId 由 cake_doc 分配后显式传入） */
export async function create(docId: number, docBody: string, tx?: TxHelpers): Promise<void> {
  await runner(tx).execute('INSERT INTO cake_doc_body (doc_id, doc_body) VALUES (?, ?)', [
    docId,
    docBody,
  ])
}

/** 按文档主键更新正文 */
export async function update(docId: number, docBody: string, tx?: TxHelpers): Promise<void> {
  await runner(tx).execute('UPDATE cake_doc_body SET doc_body = ? WHERE doc_id = ?', [
    docBody,
    docId,
  ])
}

/** 按文档主键删除正文 */
export async function remove(docId: number, tx?: TxHelpers): Promise<void> {
  await runner(tx).execute('DELETE FROM cake_doc_body WHERE doc_id = ?', [docId])
}
