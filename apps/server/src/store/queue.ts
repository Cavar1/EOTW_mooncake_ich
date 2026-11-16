/** 对话生成任务队列：Redis Stream 生产/消费组读写与执行租约（硬依赖，失败即抛错不降级） */
import { createClient, type RedisClientType } from 'redis'
import { env } from '../config/env.js'

/** 队列任务：交给 worker 执行一次生成所需的最小上下文 */
export interface ChatRunTask {
  messageId: number
  userId: number
  sessionId: number
  /** 已尝试次数，首次入队为 0 */
  attempts: number
  /** 入队时间（ISO 字符串，仅用于排查） */
  enqueuedAt: string
}

/** 已读出但尚未 ACK 的队列条目 */
export interface ChatQueueEntry {
  /** Stream 条目 ID，ACK 时使用 */
  id: string
  task: ChatRunTask
}

/** 单例客户端；阻塞读独占连接，故不复用 store/redis.ts 的缓存连接 */
let client: RedisClientType | null = null

/** 正在进行的连接流程，避免并发重复建连 */
let connecting: Promise<RedisClientType> | null = null

/** 建连参数：断线有限退避重连，超过上限交给上层重启 */
function createQueueClient(): RedisClientType {
  const created = createClient({
    socket: {
      host: env.redis.host,
      port: env.redis.port,
      connectTimeout: 2000,
      reconnectStrategy: (retries) => (retries > 10 ? false : Math.min(200 * 2 ** retries, 3000)),
    },
    password: env.redis.password || undefined,
    database: env.redis.db,
  })
  created.on('error', (err: Error) => {
    console.error('[queue] Redis 连接错误：', err.message)
  })
  return created
}

/** 取得已连接的客户端；建连失败直接抛出，不做降级 */
async function getClient(): Promise<RedisClientType> {
  if (client?.isReady) {
    return client
  }
  if (connecting) {
    return connecting
  }
  const created = createQueueClient()
  connecting = created
    .connect()
    .then((connected) => {
      client = connected
      return connected
    })
    .catch((err: unknown) => {
      client = null
      try {
        created.destroy()
      } catch {
        // 销毁失败无需处理
      }
      throw err
    })
    .finally(() => {
      connecting = null
    })
  return connecting
}

/** 任务转 Stream 字段（值一律字符串） */
function toFields(task: ChatRunTask): Record<string, string> {
  return {
    messageId: String(task.messageId),
    userId: String(task.userId),
    sessionId: String(task.sessionId),
    attempts: String(task.attempts),
    enqueuedAt: task.enqueuedAt,
  }
}

/** 把 RESP3 的 Map 或 RESP2 的对象统一成字符串字典 */
function toRecord(raw: unknown): Record<string, string> {
  const record: Record<string, string> = {}
  if (raw instanceof Map) {
    for (const [key, value] of raw) {
      record[String(key)] = String(value)
    }
    return record
  }
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      record[key] = String(value)
    }
  }
  return record
}

/** Stream 字段还原任务；缺主键字段或非整数视为脏数据返回 null */
function parseTask(fields: Record<string, string>): ChatRunTask | null {
  if (!fields.messageId || !fields.userId || !fields.sessionId) {
    return null
  }
  const messageId = Number(fields.messageId)
  const userId = Number(fields.userId)
  const sessionId = Number(fields.sessionId)
  if (!Number.isInteger(messageId) || !Number.isInteger(userId) || !Number.isInteger(sessionId)) {
    return null
  }
  const attempts = Number(fields.attempts)
  return {
    messageId,
    userId,
    sessionId,
    attempts: Number.isInteger(attempts) && attempts > 0 ? attempts : 0,
    enqueuedAt: fields.enqueuedAt ?? '',
  }
}

/** 入队一个生成任务，返回 Stream 条目 ID */
export async function addRunTask(task: ChatRunTask): Promise<string> {
  const redis = await getClient()
  const id = await redis.xAdd(env.chat.queue.key, '*', toFields(task), {
    TRIM: {
      strategy: 'MAXLEN',
      strategyModifier: '~',
      threshold: env.chat.queue.streamMaxLen,
    },
  })
  return String(id)
}

/** 写入死信流（保留现场，附失败原因与时间） */
export async function addDeadTask(task: ChatRunTask, reason: string): Promise<void> {
  const redis = await getClient()
  await redis.xAdd(
    env.chat.queue.deadKey,
    '*',
    { ...toFields(task), reason, failedAt: new Date().toISOString() },
    {
      TRIM: {
        strategy: 'MAXLEN',
        strategyModifier: '~',
        threshold: env.chat.queue.deadMaxLen,
      },
    },
  )
}

/** 以本消费者身份领取新条目；超时无新消息返回空数组 */
export async function readTasks(count: number, blockMs: number): Promise<ChatQueueEntry[]> {
  const redis = await getClient()
  const reply = await redis.xReadGroup(
    env.chat.queue.group,
    env.chat.queue.consumer,
    { key: env.chat.queue.key, id: '>' },
    { COUNT: count, BLOCK: blockMs },
  )
  if (!reply) {
    return []
  }
  const entries: ChatQueueEntry[] = []
  for (const stream of reply) {
    for (const message of stream.messages) {
      const task = parseTask(toRecord(message.message))
      if (task) {
        entries.push({ id: message.id, task })
      }
    }
  }
  return entries
}

/** 确认条目已处理（成功、放弃或转重试都需 ACK，重试以新条目体现） */
export async function ackTask(id: string): Promise<void> {
  const redis = await getClient()
  await redis.xAck(env.chat.queue.key, env.chat.queue.group, id)
}

/** 回收空闲超过 minIdleMs 的 pending 条目（崩溃实例遗留的任务） */
export async function claimStaleTasks(minIdleMs: number, count: number): Promise<ChatQueueEntry[]> {
  const redis = await getClient()
  const reply = await redis.xAutoClaim(
    env.chat.queue.key,
    env.chat.queue.group,
    env.chat.queue.consumer,
    minIdleMs,
    '0-0',
    { COUNT: count },
  )
  const entries: ChatQueueEntry[] = []
  for (const message of reply.messages) {
    if (!message) {
      continue
    }
    const task = parseTask(toRecord(message.message))
    if (task) {
      entries.push({ id: message.id, task })
    }
  }
  return entries
}

/** 确保消费者组存在；从 0 起消费，避免 worker 首次启动前积压的任务被跳过 */
export async function ensureGroup(): Promise<void> {
  const redis = await getClient()
  try {
    await redis.xGroupCreate(env.chat.queue.key, env.chat.queue.group, '0', { MKSTREAM: true })
  } catch (err) {
    // 组已存在不是错误
    if (!String((err as Error | null)?.message ?? '').includes('BUSYGROUP')) {
      throw err
    }
  }
}

/** 启动探活：队列不可用时抛出，由 worker 决定退出 */
export async function pingQueue(): Promise<void> {
  const redis = await getClient()
  await redis.ping()
}

/** 租约 key：保证同一条消息只被一个 worker 执行 */
function leaseKey(messageId: number): string {
  return `chat:run:lease:${messageId}`
}

/** 抢占执行租约；已被他人持有返回 false */
export async function acquireLease(messageId: number, workerId: string): Promise<boolean> {
  const redis = await getClient()
  const result = await redis.set(leaseKey(messageId), workerId, {
    condition: 'NX',
    expiration: { type: 'EX', value: env.chat.queue.leaseTtlSec },
  })
  return result === 'OK'
}

/** 续期：仅当仍持有该租约时延长 TTL，返回是否续期成功 */
export async function renewLease(messageId: number, workerId: string): Promise<boolean> {
  const redis = await getClient()
  const current = await redis.get(leaseKey(messageId))
  if (current !== workerId) {
    return false
  }
  await redis.expire(leaseKey(messageId), env.chat.queue.leaseTtlSec)
  return true
}

/** 释放租约：仅删除自己持有的那把 */
export async function releaseLease(messageId: number, workerId: string): Promise<void> {
  const redis = await getClient()
  const current = await redis.get(leaseKey(messageId))
  if (current !== workerId) {
    return
  }
  await redis.del(leaseKey(messageId))
}

/** 关闭连接（worker 优雅退出与测试重置用） */
export async function closeQueue(): Promise<void> {
  const current = client
  client = null
  connecting = null
  if (!current) {
    return
  }
  try {
    await current.close()
  } catch {
    current.destroy()
  }
}
