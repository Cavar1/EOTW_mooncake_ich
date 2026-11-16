/** 对话生成 worker 入口：多消费者并发领取队列任务、回收崩溃遗留任务并优雅退出 */
import { env } from './config/env.js'
import { consumeTask } from './service/chatQueue.js'
import * as queue from './store/queue.js'
import type { ChatQueueEntry } from './store/queue.js'

/** 退出时等待在跑任务的最长时间 */
const SHUTDOWN_GRACE_MS = 30_000

/** 回收 pending 条目的轮询间隔 */
const CLAIM_INTERVAL_MS = 30_000

/** 是否已收到退出信号 */
let stopping = false

/** 退出信号到达时唤醒主流程 */
let resolveStop: (() => void) | null = null

/** 睡眠 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 分片睡眠，退出信号到达后尽快结束 */
async function sleepInterruptible(ms: number): Promise<void> {
  let remaining = ms
  while (remaining > 0 && !stopping) {
    const wait = Math.min(1000, remaining)
    await sleep(wait)
    remaining -= wait
  }
}

/** 处理单个条目：skip 保留在 pending，其余统一 ACK */
async function handle(entry: ChatQueueEntry): Promise<void> {
  try {
    const result = await consumeTask(entry, env.chat.queue.consumer)
    if (result !== 'skip') {
      await queue.ackTask(entry.id)
    }
  } catch (err) {
    // 不 ACK：留在 PEL，由 XAUTOCLAIM 回收后重新判定
    console.error('[worker] 任务处理异常：', err)
  }
}

/** 领取新任务的循环；每个循环占一个并发槽位 */
async function readLoop(slot: number): Promise<void> {
  while (!stopping) {
    try {
      const entries = await queue.readTasks(1, env.chat.queue.blockMs)
      for (const entry of entries) {
        await handle(entry)
      }
    } catch (err) {
      console.error(`[worker] 读取任务失败（槽位 ${slot}）：`, err)
      await sleepInterruptible(1000)
    }
  }
}

/** 回收崩溃实例遗留的 pending 条目 */
async function claimLoop(): Promise<void> {
  while (!stopping) {
    try {
      const entries = await queue.claimStaleTasks(
        env.chat.queue.claimIdleMs,
        env.chat.queue.concurrency,
      )
      for (const entry of entries) {
        await handle(entry)
      }
    } catch (err) {
      console.error('[worker] 回收 pending 任务失败：', err)
    }
    if (stopping) {
      return
    }
    await sleepInterruptible(CLAIM_INTERVAL_MS)
  }
}

/** 收到退出信号后停止领取 */
function requestStop(signal: string): void {
  if (stopping) {
    return
  }
  stopping = true
  console.log(`[worker] 收到 ${signal}，停止领取新任务`)
  resolveStop?.()
}

/** 启动：探活 → 建组 → 起并发循环 → 等待退出信号 */
async function bootstrap(): Promise<void> {
  // 队列是硬依赖：连不上直接失败，由编排系统重试
  await queue.pingQueue()
  await queue.ensureGroup()

  const slots = Math.max(1, env.chat.queue.concurrency)
  console.log(
    `[worker] 已启动：${env.chat.queue.consumer}（队列 ${env.chat.queue.key}，并发 ${slots}）`,
  )

  const loops: Promise<void>[] = Array.from({ length: slots }, (_, index) => readLoop(index))
  loops.push(claimLoop())

  const stopped = new Promise<void>((resolve) => {
    resolveStop = resolve
  })
  await stopped

  // 在跑任务最多再等 SHUTDOWN_GRACE_MS，超时则放弃（未 ACK 的条目会被回收）
  await Promise.race([Promise.all(loops), sleep(SHUTDOWN_GRACE_MS)])
  await queue.closeQueue()
  console.log('[worker] 已退出')
}

process.on('SIGINT', () => requestStop('SIGINT'))
process.on('SIGTERM', () => requestStop('SIGTERM'))

void bootstrap().catch((err: unknown) => {
  console.error('[worker] 启动失败：', err)
  process.exit(1)
})
