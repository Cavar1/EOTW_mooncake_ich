/** MySQL 连接池与参数化查询辅助 */
import type { ExecuteValues, ResultSetHeader, RowDataPacket } from 'mysql2'
import { createPool, type Pool } from 'mysql2/promise'
import { env } from '../config/env.js'

/** 全局唯一连接池，连接信息来自 config/env */
export const pool: Pool = createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  connectionLimit: 10,
})

/** 参数化查询多行 */
export async function queryRows<T extends RowDataPacket>(
  sql: string,
  params: ExecuteValues[] = [],
): Promise<T[]> {
  const [rows] = await pool.execute<T[]>(sql, params)
  return rows
}

/** 参数化查询单行，未命中返回 null */
export async function queryRow<T extends RowDataPacket>(
  sql: string,
  params: ExecuteValues[] = [],
): Promise<T | null> {
  const rows = await queryRows<T>(sql, params)
  return rows[0] ?? null
}

/** 执行写操作（INSERT/UPDATE/DELETE），返回结果头 */
export async function execute(sql: string, params: ExecuteValues[] = []): Promise<ResultSetHeader> {
  const [result] = await pool.execute<ResultSetHeader>(sql, params)
  return result
}

/** 事务内的查询出口（与全局版本同名同签名，但绑定同一连接） */
export interface TxHelpers {
  queryRows<T extends RowDataPacket>(sql: string, params?: ExecuteValues[]): Promise<T[]>
  queryRow<T extends RowDataPacket>(sql: string, params?: ExecuteValues[]): Promise<T | null>
  execute(sql: string, params?: ExecuteValues[]): Promise<ResultSetHeader>
}

/** 在单连接事务中执行 fn：成功提交，异常回滚并原样上抛 */
export async function withTransaction<T>(fn: (tx: TxHelpers) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection()
  const tx: TxHelpers = {
    async queryRows<R extends RowDataPacket>(
      sql: string,
      params: ExecuteValues[] = [],
    ): Promise<R[]> {
      const [rows] = await conn.execute<R[]>(sql, params)
      return rows
    },
    async queryRow<R extends RowDataPacket>(
      sql: string,
      params: ExecuteValues[] = [],
    ): Promise<R | null> {
      const [rows] = await conn.execute<R[]>(sql, params)
      return rows[0] ?? null
    },
    async execute(sql: string, params: ExecuteValues[] = []): Promise<ResultSetHeader> {
      const [result] = await conn.execute<ResultSetHeader>(sql, params)
      return result
    },
  }
  try {
    await conn.beginTransaction()
    const result = await fn(tx)
    await conn.commit()
    return result
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}
