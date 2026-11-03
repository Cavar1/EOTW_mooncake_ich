/** 文档管理业务逻辑（管理端）：分页、详情、新增、修改、删除 */
import * as docStore from '../store/doc.js'
import type { DocDetail, DocEntity, DocPage } from '../store/doc.js'
import * as docCategoryStore from '../store/docCategory.js'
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

/** 分页查询文档（管理端形状） */
export async function pageDocs(pageNo: number, pageSize: number): Promise<DocPage> {
  return docStore.page(pageNo, pageSize)
}

/** 读文档详情（含正文），未命中抛 404 */
export async function getDocDetail(id: number): Promise<DocDetail> {
  const doc = await docStore.findDetailById(id)
  if (!doc) {
    throw new BusinessError(404, '文档不存在')
  }
  return doc
}

/** 校验分类是否存在，不存在抛 400 */
async function assertCategoryExists(categoryId: number): Promise<void> {
  const category = await docCategoryStore.findById(categoryId)
  if (!category) {
    throw new BusinessError(400, '文档分类不存在')
  }
}

/** 新增文档：校验分类后写入，创建者与更新者取当前管理员 */
export async function createDoc(input: DocCreateParams, adminId: number): Promise<DocDetail> {
  await assertCategoryExists(input.docCategoryId)
  return docStore.create({ ...input, creatorId: adminId, updaterId: adminId })
}

/** 修改文档：存在性校验、分类变更校验，更新者取当前管理员 */
export async function updateDoc(
  id: number,
  input: DocUpdateParams,
  adminId: number,
): Promise<DocDetail> {
  const current = await docStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '文档不存在')
  }
  if (input.docCategoryId !== undefined) {
    await assertCategoryExists(input.docCategoryId)
  }
  await docStore.update(id, { ...input, updaterId: adminId })
  return getDocDetail(id)
}

/** 删除文档（正文与属性由 store 层事务级联删除） */
export async function deleteDoc(id: number): Promise<void> {
  const current: DocEntity | null = await docStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '文档不存在')
  }
  await docStore.remove(id)
}
