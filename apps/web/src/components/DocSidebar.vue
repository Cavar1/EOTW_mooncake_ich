<!-- 文档侧栏：顶部搜索入口 + 循环展示各分类及其文章标题导航 -->
<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDocNavStore } from '../stores/docs'
import type { DocSummary } from '../api/docs'
import { toast } from '../utils/toast'
import DocSearchDialog from './DocSearchDialog.vue'

const props = defineProps<{
  /** 当前文章所属分类 */
  activeCategoryId?: number | null
  /** 当前文章 id */
  activeDocId?: number | null
  /** 当前用户已读完的文章 id */
  readDocIds?: ReadonlySet<number>
}>()

const router = useRouter()
const docNavStore = useDocNavStore()

const loadError = ref('')
const loaded = ref(false)
const searchVisible = ref(false)

onMounted(async () => {
  await load()
})

watch(
  () => props.activeCategoryId,
  (categoryId) => {
    if (categoryId != null) void docNavStore.ensureDocs(categoryId)
  },
)

async function load(): Promise<void> {
  loadError.value = ''
  try {
    await docNavStore.ensureCategories()
    await Promise.all(docNavStore.categories.map((category) => docNavStore.ensureDocs(category.id)))
  } catch {
    toast.error('分类加载失败，请刷新重试')
    loadError.value = '分类加载失败'
  } finally {
    loaded.value = true
  }
}

function docsFor(categoryId: number): DocSummary[] {
  return docNavStore.docsByCategory.get(categoryId) ?? []
}

function goDoc(id: number): void {
  void router.push(`/docs/${id}`)
}
</script>

<template>
  <aside class="doc-sidebar">
    <button type="button" class="doc-sidebar__search" @click="searchVisible = true">
      搜索文章
    </button>
    <DocSearchDialog v-model:visible="searchVisible" />
    <p v-if="loadError" class="doc-sidebar__error">{{ loadError }}</p>
    <ul class="doc-sidebar__categories">
      <li v-for="category in docNavStore.categories" :key="category.id" class="doc-sidebar__group">
        <div
          class="doc-sidebar__category"
          :class="{ 'doc-sidebar__category--active': category.id === activeCategoryId }"
        >
          {{ category.categoryName }}
        </div>
        <ul class="doc-sidebar__docs">
          <li v-for="doc in docsFor(category.id)" :key="doc.id">
            <button
              type="button"
              class="doc-sidebar__doc"
              :class="{
                'doc-sidebar__doc--active': doc.id === activeDocId,
                'doc-sidebar__doc--read': readDocIds?.has(doc.id) ?? false,
              }"
              @click="goDoc(doc.id)"
            >
              {{ doc.docTitle }}
            </button>
          </li>
          <li v-if="loaded && docsFor(category.id).length === 0" class="doc-sidebar__empty">
            暂无文章
          </li>
        </ul>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.doc-sidebar {
  width: 260px;
  flex-shrink: 0;
  padding: 20px 12px;
  background: var(--color-sidebar);
  overflow-y: auto;
  scrollbar-color: var(--color-text-muted) var(--color-sidebar);
}

.doc-sidebar__error {
  margin: 0 8px 8px;
  font-size: 13px;
  color: #b4552d;
}

/* 搜索入口：与分类标题同款块级排版， hover 反馈一致 */
.doc-sidebar__search {
  display: block;
  width: 100%;
  margin-bottom: 12px;
  padding: 7px 12px;
  font-size: 14px;
  text-align: left;
  color: var(--color-text-muted);
  background: transparent;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius);
  cursor: pointer;
  transition:
    color var(--duration) var(--ease),
    background var(--duration) var(--ease);
}

.doc-sidebar__search:hover {
  color: var(--color-text);
  background: rgb(61 54 41 / 8%);
}

.doc-sidebar__categories,
.doc-sidebar__docs {
  margin: 0;
  padding: 0;
  list-style: none;
}

.doc-sidebar__group {
  margin-bottom: 12px;
}

.doc-sidebar__category,
.doc-sidebar__doc {
  display: block;
  width: 100%;
  padding: 7px 12px;
  font-size: 14px;
  text-align: left;
  color: var(--color-text);
  background: transparent;
  border: none;
  border-radius: var(--radius);
}

.doc-sidebar__category {
  font-weight: 600;
}

.doc-sidebar__doc {
  font-size: 13px;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: background var(--duration) var(--ease);
}

.doc-sidebar__doc:hover {
  background: rgb(61 54 41 / 8%);
}

.doc-sidebar__category--active {
  color: var(--color-text);
  background: rgb(61 54 41 / 12%);
}

.doc-sidebar__doc--read,
.doc-sidebar__doc--active {
  color: var(--color-text);
}

.doc-sidebar__doc--active {
  background: rgb(61 54 41 / 8%);
}

.doc-sidebar__empty {
  padding: 6px 12px;
  font-size: 13px;
  color: var(--color-text-muted);
}
</style>
