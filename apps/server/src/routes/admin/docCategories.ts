/** 管理端文档分类路由：列表（含文档数）、单个查询、新增、改名、删除（统一要求管理员令牌） */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { DocCategoryEntity, DocCategoryWithCount } from '../../store/docCategory.js'
import { requireAdmin } from '../../middlewares/admin-auth.js'
import * as docCategoryService from '../../service/docCategory.js'
import { MAX_CATEGORY_NAME_CHARS, parseId, requireString } from '../params.js'

export const adminDocCategoriesRouter = Router()

adminDocCategoriesRouter.use(requireAdmin)

/** 列出全部分类（含各分类文档数） */
adminDocCategoriesRouter.get('/', async (_req, res, next) => {
  try {
    const data: DocCategoryWithCount[] = await docCategoryService.listCategoriesWithCount()
    const body: ApiResponse<DocCategoryWithCount[]> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读一个分类（编辑前回填） */
adminDocCategoriesRouter.get('/:id', async (req, res, next) => {
  try {
    const data: DocCategoryEntity = await docCategoryService.getCategory(parseId(req))
    const body: ApiResponse<DocCategoryEntity> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 新增分类 */
adminDocCategoriesRouter.post('/', async (req, res, next) => {
  try {
    const categoryName = requireString(req.body, 'category_name', '分类名', MAX_CATEGORY_NAME_CHARS)
    const data = await docCategoryService.createCategory(categoryName)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 重命名分类 */
adminDocCategoriesRouter.put('/:id', async (req, res, next) => {
  try {
    const id = parseId(req)
    const categoryName = requireString(req.body, 'category_name', '分类名', MAX_CATEGORY_NAME_CHARS)
    const data = await docCategoryService.renameCategory(id, categoryName)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 删除分类（仍被文档引用时返回 409） */
adminDocCategoriesRouter.delete('/:id', async (req, res, next) => {
  try {
    await docCategoryService.deleteCategory(parseId(req))
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
