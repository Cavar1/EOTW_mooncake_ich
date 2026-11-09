<!-- 文章详情：全分类侧栏 + 独立滚动的居中正文 + 尾部月饼背景 + 登录用户读完上报 -->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import MarkdownRender from 'markstream-vue'
import 'markstream-vue/index.css'
import DocSidebar from '../components/DocSidebar.vue'
import BaseSpinner from '../components/BaseSpinner.vue'
import { getDoc, getDocBody } from '../api/docs'
import type { DocSummary } from '../api/docs'
import { getReadDocIds, reportRead } from '../api/checkin'
import { useAuthStore } from '../stores/auth'
import { useDocNavStore } from '../stores/docs'
import { toast } from '../utils/toast'

/** 判定「滚动到底部」的容差（像素） */
const BOTTOM_TOLERANCE = 8

const route = useRoute()
const authStore = useAuthStore()
const docNavStore = useDocNavStore()

const doc = ref<DocSummary | null>(null)
const body = ref('')
const loading = ref(false)
const loadError = ref('')

/** 正文滚动容器与当前用户全部已读文章 */
const contentRef = ref<HTMLElement | null>(null)
const readDocIds = ref<ReadonlySet<number>>(new Set())
let readListLoaded = false
/** 本次会话已上报过的文档 id，避免同一篇重复请求 */
const reportedIds = new Set<number>()

const docId = computed(() => {
  const id = Number(route.params.id)
  return Number.isInteger(id) && id > 0 ? id : null
})

const readDone = computed(() => docId.value !== null && readDocIds.value.has(docId.value))

const categoryName = computed(() => {
  if (!doc.value) return ''
  return docNavStore.categories.find((c) => c.id === doc.value?.docCategoryId)?.categoryName ?? ''
})

watch(
  docId,
  (id) => {
    if (id == null) {
      doc.value = null
      body.value = ''
      loading.value = false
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
    // 先落地已读状态，避免与自动上报互相覆盖
    await syncReadState()
    loading.value = false
    await nextTick()
    // 内容不足一屏时直接视为读完
    onContentScroll()
  } catch {
    toast.error('文章加载失败，请稍后重试')
    loadError.value = '文章加载失败，请稍后重试'
    loading.value = false
  }
}

/** 已登录时查询一次全部已读文章，切换文章时直接复用 */
async function syncReadState(): Promise<void> {
  if (!authStore.loggedIn || readListLoaded) return
  try {
    const docIds = await getReadDocIds()
    readDocIds.value = new Set(docIds)
    readListLoaded = true
  } catch {
    // 查询失败不影响阅读，滚动上报会再兜底
  }
}

/** 登录用户浏览到底部时上报读完（每篇只报一次） */
function reportReadIfNeeded(): void {
  const id = docId.value
  if (id == null || !authStore.loggedIn || readDone.value || reportedIds.has(id)) return
  reportedIds.add(id)
  void reportRead(id)
    .then(() => {
      if (authStore.loggedIn) readDocIds.value = new Set(readDocIds.value).add(id)
    })
    .catch(() => {
      reportedIds.delete(id)
    })
}

/** 正文滚动时检查是否到底部 */
function onContentScroll(): void {
  const el = contentRef.value
  if (!el || doc.value === null || loading.value) return
  const rest = el.scrollHeight - el.clientHeight - el.scrollTop
  if (rest <= BOTTOM_TOLERANCE) reportReadIfNeeded()
}

// 监控登录状态，变化时更新已读状态
watch(
  () => authStore.loggedIn,
  (loggedIn) => {
    if (!loggedIn) {
      readDocIds.value = new Set()
      readListLoaded = false
      reportedIds.clear()
      return
    }
    if (docId.value == null) return
    void syncReadState().then(() => {
      void nextTick(() => onContentScroll())
    })
  },
)
</script>

<template>
  <div class="doc-page">
    <!-- 侧边栏 -->
    <DocSidebar
      :active-category-id="doc?.docCategoryId"
      :active-doc-id="docId"
      :read-doc-ids="readDocIds"
    />
    <!-- 文章内容 -->
    <article ref="contentRef" class="doc-page__content" @scroll="onContentScroll">
      <div v-if="loading && !doc" class="doc-page__loading">
        <BaseSpinner label="正在加载文章…" />
      </div>
      <p v-if="loadError" class="doc-page__hint doc-page__hint--error">{{ loadError }}</p>
      <div v-if="doc" class="doc-page__inner fade-up">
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
          <span v-if="readDone" class="doc-page__read">已读完</span>
        </p>
        <div class="doc-page__body">
          <MarkdownRender v-if="body" :content="body" :final="true" />
        </div>
      </div>
      <div class="doc-page__footer-bg fade-up" aria-hidden="true" v-if="!loading"></div>
    </article>
  </div>
</template>

<style scoped>
.doc-page {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: stretch;
  overflow: hidden;
}

.doc-page__content {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 48px 56px 0;
  overflow-y: auto;
  scrollbar-color: var(--color-text-muted) var(--color-bg);
}

.doc-page__inner {
  flex: 1 0 auto;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
}

.doc-page__loading {
  display: flex;
  justify-content: center;
  padding-top: 48px;
}

.doc-page__hint {
  margin: 0;
  color: var(--color-text-muted);
  text-align: center;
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

/* 已读完标识 */
.doc-page__read {
  align-self: center;
  padding: 0 8px;
  font-size: 12px;
  color: var(--color-primary-deep);
  border: 1px solid var(--color-primary);
  border-radius: 999px;
}

.doc-page__body {
  font-size: 15px;
  line-height: 1.9;
}

/* 尾部月饼背景：短正文时被撑至底部，长正文时跟随末尾并渐隐衔接 */
.doc-page__footer-bg {
  flex-shrink: 0;
  height: 220px;
  margin: 48px -56px 0;
  background: url('/mooncake_bg2.svg') center bottom / cover no-repeat;
  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 55%);
  mask-image: linear-gradient(to bottom, transparent, #000 55%);
  pointer-events: none;
}
</style>
