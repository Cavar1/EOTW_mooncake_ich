/** 文档分类管理业务逻辑（管理端）：列表带文档数、单个查询、新增、改名、删除（写后失效前台分类缓存） */
import * as docStore from '../store/doc.js'
import * as docCategoryStore from '../store/docCategory.js'
import type { DocCategoryEntity, DocCategoryWithCount } from '../store/docCategory.js'
import { cacheDel, cacheDelPattern, cacheKeys } from '../store/redis.js'
import { BusinessError } from './errors.js'

/** 判别 MySQL 唯一键冲突（并发下判重失手由唯一索引兜底） */
function isDuplicateEntry(err: unknown): boolean {
  return (err as { code?: string } | null | undefined)?.code === 'ER_DUP_ENTRY'
}

/** 判别 MySQL 外键引用冲突（并发下删除前仍有文档插入时由外键兜底） */
function isRowReferenced(err: unknown): boolean {
  const code = (err as { code?: string } | null | undefined)?.code
  return code === 'ER_ROW_IS_REFERENCED_2' || code === 'ER_ROW_IS_REFERENCED'
}

/** 分类列表（含各分类文档数，管理端低频直查，不走缓存以保证文档数实时） */
export async function listCategoriesWithCount(): Promise<DocCategoryWithCount[]> {
  return docCategoryStore.listWithDocCount()
}

/** 按主键查分类（编辑前回填用），未命中抛 404 */
export async function getCategory(id: number): Promise<DocCategoryEntity> {
  const category = await docCategoryStore.findById(id)
  if (!category) {
    throw new BusinessError(404, '文档分类不存在')
  }
  return category
}

/** 新增分类：判重后写入，成功后失效前台分类缓存 */
export async function createCategory(categoryName: string): Promise<DocCategoryEntity> {
  if (await docCategoryStore.existsByName(categoryName)) {
    throw new BusinessError(409, '分类名已存在')
  }
  let created: DocCategoryEntity
  try {
    created = await docCategoryStore.create(categoryName)
  } catch (err) {
    if (isDuplicateEntry(err)) {
      throw new BusinessError(409, '分类名已存在')
    }
    throw err
  }
  await cacheDel([cacheKeys.docCategories])
  return created
}

/** 重命名分类：存在性校验、名字未变直接返回、判重后更新，成功后失效前台分类缓存 */
export async function renameCategory(id: number, categoryName: string): Promise<DocCategoryEntity> {
  const current = await getCategory(id)
  if (current.categoryName === categoryName) {
    return current
  }
  if (await docCategoryStore.existsByName(categoryName, id)) {
    throw new BusinessError(409, '分类名已存在')
  }
  try {
    await docCategoryStore.update(id, categoryName)
  } catch (err) {
    if (isDuplicateEntry(err)) {
      throw new BusinessError(409, '分类名已存在')
    }
    throw err
  }
  await cacheDel([cacheKeys.docCategories])
  return { id, categoryName }
}

/** 删除分类：存在性校验、仍被文档引用时拒绝删除，成功后失效分类缓存与前台分页缓存 */
export async function deleteCategory(id: number): Promise<void> {
  await getCategory(id)
  if ((await docStore.countByCategory(id)) > 0) {
    throw new BusinessError(409, '该分类下仍有文档，无法删除')
  }
  try {
    await docCategoryStore.remove(id)
  } catch (err) {
    if (isRowReferenced(err)) {
      throw new BusinessError(409, '该分类下仍有文档，无法删除')
    }
    throw err
  }
  await cacheDel([cacheKeys.docCategories])
  await cacheDelPattern(cacheKeys.webDocPagePattern)
}
