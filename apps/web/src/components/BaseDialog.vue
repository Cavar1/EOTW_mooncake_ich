<!-- 通用弹窗：提示 / 选择两种预设 + 自定义插槽，支持遮罩与 × 关闭开关 -->
<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

type Preset = 'tip' | 'confirm'

const props = withDefaults(
  defineProps<{
    /** 显隐绑定 */
    visible: boolean
    /** 预设类型：tip 仅确认键；confirm 确认 + 取消；默认插槽则按自定义内容渲染 */
    preset?: Preset | null
    /** 预设提示内容 */
    message?: string
    /** 预设标题 */
    title?: string
    /** 确认键文字 */
    confirmText?: string
    /** 取消键文字 */
    cancelText?: string
    /** 是否可随意关闭（遮罩点击 / × / Esc），false 时遮罩无反应且隐藏 × */
    closable?: boolean
  }>(),
  {
    preset: null,
    message: '',
    title: '',
    confirmText: '确认',
    cancelText: '取消',
    closable: true,
  },
)

const emit = defineEmits<{
  'update:visible': [value: boolean]
  confirm: []
  cancel: []
}>()

function close(): void {
  if (!props.closable) return
  emit('update:visible', false)
}

function onConfirm(): void {
  emit('confirm')
  emit('update:visible', false)
}

function onCancel(): void {
  emit('cancel')
  emit('update:visible', false)
}

function onMaskClick(): void {
  close()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.visible && props.closable) {
    close()
  }
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      window.addEventListener('keydown', onKeydown)
    } else {
      window.removeEventListener('keydown', onKeydown)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog-fade">
      <div v-if="visible" class="dialog" role="dialog" aria-modal="true">
        <div class="dialog__mask" @click="onMaskClick"></div>
        <div class="dialog__panel">
          <button
            v-if="closable"
            type="button"
            class="dialog__close"
            aria-label="关闭"
            @click="close"
          >
            ×
          </button>
          <header v-if="title || $slots.header" class="dialog__header">
            <slot name="header">
              <h3 class="dialog__title">{{ title }}</h3>
            </slot>
          </header>
          <div class="dialog__body">
            <p v-if="preset && message" class="dialog__message">{{ message }}</p>
            <slot></slot>
          </div>
          <footer v-if="preset" class="dialog__footer">
            <button
              v-if="preset === 'confirm'"
              type="button"
              class="btn btn--ghost"
              @click="onCancel"
            >
              {{ cancelText }}
            </button>
            <button type="button" class="btn" @click="onConfirm">{{ confirmText }}</button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.dialog {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
}

.dialog__mask {
  position: absolute;
  inset: 0;
  background: rgb(61 54 41 / 45%);
}

.dialog__panel {
  position: relative;
  width: min(420px, calc(100vw - 48px));
  padding: 28px;
  background: var(--color-card);
  border-radius: var(--radius);
}

.dialog__close {
  position: absolute;
  top: 10px;
  right: 12px;
  padding: 4px 8px;
  font-size: 18px;
  line-height: 1;
  color: var(--color-text-muted);
  background: transparent;
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
  transition: color var(--duration) var(--ease);
}

.dialog__close:hover {
  color: var(--color-text);
}

.dialog__header {
  margin-bottom: 8px;
}

.dialog__title {
  margin: 0;
  font-size: 17px;
}

.dialog__message {
  margin: 0 0 4px;
  color: var(--color-text);
}

.dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 20px;
}

/* 干脆的淡入缩放 */
.dialog-fade-enter-active,
.dialog-fade-leave-active {
  transition: opacity 160ms ease-out;
}

.dialog-fade-enter-active .dialog__panel,
.dialog-fade-leave-active .dialog__panel {
  transition: transform 160ms ease-out;
}

.dialog-fade-enter-from,
.dialog-fade-leave-to {
  opacity: 0;
}

.dialog-fade-enter-from .dialog__panel,
.dialog-fade-leave-to .dialog__panel {
  transform: scale(0.97);
}
</style>
