<!-- 全局气泡提示：顶部居中堆叠、自动消失、可点击关闭 -->
<script setup lang="ts">
import { dismissToast, toastItems } from '../utils/toast'

/** 各类型气泡的图标字符 */
const icons = {
  info: 'i',
  success: '✓',
  error: '!',
} as const
</script>

<template>
  <Teleport to="body">
    <TransitionGroup tag="div" name="toast" class="toast-stack" aria-live="polite">
      <div
        v-for="item in toastItems"
        :key="item.id"
        class="toast"
        :class="`toast--${item.type}`"
        :role="item.type === 'error' ? 'alert' : 'status'"
      >
        <span class="toast__icon" aria-hidden="true">{{ icons[item.type] }}</span>
        <p class="toast__text">{{ item.message }}</p>
        <button
          type="button"
          class="toast__close"
          aria-label="关闭提示"
          @click="dismissToast(item.id)"
        >
          ×
        </button>
      </div>
    </TransitionGroup>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  top: 72px;
  left: 50%;
  z-index: 120;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: min(420px, calc(100vw - 32px));
  transform: translateX(-50%);
  pointer-events: none;
}

.toast {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 10px 10px 10px 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-text);
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-left: 3px solid var(--color-primary-deep);
  border-radius: var(--radius);
  box-shadow: 0 8px 24px rgb(61 54 41 / 14%);
  pointer-events: auto;
}

.toast--success {
  border-left-color: #4f8a5b;
}

.toast--error {
  border-left-color: #b4552d;
}

.toast__icon {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  font-size: 12px;
  font-weight: 700;
  line-height: 18px;
  text-align: center;
  color: var(--color-text-muted);
  border: 1px solid var(--color-border);
  border-radius: 50%;
}

.toast--success .toast__icon {
  color: #4f8a5b;
  border-color: #b9d4bf;
}

.toast--error .toast__icon {
  color: #b4552d;
  border-color: #e2bda9;
}

.toast__text {
  flex: 1;
  margin: 0;
  overflow-wrap: anywhere;
}

.toast__close {
  flex-shrink: 0;
  padding: 0 2px;
  font-size: 16px;
  line-height: 1;
  color: var(--color-text-muted);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: color var(--duration) var(--ease);
}

.toast__close:hover {
  color: var(--color-text);
}

/* 从上方轻落进入，离开时淡出 */
.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 180ms var(--ease),
    transform 180ms var(--ease);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
