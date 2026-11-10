/** 前台文档浏览业务逻辑：分类列表、文档分页（可按分类筛选）、文档属性与正文（读走缓存）、关键词搜索（正文只给节选） */
import * as docCategoryStore from '../store/docCategory.js'
import type { DocCategoryEntity } from '../store/docCategory.js'
import * as docBodyStore from '../store/docBody.js'
import * as docStore from '../store/doc.js'
import type { DocEntity } from '../store/doc.js'
import { cacheGet, cacheKeys, cacheSet } from '../store/redis.js'
import { BusinessError } from './errors.js'

/** 前台文档属性（无正文，不含创建/更新时间与人员字段） */
export interface WebDocSummary {
  id: number
  docTitle: string
  docCategoryId: number
  docReference: string
  docReferenceLink: string
}

/** 前台文档正文 */
export interface WebDocBody {
  docId: number
  docBody: string
}

/** 前台文档分页结果 */
export interface WebDocPage {
  list: WebDocSummary[]
  total: number
  page: number
  pageSize: number
}

/** 裁剪为前台形状 */
function toSummary(doc: DocEntity): WebDocSummary {
  return {
    id: doc.id,
    docTitle: doc.docTitle,
    docCategoryId: doc.docCategoryId,
    docReference: doc.docReference,
    docReferenceLink: doc.docReferenceLink,
  }
}

/** 分类列表（分类量小且稳定，一次取全并缓存） */
export async function listCategories(): Promise<DocCategoryEntity[]> {
  const key = cacheKeys.docCategories
  const cached = await cacheGet<DocCategoryEntity[]>(key)
  if (cached) {
    return cached
  }
  const list = await docCategoryStore.list()
  await cacheSet(key, list)
  return list
}

/** 分页读文档，categoryId 可选（不传查全部，不校验分类存在性） */
export async function pageDocs(
  pageNo: number,
  pageSize: number,
  categoryId?: number,
): Promise<WebDocPage> {
  const key = cacheKeys.webDocPage(categoryId, pageNo, pageSize)
  const cached = await cacheGet<WebDocPage>(key)
  if (cached) {
    return cached
  }
  const page = await docStore.page(pageNo, pageSize, categoryId)
  const result: WebDocPage = {
    list: page.list.map(toSummary),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
  }
  await cacheSet(key, result)
  return result
}

/** 读文档属性，未命中抛 404 */
export async function getDoc(id: number): Promise<WebDocSummary> {
  const key = cacheKeys.webDocSummary(id)
  const cached = await cacheGet<WebDocSummary>(key)
  if (cached) {
    return cached
  }
  const doc = await docStore.findById(id)
  if (!doc) {
    throw new BusinessError(404, '文档不存在')
  }
  const summary = toSummary(doc)
  await cacheSet(key, summary)
  return summary
}

/** 读文档正文，文档或正文缺失均抛 404 */
export async function getDocBody(id: number): Promise<WebDocBody> {
  const key = cacheKeys.webDocBody(id)
  const cached = await cacheGet<WebDocBody>(key)
  if (cached) {
    return cached
  }
  const doc = await docStore.findById(id)
  if (!doc) {
    throw new BusinessError(404, '文档不存在')
  }
  const body = await docBodyStore.findByDocId(id)
  if (!body) {
    throw new BusinessError(404, '文档不存在')
  }
  const result: WebDocBody = { docId: body.docId, docBody: body.docBody }
  await cacheSet(key, result)
  return result
}

/** 搜索结果数量上限 */
const SEARCH_LIMIT = 20
/** 搜索关键词长度上限（字符） */
const SEARCH_KEYWORD_MAX = 50
/** 节选：命中处前置 / 后置字符数，标题命中但正文未命中时的开头长度 */
const EXCERPT_BEFORE = 40
const EXCERPT_AFTER = 60
const EXCERPT_HEAD = 100

/** 前台搜索命中（正文只给节选） */
export interface WebDocSearchHit {
  id: number
  docTitle: string
  docCategoryId: number
  excerpt: string
}

/** 剥离 Markdown 标记为纯文本（简单正则，不追求完整解析） */
function stripMarkdown(body: string): string {
  return body
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[*_~`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 生成正文节选：不区分大小写定位关键词，截取命中处前后片段并按需补省略号 */
function makeExcerpt(body: string, keyword: string): string {
  const text = stripMarkdown(body)
  const index = text.toLowerCase().indexOf(keyword.toLowerCase())
  if (index < 0) {
    return text.length > EXCERPT_HEAD ? `${text.slice(0, EXCERPT_HEAD)}…` : text
  }
  const start = Math.max(0, index - EXCERPT_BEFORE)
  const end = Math.min(text.length, index + keyword.length + EXCERPT_AFTER)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

/** 关键词搜索文档，标题命中优先、正文相关度其次；返回标题、分类与正文节选 */
export async function searchDocs(keyword: string): Promise<WebDocSearchHit[]> {
  const trimmed = keyword.trim()
  if (!trimmed) {
    throw new BusinessError(400, '关键词不能为空')
  }
  if (trimmed.length > SEARCH_KEYWORD_MAX) {
    throw new BusinessError(400, '关键词最长 50 个字符')
  }
  const hits = await docStore.searchByKeyword(trimmed, SEARCH_LIMIT)
  return hits.map((hit) => ({
    id: hit.id,
    docTitle: hit.docTitle,
    docCategoryId: hit.docCategoryId,
    excerpt: makeExcerpt(hit.docBody, trimmed),
  }))
}
