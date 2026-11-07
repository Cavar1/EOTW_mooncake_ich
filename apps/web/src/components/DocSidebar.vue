<!-- 文档侧栏：分类列表 + 当前分类文章标题导航 -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDocNavStore } from '../stores/docs'

const props = defineProps<{
  /** 当前文章所属分类 */
  activeCategoryId?: number | null
  /** 当前文章 id */
  activeDocId?: number | null
}>()

const router = useRouter()
const docNavStore = useDocNavStore()

const loadError = ref('')
/** 侧栏自身选择的分类（未提供 activeCategoryId 时取第一个） */
const selectedCategoryId = ref<number | null>(null)

const selectedDocs = computed(
  () =>
    (selectedCategoryId.value != null
      ? docNavStore.docsByCategory.get(selectedCategoryId.value)
      : undefined) ?? [],
)

onMounted(async () => {
  await load()
})

watch(
  () => props.activeCategoryId,
  () => {
    syncSelectedCategory()
  },
)

async function load(): Promise<void> {
  loadError.value = ''
  try {
    await docNavStore.ensureCategories()
    syncSelectedCategory()
  } catch {
    loadError.value = '分类加载失败'
  }
}

function syncSelectedCategory(): void {
  const fallback = docNavStore.categories[0]?.id ?? null
  selectedCategoryId.value = props.activeCategoryId ?? fallback
  if (selectedCategoryId.value != null) {
    void docNavStore.ensureDocs(selectedCategoryId.value)
  }
}

function onCategoryClick(id: number): void {
  selectedCategoryId.value = id
  void docNavStore.ensureDocs(id)
}

function goDoc(id: number): void {
  void router.push(`/docs/${id}`)
}
</script>

<template>
  <aside class="doc-sidebar">
    <p class="doc-sidebar__label">分类</p>
    <p v-if="loadError" class="doc-sidebar__error">{{ loadError }}</p>
    <ul class="doc-sidebar__categories">
      <li v-for="category in docNavStore.categories" :key="category.id">
        <button
          type="button"
          class="doc-sidebar__category"
          :class="{ 'doc-sidebar__category--active': category.id === selectedCategoryId }"
          @click="onCategoryClick(category.id)"
        >
          {{ category.categoryName }}
        </button>
      </li>
    </ul>
    <ul class="doc-sidebar__docs">
      <li v-for="doc in selectedDocs" :key="doc.id">
        <button
          type="button"
          class="doc-sidebar__doc"
          :class="{ 'doc-sidebar__doc--active': doc.id === activeDocId }"
          @click="goDoc(doc.id)"
        >
          {{ doc.docTitle }}
        </button>
      </li>
      <li v-if="selectedCategoryId != null && selectedDocs.length === 0" class="doc-sidebar__empty">
        暂无文章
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
}

.doc-sidebar__label {
  margin: 0 8px 10px;
  font-size: 15px;
  font-weight: 600;
}

.doc-sidebar__error {
  margin: 0 8px 8px;
  font-size: 13px;
  color: #b4552d;
}

.doc-sidebar__categories,
.doc-sidebar__docs {
  margin: 0;
  padding: 0;
  list-style: none;
}

.doc-sidebar__categories {
  margin-bottom: 14px;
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
  cursor: pointer;
  transition: background var(--duration) var(--ease);
}

.doc-sidebar__doc {
  font-size: 13px;
  color: var(--color-text-muted);
}

.doc-sidebar__category:hover,
.doc-sidebar__doc:hover {
  background: rgb(61 54 41 / 8%);
}

.doc-sidebar__category--active {
  font-weight: 600;
  color: var(--color-text);
  background: rgb(61 54 41 / 12%);
}

.doc-sidebar__doc--active {
  color: var(--color-text);
  background: rgb(61 54 41 / 8%);
}

.doc-sidebar__empty {
  padding: 6px 12px;
  font-size: 13px;
  color: var(--color-text-muted);
}
</style>
