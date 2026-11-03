/** 管理端文档管理路由：分页、详情、增改删（统一要求管理员令牌） */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { DocPage } from '../../store/doc.js'
import { currentAdmin, requireAdmin } from '../../middlewares/admin-auth.js'
import * as docService from '../../service/doc.js'
import {
  optionalPositiveInt,
  optionalString,
  parseId,
  parsePageQuery,
  requirePositiveInt,
  requireString,
} from '../params.js'

export const adminDocsRouter = Router()

adminDocsRouter.use(requireAdmin)

/** 分页读文档 */
adminDocsRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const data: DocPage = await docService.pageDocs(page, pageSize)
    const body: ApiResponse<DocPage> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 新增文档 */
adminDocsRouter.post('/', async (req, res, next) => {
  try {
    const docTitle = requireString(req.body, 'doc_title', '文档标题')
    const docCategoryId = requirePositiveInt(req.body, 'doc_category_id', '分类ID')
    const docReference = requireString(req.body, 'doc_reference', '参考来源')
    const docReferenceLink = requireString(req.body, 'doc_reference_link', '参考来源链接')
    const docBody = requireString(req.body, 'doc_body', '文档正文')
    const data = await docService.createDoc(
      { docTitle, docCategoryId, docReference, docReferenceLink, docBody },
      currentAdmin(res).admin.id,
    )
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读一个文档（含正文） */
adminDocsRouter.get('/:id', async (req, res, next) => {
  try {
    const data = await docService.getDocDetail(parseId(req))
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 修改文档 */
adminDocsRouter.put('/:id', async (req, res, next) => {
  try {
    const id = parseId(req)
    const docTitle = optionalString(req.body, 'doc_title', '文档标题')
    const docCategoryId = optionalPositiveInt(req.body, 'doc_category_id', '分类ID')
    const docReference = optionalString(req.body, 'doc_reference', '参考来源')
    const docReferenceLink = optionalString(req.body, 'doc_reference_link', '参考来源链接')
    const docBody = optionalString(req.body, 'doc_body', '文档正文')
    const data = await docService.updateDoc(
      id,
      { docTitle, docCategoryId, docReference, docReferenceLink, docBody },
      currentAdmin(res).admin.id,
    )
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 删除文档 */
adminDocsRouter.delete('/:id', async (req, res, next) => {
  try {
    await docService.deleteDoc(parseId(req))
    const body: ApiResponse<null> = { code: 0, message: 'ok', data: null }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
