/** 软删除 store 测试：用户、文档、会话仅写删除时间，不物理删除记录 */
import type { ResultSetHeader } from 'mysql2'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/db.js', () => ({
  execute: vi.fn(),
  queryRow: vi.fn(),
  queryRows: vi.fn(),
  withTransaction: vi.fn(),
}))

import { execute } from '../../src/store/db.js'
import * as chatSessionStore from '../../src/store/chatSession.js'
import * as docStore from '../../src/store/doc.js'
import * as userStore from '../../src/store/user.js'

describe('store/softDelete', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(execute).mockResolvedValue({ affectedRows: 1 } as ResultSetHeader)
  })

  it('软删除用户并保留其交互记录', async () => {
    await userStore.remove(7)

    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE cake_user SET delete_time = CURRENT_TIMESTAMP'),
      [7],
    )
  })

  it('软删除文档并保留正文与读完记录', async () => {
    await docStore.remove(8)

    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE cake_doc SET delete_time = CURRENT_TIMESTAMP'),
      [8],
    )
  })

  it('软删除会话并保留消息与有效对话记录', async () => {
    await chatSessionStore.remove(9)

    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE cake_chat_session SET delete_time = CURRENT_TIMESTAMP'),
      [9],
    )
  })
})
