/** 前台文档分类路由：分类列表 */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { DocCategoryEntity } from '../store/docCategory.js'
import * as webDocService from '../service/webDoc.js'

export const docCategoriesRouter = Router()

/** 列出全部分类 */
docCategoriesRouter.get('/', async (_req, res, next) => {
  try {
    const data: DocCategoryEntity[] = await webDocService.listCategories()
    const body: ApiResponse<DocCategoryEntity[]> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
