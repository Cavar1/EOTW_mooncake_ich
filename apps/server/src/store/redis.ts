/** Redis 缓存读写封装：懒连接，禁用自动重连，异常一律降级为未命中/静默失败 */
import { createClient, type RedisClientType } from 'redis'
import { env } from '../config/env.js'

/** 连接失败后的冷却时间（毫秒），期间不再尝试连接，避免每个请求都卡连接超时 */
const RETRY_INTERVAL_MS = 30_000

/** 删除重试的间隔（毫秒），给瞬时故障留恢复窗口 */
const DEL_RETRY_DELAY_MS = 200

/** 单例客户端；null 表示尚未连接或已丢弃 */
let client: RedisClientType | null = null

/** 正在进行的连接流程，避免并发重复连接 */
let connecting: Promise<RedisClientType | null> | null = null

/** 冷却截止时间戳，早于该时间不再尝试连接 */
let retryAfter = 0

/** 打印降级告警 */
function warn(message: string): void {
  console.warn(`[redis] ${message}，本次降级直查数据库`)
}

/** 销毁当前客户端（不进冷却期），下次操作会重新建连 */
function dropClient(): void {
  const current = client
  client = null
  if (current) {
    try {
      current.destroy()
    } catch {
      // 销毁失败无需处理
    }
  }
}

/** 丢弃当前客户端并进入冷却期 */
function discard(cause: unknown, reason: string): void {
  warn(`${reason}：${(cause as Error | undefined)?.message ?? String(cause)}`)
  retryAfter = Date.now() + RETRY_INTERVAL_MS
  dropClient()
}

/** 建立连接；失败时进入冷却期并返回 null */
async function connect(): Promise<RedisClientType | null> {
  let created: RedisClientType | null = null
  try {
    created = createClient({
      socket: {
        host: env.redis.host,
        port: env.redis.port,
        connectTimeout: 2000,
        // 禁用内置无限重连：断线直接关闭客户端并冲掉排队命令，
        // 由 error 事件进入冷却期，期间请求降级直查数据库
        reconnectStrategy: false,
      },
      password: env.redis.password || undefined,
      database: env.redis.db,
    })
    created.on('error', (err: Error) => {
      // 建连阶段的错误由 connect() 的 catch 统一处理；这里只处理已建立连接的运行期断线
      if (client === created) {
        discard(err, '连接中断')
      }
    })
    await created.connect()
    client = created
    return created
  } catch (err) {
    warn(`连接失败：${(err as Error | undefined)?.message ?? String(err)}`)
    retryAfter = Date.now() + RETRY_INTERVAL_MS
    try {
      created?.destroy()
    } catch {
      // 销毁失败无需处理
    }
    return null
  }
}

/** 取得已连接的客户端；不可用时返回 null（不抛错） */
async function getClient(): Promise<RedisClientType | null> {
  if (client) {
    return client
  }
  if (Date.now() < retryAfter) {
    return null
  }
  if (!connecting) {
    connecting = connect()
  }
  try {
    return await connecting
  } finally {
    connecting = null
  }
}

/** 读缓存：命中返回反序列化对象，未命中或不可用返回 null */
export async function cacheGet<T>(key: string): Promise<T | null> {
  const redis = await getClient()
  if (!redis) {
    return null
  }
  try {
    const raw = await redis.get(key)
    return raw === null ? null : (JSON.parse(raw) as T)
  } catch (err) {
    discard(err, '读取失败')
    return null
  }
}

/** 写缓存（统一 TTL），失败仅告警 */
export async function cacheSet(key: string, value: unknown): Promise<void> {
  const redis = await getClient()
  if (!redis) {
    return
  }
  try {
    await redis.set(key, JSON.stringify(value), { EX: env.redis.cacheTtl })
  } catch (err) {
    discard(err, '写入失败')
  }
}

/** cacheDel 可选项 */
export interface CacheDelOptions {
  /** 失败后的重试次数（默认 0 不重试），用于登出等要求尽量删干净的场景 */
  retries?: number
}

/** 精确删除若干 key（默认失败仅告警），可选重试，次数用尽才进入冷却期 */
export async function cacheDel(keys: string[], opts: CacheDelOptions = {}): Promise<void> {
  if (keys.length === 0) {
    return
  }
  const retries = opts.retries ?? 0
  for (let attempt = 0; ; attempt++) {
    const redis = await getClient()
    if (!redis) {
      return
    }
    try {
      await redis.del(keys)
      return
    } catch (err) {
      dropClient()
      if (attempt >= retries) {
        discard(err, '删除失败')
        return
      }
      await new Promise((resolve) => setTimeout(resolve, DEL_RETRY_DELAY_MS))
    }
  }
}

/** 按通配符批量删除（SCAN 遍历，避免 KEYS 阻塞），失败仅告警 */
export async function cacheDelPattern(pattern: string): Promise<void> {
  const redis = await getClient()
  if (!redis) {
    return
  }
  try {
    for await (const keys of redis.scanIterator({ MATCH: pattern, COUNT: 100 })) {
      if (keys.length > 0) {
        await redis.del(keys)
      }
    }
  } catch (err) {
    discard(err, '批量删除失败')
  }
}

/** 抢占式加锁（SET NX EX）：抢到返回 true；Redis 不可用时按降级惯例放行并告警 */
export async function acquireLock(key: string, ttlSec: number): Promise<boolean> {
  const redis = await getClient()
  if (!redis) {
    warn('连接不可用，加锁降级为放行')
    return true
  }
  try {
    const result = await redis.set(key, '1', { NX: true, EX: ttlSec })
    return result === 'OK'
  } catch (err) {
    discard(err, '加锁失败')
    return true
  }
}

/** 读原始字符串（不做 JSON 解析）：用于对话进行中消息的快照；未命中或不可用返回 null */
export async function rawGet(key: string): Promise<string | null> {
  const redis = await getClient()
  if (!redis) {
    return null
  }
  try {
    return await redis.get(key)
  } catch (err) {
    discard(err, '读取失败')
    return null
  }
}

/** 写原始字符串（不做 JSON 序列化，TTL 取全局缓存 TTL），失败仅告警 */
export async function rawSet(key: string, value: string): Promise<void> {
  const redis = await getClient()
  if (!redis) {
    return
  }
  try {
    await redis.set(key, value, { EX: env.redis.cacheTtl })
  } catch (err) {
    discard(err, '写入失败')
  }
}

/** 业务缓存 key 构造（集中管理，避免跨文件拼写不一致） */
export const cacheKeys = {
  admin: (id: number): string => `admin:${id}`,
  adminPage: (pageNo: number, pageSize: number, name?: string): string =>
    name === undefined
      ? `admin:page:${pageNo}:${pageSize}`
      : `admin:page:${pageNo}:${pageSize}:name:${encodeURIComponent(name)}`,
  adminPagePattern: 'admin:page:*',
  adminToken: (token: string): string => `auth:admin-token:${token}`,
  docDetail: (id: number): string => `doc:detail:${id}`,
  docPage: (pageNo: number, pageSize: number): string => `doc:page:${pageNo}:${pageSize}`,
  docPagePattern: 'doc:page:*',
  docCategories: 'doc:categories',
  user: (id: number): string => `user:${id}`,
  userPage: (pageNo: number, pageSize: number, name?: string): string =>
    name === undefined
      ? `user:page:${pageNo}:${pageSize}`
      : `user:page:${pageNo}:${pageSize}:name:${encodeURIComponent(name)}`,
  userPagePattern: 'user:page:*',
  userToken: (token: string): string => `auth:user-token:${token}`,
  webDocSummary: (id: number): string => `doc:web:summary:${id}`,
  webDocBody: (id: number): string => `doc:web:body:${id}`,
  webDocPage: (categoryId: number | undefined, pageNo: number, pageSize: number): string =>
    `doc:web:page:${categoryId ?? 'all'}:${pageNo}:${pageSize}`,
  webDocPagePattern: 'doc:web:page:*',
  /** 进行中助手消息的累积快照 */
  chatStreamingMessage: (messageId: number): string => `chat:msg:${messageId}`,
  /** 用户级提问锁（受理期防并发） */
  chatAskLock: (userId: number): string => `chat:ask-lock:${userId}`,
}
