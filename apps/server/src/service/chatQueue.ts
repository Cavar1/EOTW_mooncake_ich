/** 生成任务消费编排：状态判重、残留检测、执行租约与重试/死信决策 */
import { env } from '../config/env.js'
import * as chatMessageStore from '../store/chatMessage.js'
import type { ChatMessageEntity } from '../store/chatMessage.js'
import * as chatSessionStore from '../store/chatSession.js'
import * as queue from '../store/queue.js'
import type { ChatQueueEntry } from '../store/queue.js'
import { runConversation } from './chat.js'

/** 单条任务的处理结论：done 已闭环、retry 已重新入队、skip 需保留在 pending 等回收 */
export type TaskResult = 'done' | 'retry' | 'skip'

/** 把消息标记为中断，保留已有正文与思维链 */
async function abortMessage(message: ChatMessageEntity): Promise<void> {
  await chatMessageStore.finish(message.id, {
    content: message.content,
    reasoning: message.reasoning,
    toolCalls: message.toolCalls,
    status: 'aborted',
  })
}

/**
 * 处理一条队列任务。判定顺序即幂等规则：
 * 非 streaming → 丢弃；会话失效 → 中断；有残留中间行 → 中断并入死信；
 * 租约被他人占用 → 留在 pending 等回收；执行失败 → 未达上限重投，达上限进死信。
 */
export async function consumeTask(entry: ChatQueueEntry, workerId: string): Promise<TaskResult> {
  const { task } = entry

  const message = await chatMessageStore.findById(task.messageId)
  if (!message || message.status !== 'streaming') {
    return 'done'
  }

  const session = await chatSessionStore.findById(message.sessionId)
  if (!session || session.banned) {
    await abortMessage(message)
    return 'done'
  }

  // 上次执行已写入中间行：重跑会重复落库，直接放弃并保留现场
  const residual = await chatMessageStore.countIntermediateAfter(
    message.sessionId,
    message.seq,
    message.id,
  )
  if (residual > 0) {
    await abortMessage(message)
    await queue.addDeadTask(task, 'residual')
    return 'done'
  }

  if (!(await queue.acquireLease(task.messageId, workerId))) {
    // 不 ACK：留在 PEL，等执有者完成或崩溃后由 XAUTOCLAIM 回收重判
    return 'skip'
  }

  let lastRenew = Date.now()
  try {
    const outcome = await runConversation(task.userId, message.sessionId, task.messageId, {
      onProgress: () => {
        // 每 TTL 三分之一续一次，回调本身已由 500ms 的 flush 节流
        if (Date.now() - lastRenew < (env.chat.queue.leaseTtlSec * 1000) / 3) {
          return
        }
        lastRenew = Date.now()
        void queue.renewLease(task.messageId, workerId).catch((err: unknown) => {
          console.error('[chatQueue] 续期执行租约失败：', err)
        })
      },
    })

    // 超时已封禁会话，不再重试
    if (outcome.ok || outcome.reason === 'timeout') {
      return 'done'
    }

    const attempts = task.attempts + 1
    if (attempts >= env.chat.queue.maxAttempts) {
      await queue.addDeadTask(task, 'max-attempts')
      return 'done'
    }
    // 重投前把状态改回 streaming，保持「在队列中 ⇔ streaming」
    await chatMessageStore.markStreaming(task.messageId)
    await queue.addRunTask({ ...task, attempts, enqueuedAt: new Date().toISOString() })
    return 'retry'
  } finally {
    await queue.releaseLease(task.messageId, workerId).catch((err: unknown) => {
      console.error('[chatQueue] 释放执行租约失败：', err)
    })
  }
}
