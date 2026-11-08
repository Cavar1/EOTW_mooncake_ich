/** 服务入口：清理上一进程遗留的进行中消息，创建应用并开始监听端口 */
import { createApp } from './app.js'
import { env } from './config/env.js'
import { abortAllStreaming } from './store/chatMessage.js'

/** 上一进程的后台对话事务已随退出丢失，残留 streaming 消息一律视为中断 */
async function cleanupStaleStreaming(): Promise<void> {
  try {
    const affected = await abortAllStreaming()
    if (affected > 0) {
      console.warn(`[server] 已清理 ${affected} 条中断的对话消息`)
    }
  } catch (err) {
    console.error('[server] 启动清理中断对话失败：', err)
  }
}

async function bootstrap(): Promise<void> {
  await cleanupStaleStreaming()
  createApp().listen(env.port, () => {
    console.log(`[server] 已启动：http://localhost:${env.port}（${env.nodeEnv}）`)
  })
}

void bootstrap()
