<!-- 文章搜索弹窗：确认性搜索（回车 / 点击触发），结果含标题、分类、正文节选与关键词高亮 -->
<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseDialog from './BaseDialog.vue'
import BaseSpinner from './BaseSpinner.vue'
import { searchDocs } from '../api/docs'
import type { DocSearchHit } from '../api/docs'
import { useDocNavStore } from '../stores/docs'
import { toast } from '../utils/toast'

defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
}>()

const route = useRoute()
const router = useRouter()
const docNavStore = useDocNavStore()

const keyword = ref('')
/** 已提交搜索的关键词，高亮以它为准（输入框后续改动不影响已显示结果） */
const submittedKeyword = ref('')
const hits = ref<DocSearchHit[]>([])
const searching = ref(false)
/** 是否已成功搜索过（区分引导提示与空结果提示） */
const searched = ref(false)

function categoryName(categoryId: number): string {
  return docNavStore.categories.find((c) => c.id === categoryId)?.categoryName ?? '—'
}

/** 按关键词分段（不区分大小写），matched 段用 <mark> 高亮，文本走插值无 XSS 风险 */
function highlight(text: string): { text: string; matched: boolean }[] {
  const kw = submittedKeyword.value
  if (!kw) return [{ text, matched: false }]
  const segments: { text: string; matched: boolean }[] = []
  const lower = text.toLowerCase()
  const target = kw.toLowerCase()
  let start = 0
  let index = lower.indexOf(target)
  while (index >= 0) {
    if (index > start) segments.push({ text: text.slice(start, index), matched: false })
    segments.push({ text: text.slice(index, index + kw.length), matched: true })
    start = index + kw.length
    index = lower.indexOf(target, start)
  }
  if (start < text.length) segments.push({ text: text.slice(start), matched: false })
  return segments
}

async function onSearch(): Promise<void> {
  const kw = keyword.value.trim()
  if (!kw || searching.value) return
  searching.value = true
  try {
    hits.value = await searchDocs(kw)
    submittedKeyword.value = kw
    searched.value = true
  } catch {
    toast.error('搜索失败，请稍后重试')
  } finally {
    searching.value = false
  }
}

function goDoc(id: number): void {
  if (Number(route.params.id) !== id) {
    void router.push(`/docs/${id}`)
  }
  emit('update:visible', false)
}
</script>

<template>
  <BaseDialog :visible="visible" @update:visible="emit('update:visible', $event)">
    <h3 class="doc-search__title">搜索文章</h3>
    <form class="doc-search__form" @submit.prevent="onSearch">
      <input
        v-model="keyword"
        class="doc-search__input"
        type="text"
        maxlength="50"
        placeholder="输入关键词，如「莲蓉」"
        aria-label="搜索关键词"
      />
      <button class="btn" type="submit" :disabled="searching || !keyword.trim()">搜索</button>
    </form>
    <div class="doc-search__results">
      <div v-if="searching" class="doc-search__hint">
        <BaseSpinner label="正在搜索…" />
      </div>
      <template v-else-if="searched">
        <p v-if="hits.length === 0" class="doc-search__hint">没有找到相关文章</p>
        <ul v-else class="doc-search__list">
          <li v-for="hit in hits" :key="hit.id">
            <button type="button" class="doc-search__item" @click="goDoc(hit.id)">
              <span class="doc-search__item-head">
                <span class="doc-search__item-title">
                  <template v-for="(seg, i) in highlight(hit.docTitle)" :key="i"
                    ><mark v-if="seg.matched">{{ seg.text }}</mark
                    ><template v-else>{{ seg.text }}</template></template
                  >
                </span>
                <span class="doc-search__item-category">{{ categoryName(hit.docCategoryId) }}</span>
              </span>
              <span class="doc-search__item-excerpt">
                <template v-for="(seg, i) in highlight(hit.excerpt)" :key="i"
                  ><mark v-if="seg.matched">{{ seg.text }}</mark
                  ><template v-else>{{ seg.text }}</template></template
                >
              </span>
            </button>
          </li>
        </ul>
      </template>
      <p v-else class="doc-search__hint">输入关键词，回车或点击「搜索」查找文章</p>
    </div>
  </BaseDialog>
</template>

<style scoped>
.doc-search__title {
  margin: 0 0 16px;
  font-size: 18px;
  text-align: center;
}

/* 结果列表需要更宽的面板 */
:deep(.dialog__panel) {
  width: min(560px, calc(100vw - 48px));
}

.doc-search__form {
  display: flex;
  gap: 10px;
}

.doc-search__input {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  font-size: 14px;
  color: var(--color-text);
  background: #fff;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  outline: none;
  transition: border-color var(--duration) var(--ease);
}

.doc-search__input:focus {
  border-color: var(--color-primary-deep);
}

.doc-search__results {
  margin-top: 16px;
  max-height: 50vh;
  overflow-y: auto;
  scrollbar-color: var(--color-text-muted) var(--color-card);
}

.doc-search__hint {
  display: flex;
  justify-content: center;
  margin: 0;
  padding: 20px 0;
  font-size: 14px;
  color: var(--color-text-muted);
}

.doc-search__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.doc-search__item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 10px 12px;
  text-align: left;
  background: transparent;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: background var(--duration) var(--ease);
}

.doc-search__item:hover {
  background: rgb(61 54 41 / 6%);
}

.doc-search__item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.doc-search__item-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
}

.doc-search__item-category {
  flex-shrink: 0;
  padding: 1px 8px;
  font-size: 12px;
  color: var(--color-text-muted);
  border: 1px solid var(--color-border);
  border-radius: 999px;
}

.doc-search__item-excerpt {
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-muted);
}

.doc-search__item mark {
  padding: 0 1px;
  color: var(--color-primary-deep);
  background: rgb(178 101 45 / 16%);
  border-radius: 2px;
}
</style>
