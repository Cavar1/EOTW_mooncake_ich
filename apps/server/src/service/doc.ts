/** 文档管理业务逻辑（管理端）：分页、详情、新增、修改、删除（读走缓存，写后失效） */
import * as docStore from '../store/doc.js'
import type { DocDetail, DocEntity, DocPage } from '../store/doc.js'
import * as docCategoryStore from '../store/docCategory.js'
import { cacheDel, cacheDelPattern, cacheGet, cacheKeys, cacheSet } from '../store/redis.js'
import { BusinessError } from './errors.js'

/** 新增文档入参（不含创建/更新者，由鉴权后的管理员补齐） */
export interface DocCreateParams {
  docTitle: string
  docCategoryId: number
  docReference: string
  docReferenceLink: string
  docBody: string
}

/** 修改文档入参（不含更新者，由鉴权后的管理员补齐） */
export interface DocUpdateParams {
  docTitle?: string
  docCategoryId?: number
  docReference?: string
  docReferenceLink?: string
  docBody?: string
}

/** 分页查询文档（管理端形状，优先缓存） */
export async function pageDocs(pageNo: number, pageSize: number): Promise<DocPage> {
  const key = cacheKeys.docPage(pageNo, pageSize)
  const cached = await cacheGet<DocPage>(key)
  if (cached) {
    return cached
  }
  const page = await docStore.page(pageNo, pageSize)
  await cacheSet(key, page)
  return page
}

/** 读文档详情（含正文，优先缓存），未命中抛 404 */
export async function getDocDetail(id: number): Promise<DocDetail> {
  const key = cacheKeys.docDetail(id)
  const cached = await cacheGet<DocDetail>(key)
  if (cached) {
    return cached
  }
  const doc = await docStore.findDetailById(id)
  if (!doc) {
    throw new BusinessError(404, '文档不存在')
  }
  await cacheSet(key, doc)
  return doc
}

/** 校验分类是否存在，不存在抛 400 */
async function assertCategoryExists(categoryId: number): Promise<void> {
  const category = await docCategoryStore.findById(categoryId)
  if (!category) {
    throw new BusinessError(400, '文档分类不存在')
  }
}

/** 新增文档：校验分类后写入，创建者与更新者取当前管理员，成功后失效分页缓存 */
export async function createDoc(input: DocCreateParams, adminId: number): Promise<DocDetail> {
  await assertCategoryExists(input.docCategoryId)
  const doc = await docStore.create({ ...input, creatorId: adminId, updaterId: adminId })
  await cacheDelPattern(cacheKeys.docPagePattern)
  await cacheDelPattern(cacheKeys.webDocPagePattern)
  return doc
}

/** 修改文档：存在性校验、分类变更校验，更新者取当前管理员，成功后失效相关缓存 */
export async function updateDoc(
  id: number,
  input: DocUpdateParams,
  adminId: number,
): Promise<DocDetail> {
  const current: DocEntity | null = await docStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '文档不存在')
  }
  if (input.docCategoryId !== undefined) {
    await assertCategoryExists(input.docCategoryId)
  }
  await docStore.update(id, { ...input, updaterId: adminId })
  await cacheDel([cacheKeys.docDetail(id), cacheKeys.webDocSummary(id), cacheKeys.webDocBody(id)])
  await cacheDelPattern(cacheKeys.docPagePattern)
  await cacheDelPattern(cacheKeys.webDocPagePattern)
  return getDocDetail(id)
}

/** 删除文档（正文与属性由 store 层事务级联删除），成功后失效相关缓存 */
export async function deleteDoc(id: number): Promise<void> {
  const current: DocEntity | null = await docStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '文档不存在')
  }
  await docStore.remove(id)
  await cacheDel([cacheKeys.docDetail(id), cacheKeys.webDocSummary(id), cacheKeys.webDocBody(id)])
  await cacheDelPattern(cacheKeys.docPagePattern)
  await cacheDelPattern(cacheKeys.webDocPagePattern)
}
