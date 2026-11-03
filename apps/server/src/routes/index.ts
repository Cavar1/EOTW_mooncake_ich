/** 路由汇总：所有业务路由统一挂载到 /api 前缀下 */
import type { Express } from 'express'
import { adminRouter } from './admin/index.js'
import { authRouter } from './auth.js'
import { docCategoriesRouter } from './docCategories.js'
import { docsRouter } from './docs.js'
import { healthRouter } from './health.js'

export function registerRoutes(app: Express): void {
  app.use('/api', healthRouter)
  app.use('/api/auth', authRouter)
  app.use('/api/doc-categories', docCategoriesRouter)
  app.use('/api/docs', docsRouter)
  app.use('/api/admin', adminRouter)
}
