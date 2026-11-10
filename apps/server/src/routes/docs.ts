/** 前台文档路由：分页列表（可按分类筛选）、关键词搜索、文档属性、文档正文 */
import { Router } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import type { WebDocPage } from '../service/webDoc.js'
import * as webDocService from '../service/webDoc.js'
import { optionalPositiveIntQuery, parseId, parsePageQuery } from './params.js'

export const docsRouter = Router()

/** 分页读文档，categoryId 可选 */
docsRouter.get('/', async (req, res, next) => {
  try {
    const { page, pageSize } = parsePageQuery(req)
    const categoryId = optionalPositiveIntQuery(req, 'categoryId', '分类ID')
    const data: WebDocPage = await webDocService.pageDocs(page, pageSize, categoryId)
    const body: ApiResponse<WebDocPage> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 关键词搜索文档（挂在 /:id 之前，避免 search 被当成 id 解析） */
docsRouter.get('/search', async (req, res, next) => {
  try {
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword : ''
    const data = await webDocService.searchDocs(keyword)
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读一个文档的属性 */
docsRouter.get('/:id', async (req, res, next) => {
  try {
    const data = await webDocService.getDoc(parseId(req))
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 读一个文档的正文 */
docsRouter.get('/:id/body', async (req, res, next) => {
  try {
    const data = await webDocService.getDocBody(parseId(req))
    const body: ApiResponse<typeof data> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
