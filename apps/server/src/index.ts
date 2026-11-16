/** 服务入口：创建应用并开始监听端口（对话生成由独立的 worker 进程消费） */
import { createApp } from './app.js'
import { env } from './config/env.js'

function bootstrap(): void {
  createApp().listen(env.port, () => {
    console.log(`[server] 已启动：http://localhost:${env.port}（${env.nodeEnv}）`)
  })
}

bootstrap()
