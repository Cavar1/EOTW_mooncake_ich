/** 管理端路由汇总：认证、管理员、文档、文档分类、令牌、用户、用户令牌七个子路由 */
import { Router } from 'express'
import { adminAdminsRouter } from './admins.js'
import { adminAuthRouter } from './auth.js'
import { adminDocCategoriesRouter } from './docCategories.js'
import { adminDocsRouter } from './docs.js'
import { adminTokensRouter } from './adminTokens.js'
import { adminUsersRouter } from './users.js'
import { adminUserTokensRouter } from './userTokens.js'

export const adminRouter = Router()

adminRouter.use('/auth', adminAuthRouter)
adminRouter.use('/admins', adminAdminsRouter)
adminRouter.use('/doc-categories', adminDocCategoriesRouter)
adminRouter.use('/docs', adminDocsRouter)
adminRouter.use('/tokens', adminTokensRouter)
adminRouter.use('/users', adminUsersRouter)
adminRouter.use('/user-tokens', adminUserTokensRouter)
