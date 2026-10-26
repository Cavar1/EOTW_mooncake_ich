/** 路由汇总：所有业务路由统一挂载到 /api 前缀下 */
import type { Express } from 'express'
import { healthRouter } from './health.js'

export function registerRoutes(app: Express): void {
  app.use('/api', healthRouter)
}
