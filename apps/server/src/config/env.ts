/** 环境变量读取与默认值（全局唯一的配置出口） */
import 'dotenv/config'

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  db: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '1234',
    database: process.env.DB_NAME ?? 'mooncake_ich',
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD ?? '',
    db: Number(process.env.REDIS_DB ?? 0),
    cacheTtl: Number(process.env.REDIS_CACHE_TTL ?? 600),
  },
  auth: {
    adminTokenTtl: Number(process.env.ADMIN_TOKEN_TTL ?? 604800),
    userTokenTtl: Number(process.env.USER_TOKEN_TTL ?? 604800),
  },
  llm: {
    baseUrl: process.env.LLM_BASE_URL ?? 'https://api.deepseek.com',
    apiKey: process.env.LLM_API_KEY ?? '',
    model: process.env.LLM_MODEL ?? 'deepseek-flash',
    shadowModel: process.env.LLM_SHADOW_MODEL ?? 'deepseek-flash',
    reasoningEffort: process.env.LLM_REASONING_EFFORT ?? 'high',
  },
  chat: {
    redisFlushMs: Number(process.env.CHAT_REDIS_FLUSH_MS ?? 500),
    searchTopN: Number(process.env.CHAT_SEARCH_TOP_N ?? 5),
    /** 单条回答最长活跃时长，超时中断事务并封禁会话 */
    maxStreamingMs: Number(process.env.CHAT_MAX_STREAMING_MS ?? 30 * 60_000),
    /** 用户级提问锁 TTL（秒），覆盖受理期（审核 + 落库） */
    askLockTtlSec: Number(process.env.CHAT_ASK_LOCK_TTL_SEC ?? 60),
  },
}
