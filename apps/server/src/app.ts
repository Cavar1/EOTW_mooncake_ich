/** Express 应用装配：中间件、路由与错误处理的组装入口 */
import cors from 'cors'
import express from 'express'
import { env } from './config/env.js'
import { errorHandler } from './middlewares/error-handler.js'
import { notFoundHandler } from './middlewares/not-found.js'
import { registerRoutes } from './routes/index.js'

export function createApp(): express.Express {
  const app = express()

  // 中间件 - 跨域请求
  app.use(cors({ origin: env.corsOrigins, credentials: true }))
  // 中间件 - 解析请求体json
  app.use(express.json())
  // 中间件 - 解析请求体urlencoded
  app.use(express.urlencoded({ extended: true }))

  // 路由
  registerRoutes(app)

  // 错误处理器
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
