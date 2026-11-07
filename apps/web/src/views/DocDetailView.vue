<!-- 文章详情：侧栏导航 + 正文（Markdown 渲染）+ 尾部月饼背景 -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import MarkdownRender from 'markstream-vue'
import 'markstream-vue/index.css'
import DocSidebar from '../components/DocSidebar.vue'
import { getDoc, getDocBody } from '../api/docs'
import type { DocSummary } from '../api/docs'
import { useDocNavStore } from '../stores/docs'

const route = useRoute()
const docNavStore = useDocNavStore()

const doc = ref<DocSummary | null>(null)
const body = ref('')
const loading = ref(false)
const loadError = ref('')

const docId = computed(() => {
  const id = Number(route.params.id)
  return Number.isInteger(id) && id > 0 ? id : null
})

const categoryName = computed(() => {
  if (!doc.value) return ''
  return docNavStore.categories.find((c) => c.id === doc.value?.docCategoryId)?.categoryName ?? ''
})

watch(
  docId,
  (id) => {
    if (id == null) {
      loadError.value = '文章不存在'
      return
    }
    void loadDoc(id)
  },
  { immediate: true },
)

async function loadDoc(id: number): Promise<void> {
  loading.value = true
  loadError.value = ''
  doc.value = null
  body.value = ''
  try {
    await docNavStore.ensureCategories()
    doc.value = await getDoc(id)
    body.value = await getDocBody(id)
    // 触发侧栏加载该分类下的文章列表
    void docNavStore.ensureDocs(doc.value.docCategoryId)
  } catch {
    loadError.value = '文章加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="doc-page">
    <DocSidebar :active-category-id="doc?.docCategoryId" :active-doc-id="docId" />
    <article class="doc-page__content fade-up">
      <p v-if="loading && !doc" class="doc-page__hint">正在加载…</p>
      <p v-if="loadError" class="doc-page__hint doc-page__hint--error">{{ loadError }}</p>
      <template v-if="doc">
        <h1 class="doc-page__title">{{ doc.docTitle }}</h1>
        <p class="doc-page__meta">
          <span>分类：{{ categoryName || '—' }}</span>
          <span
            >参考来源：<a
              v-if="doc.docReferenceLink"
              :href="doc.docReferenceLink"
              target="_blank"
              rel="noopener noreferrer"
              >{{ doc.docReference || doc.docReferenceLink }}</a
            ><template v-else>{{ doc.docReference || '—' }}</template></span
          >
        </p>
        <div class="doc-page__body">
          <MarkdownRender v-if="body" :content="body" :final="true" />
        </div>
      </template>
      <div class="doc-page__footer-bg" aria-hidden="true"></div>
    </article>
  </div>
</template>

<style scoped>
.doc-page {
  flex: 1;
  display: flex;
  align-items: stretch;
  min-height: calc(100vh - 56px);
}

.doc-page__content {
  position: relative;
  flex: 1;
  min-width: 0;
  padding: 48px 56px 200px;
  overflow: hidden;
}

.doc-page__hint {
  color: var(--color-text-muted);
}

.doc-page__hint--error {
  color: #b4552d;
}

.doc-page__title {
  margin: 0 0 12px;
  font-size: 28px;
  line-height: 1.4;
}

.doc-page__meta {
  display: flex;
  gap: 24px;
  margin: 0 0 28px;
  font-size: 13px;
  color: var(--color-text-muted);
}

.doc-page__body {
  max-width: 760px;
  font-size: 15px;
  line-height: 1.9;
}

/* 尾部月饼背景：上半部分淡入衔接正文 */
.doc-page__footer-bg {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 220px;
  background: url('/mooncake_bg2.svg') center bottom / cover no-repeat;
  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 55%);
  mask-image: linear-gradient(to bottom, transparent, #000 55%);
  pointer-events: none;
}
</style>
