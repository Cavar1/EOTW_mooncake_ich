<!-- 通用加载转圈：主题色圆弧与可选提示文字 -->
<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 转圈直径（像素） */
    size?: number
    /** 加载提示 */
    label?: string
  }>(),
  { size: 28, label: '' },
)
</script>

<template>
  <div class="spinner" role="status" :aria-label="label || '加载中'">
    <span
      class="spinner__icon"
      :style="{ width: `${size}px`, height: `${size}px` }"
      aria-hidden="true"
    ></span>
    <span v-if="label" class="spinner__label">{{ label }}</span>
  </div>
</template>

<style scoped>
.spinner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--color-text-muted);
}

.spinner__icon {
  box-sizing: border-box;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-primary-deep);
  border-radius: 50%;
  animation: spinner-rotate 800ms linear infinite;
}

.spinner__label {
  font-size: 14px;
}

@keyframes spinner-rotate {
  to {
    transform: rotate(360deg);
  }
}
</style>
