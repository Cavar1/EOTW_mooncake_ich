/** 管理端路由汇总：认证、管理员、文档、令牌管理四个子路由 */
import { Router } from 'express'
import { adminAdminsRouter } from './admins.js'
import { adminAuthRouter } from './auth.js'
import { adminDocsRouter } from './docs.js'
import { adminTokensRouter } from './tokens.js'

export const adminRouter = Router()

adminRouter.use('/auth', adminAuthRouter)
adminRouter.use('/admins', adminAdminsRouter)
adminRouter.use('/docs', adminDocsRouter)
adminRouter.use('/tokens', adminTokensRouter)
