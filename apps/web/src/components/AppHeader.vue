<!-- 顶部导航栏：品牌、文章/提问/打卡切换、用户登录入口 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { toast } from '../utils/toast'

const emit = defineEmits<{
  /** 点击未登录用户区，请求打开登录注册弹窗 */
  'open-auth': []
}>()

const route = useRoute()
const authStore = useAuthStore()

const root = ref<HTMLElement | null>(null)
const userMenuVisible = ref(false)

/** 文章详情页也高亮文章项 */
const isDocsActive = computed(() => route.path === '/docs' || route.path.startsWith('/docs/'))

function onUserAreaClick(): void {
  if (authStore.loggedIn) {
    userMenuVisible.value = !userMenuVisible.value
  } else {
    emit('open-auth')
  }
}

function onDocumentClick(event: MouseEvent): void {
  if (userMenuVisible.value && !root.value?.contains(event.target as Node)) {
    userMenuVisible.value = false
  }
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') userMenuVisible.value = false
}

async function onLogout(): Promise<void> {
  userMenuVisible.value = false
  try {
    await authStore.logout()
  } catch {
    // 服务端下线失败时本地登录态也已清理
  }
  toast.info('已退出登录')
}

watch(
  () => route.path,
  () => {
    userMenuVisible.value = false
  },
)

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <header ref="root" class="header">
    <div class="header__left">
      <RouterLink class="header__brand" to="/">
        <img class="header__brand-icon" src="/icon.svg" alt="月饼映匠心" />
        <span class="header__brand-name">月饼映匠心</span>
      </RouterLink>
      <nav class="header__nav">
        <RouterLink class="switch" :class="{ 'switch--active': isDocsActive }" to="/docs"
          >文章</RouterLink
        >
        <RouterLink class="switch" to="/qa">提问</RouterLink>
        <RouterLink class="switch" to="/checkin">打卡</RouterLink>
      </nav>
    </div>

    <div class="header__user" :class="{ 'header__user--on': authStore.loggedIn }">
      <button type="button" class="header__user-btn" @click="onUserAreaClick">
        <svg
          class="header__user-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          aria-hidden="true"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />
        </svg>
        <span class="header__user-name">{{
          authStore.loggedIn ? authStore.user?.name : '用户'
        }}</span>
      </button>
      <div v-if="authStore.loggedIn && userMenuVisible" class="header__menu">
        <button type="button" class="btn btn--text" @click="onLogout">退出登录</button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: relative;
  z-index: 20;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 0 32px;
  height: 56px;
  background: var(--color-header);
}

.header__left {
  display: flex;
  align-items: center;
  gap: 28px;
}

.header__brand {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--color-text);
  text-decoration: none;
}

.header__brand:hover {
  text-decoration: none;
}

.header__brand-icon {
  width: 26px;
  height: 26px;
}

.header__brand-name {
  font-size: 17px;
  font-weight: 600;
  letter-spacing: 1px;
}

.header__nav {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* 切换项：选中背景与文字反色，hover 底部浮现小横条 */
.switch {
  position: relative;
  padding: 6px 16px;
  font-size: 15px;
  color: var(--color-text);
  border-radius: var(--radius);
  transition:
    background var(--duration) var(--ease),
    color var(--duration) var(--ease);
}

.switch:hover {
  text-decoration: none;
}

.switch::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 18px;
  height: 2px;
  background: var(--color-primary-deep);
  transform: translateX(-50%) scaleX(0);
  transition: transform var(--duration) var(--ease);
}

.switch:hover::after {
  transform: translateX(-50%) scaleX(1);
}

.switch--active,
.switch.router-link-active {
  color: var(--color-header);
  background: var(--color-accent-dark);
}

.switch--active::after,
.switch.router-link-active::after {
  transform: translateX(-50%) scaleX(0);
}

.header__user {
  position: relative;
}

.header__user-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font-size: 14px;
  color: var(--color-text);
  background: transparent;
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
  transition: background var(--duration) var(--ease);
}

.header__user-btn:hover {
  background: rgb(61 54 41 / 8%);
}

.header__user-icon {
  width: 20px;
  height: 20px;
  color: var(--color-text-muted);
}

.header__menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  padding: 6px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  box-shadow: 0 4px 16px rgb(61 54 41 / 10%);
}
</style>
