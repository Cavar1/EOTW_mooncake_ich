/** 前台文档导航状态：分类与分类下的文章列表（按分类缓存） */
import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import * as docApi from '../api/docs'
import type { DocSummary } from '../api/docs'
import { listCategories } from '../api/docCategories'
import type { DocCategory } from '../api/docCategories'

/** 侧栏一次拉取的文章数量上限（总量小，单页拉全） */
const SIDEBAR_PAGE_SIZE = 100

export const useDocNavStore = defineStore('docNav', () => {
  const categories = ref<DocCategory[]>([])
  /** 分类 id → 文章列表 */
  const docsByCategory = shallowRef<Map<number, DocSummary[]>>(new Map())
  const categoriesLoaded = ref(false)
  /** 正在加载的分类 id 集合，防止并发重复请求 */
  const loadingCategories = new Set<number>()

  async function ensureCategories(): Promise<void> {
    if (categoriesLoaded.value || categories.value.length > 0) return
    categories.value = await listCategories()
    categoriesLoaded.value = true
  }

  async function ensureDocs(categoryId: number): Promise<DocSummary[]> {
    const cached = docsByCategory.value.get(categoryId)
    if (cached || loadingCategories.has(categoryId)) return cached ?? []
    loadingCategories.add(categoryId)
    try {
      const page = await docApi.pageDocs(1, SIDEBAR_PAGE_SIZE, categoryId)
      const next = new Map(docsByCategory.value)
      next.set(categoryId, page.list)
      docsByCategory.value = next
      return page.list
    } finally {
      loadingCategories.delete(categoryId)
    }
  }

  return { categories, docsByCategory, categoriesLoaded, ensureCategories, ensureDocs }
})
