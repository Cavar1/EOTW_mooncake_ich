/** 管理端路由汇总：认证、管理员、文档三个子路由 */
import { Router } from 'express'
import { adminAdminsRouter } from './admins.js'
import { adminAuthRouter } from './auth.js'
import { adminDocsRouter } from './docs.js'

export const adminRouter = Router()

adminRouter.use('/auth', adminAuthRouter)
adminRouter.use('/admins', adminAdminsRouter)
adminRouter.use('/docs', adminDocsRouter)
