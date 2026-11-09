<!-- 打卡页：打卡次数标题 + 完成打卡按钮 + 文章阅读 / 对话进度卡片 -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { CheckinStatus } from '@mooncake/shared'
import * as checkinApi from '../api/checkin'
import { ApiError } from '../api/http'
import { useAuthStore } from '../stores/auth'
import { toast } from '../utils/toast'

const authStore = useAuthStore()

const status = ref<CheckinStatus | null>(null)
const loading = ref(false)
const submitting = ref(false)

/** 阅读 / 对话是否已达标 */
const readReached = computed(
  () => status.value !== null && status.value.readCount >= status.value.readTarget,
)
const chatReached = computed(
  () => status.value !== null && status.value.chatCount >= status.value.chatTarget,
)

/** 两项都达标且尚未完成打卡时才可点击 */
const canSubmit = computed(
  () => authStore.loggedIn && readReached.value && chatReached.value && !status.value?.completed,
)

const completed = computed(() => status.value?.completed ?? false)

/** 进度文案：状态未知（未登录 / 加载中）时显示占位符，避免误导 */
const readProgress = computed(() =>
  status.value ? `${status.value.readCount} / ${status.value.readTarget}` : '—',
)
const chatProgress = computed(() =>
  status.value ? `${status.value.chatCount} / ${status.value.chatTarget}` : '—',
)

const submitText = computed(() => {
  if (completed.value) return '已完成打卡'
  return submitting.value ? '提交中…' : '点击完成打卡'
})

/** 完成时间格式化（本地时区） */
function formatTime(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const completedTimeText = computed(() => formatTime(status.value?.completedTime ?? null))

/** 拉取当前打卡状态；未登录时清空 */
async function loadStatus(): Promise<void> {
  if (!authStore.loggedIn) {
    status.value = null
    return
  }
  loading.value = true
  try {
    status.value = await checkinApi.getStatus()
  } catch {
    toast.error('打卡状态加载失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

watch(
  () => authStore.loggedIn,
  () => {
    void loadStatus()
  },
  { immediate: true },
)

/** 点击完成打卡：成功提示并刷新为已完成态 */
async function onComplete(): Promise<void> {
  if (!canSubmit.value || submitting.value) return
  submitting.value = true
  try {
    status.value = await checkinApi.complete()
    toast.success('打卡完成！')
  } catch (err) {
    toast.error(err instanceof ApiError ? err.message : '打卡失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="checkin">
    <div class="checkin__inner fade-up">
      <header class="checkin__head">
        <h1 class="checkin__title">打卡次数</h1>
        <button
          type="button"
          class="checkin__submit"
          :disabled="!canSubmit || submitting"
          @click="onComplete"
        >
          {{ submitText }}
        </button>
      </header>

      <p v-if="!authStore.loggedIn" class="checkin__hint">登录后即可开始打卡。</p>
      <p v-else-if="loading" class="checkin__hint">正在加载打卡进度…</p>
      <p v-else-if="completed" class="checkin__hint">
        <span v-if="completedTimeText">已于 {{ completedTimeText }} 完成打卡。</span>
        <span v-else>已完成打卡。</span>
      </p>

      <div class="checkin__cards">
        <div class="checkin__card" :class="{ 'checkin__card--done': readReached }">
          <h2 class="checkin__card-title">文章阅读</h2>
          <div class="checkin__card-body">
            <img
              class="checkin__card-icon"
              :src="readReached ? '/checkin/doc_ok_ico.svg' : '/checkin/doc_ico.svg'"
              alt=""
              aria-hidden="true"
            />
            <span class="checkin__card-progress">{{ readProgress }}</span>
          </div>
        </div>

        <div class="checkin__card" :class="{ 'checkin__card--done': chatReached }">
          <h2 class="checkin__card-title">对话</h2>
          <div class="checkin__card-body">
            <img
              class="checkin__card-icon"
              :src="chatReached ? '/checkin/chat_ok_ico.svg' : '/checkin/chat_ico.svg'"
              alt=""
              aria-hidden="true"
            />
            <span class="checkin__card-progress">{{ chatProgress }}</span>
          </div>
        </div>
      </div>

      <p class="checkin__note">
        浏览文章到底部、完成提问，都会记一个次数。填满相应次数，点击“完成打卡”，就算打卡完成哦。
      </p>
    </div>
  </section>
</template>

<style scoped>
/* 背景图铺底，不透明度 20%，底层用全局米白底色 */
.checkin {
  position: relative;
  flex: 1;
  min-height: 0;
  padding: 9vh 7vw 48px;
  overflow-y: auto;
  background: var(--color-bg);
}

.checkin::before {
  content: '';
  position: absolute;
  inset: 0;
  background: url('/checkin/mooncake_bg3.svg') center / cover no-repeat;
  opacity: 0.2;
  pointer-events: none;
}

.checkin__inner {
  position: relative;
  z-index: 1;
  max-width: 760px;
}

.checkin__head {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-bottom: 26px;
}

.checkin__title {
  margin: 0;
  font-size: 42px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #5d4526;
}

.checkin__submit {
  padding: 6px 16px;
  font-size: 15px;
  color: var(--color-text);
  background: #f6e2bd;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
  cursor: pointer;
  transition:
    background var(--duration) var(--ease),
    opacity var(--duration) var(--ease);
}

.checkin__submit:hover:not(:disabled) {
  background: #f1d6a3;
}

.checkin__submit:disabled {
  opacity: 0.55;
  border-color: transparent;
  cursor: not-allowed;
}

.checkin__hint {
  margin: 0 0 20px;
  font-size: 14px;
  color: var(--color-text-muted);
}

.checkin__cards {
  display: flex;
  gap: 28px;
}

.checkin__card {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 184px;
  padding: 20px 24px;
  background: rgb(247 236 216 / 92%);
  border: 1px solid transparent;
  border-radius: var(--radius);
  transition: border-color var(--duration) var(--ease);
}

.checkin__card--done {
  border-color: var(--color-primary);
}

.checkin__card-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}

.checkin__card-body {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding-top: 12px;
}

.checkin__card-icon {
  width: 64px;
  height: 64px;
}

.checkin__card-progress {
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.checkin__card--done .checkin__card-progress {
  color: var(--color-primary-deep);
}

.checkin__note {
  margin: 30px 0 0;
  font-size: 15px;
  line-height: 1.8;
}

@media (max-width: 720px) {
  .checkin__cards {
    flex-direction: column;
  }

  .checkin__title {
    font-size: 32px;
  }
}
</style>
