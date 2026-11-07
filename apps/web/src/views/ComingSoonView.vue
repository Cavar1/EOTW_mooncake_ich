<!-- 占位页：提问、签到等未动工功能的提示页 -->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()

const name = computed(() => (route.meta.placeholderName as string | undefined) ?? '功能')
</script>

<template>
  <div class="coming fade-up">
    <img class="coming__icon" src="/mooncake_dish.svg" alt="" aria-hidden="true" />
    <h1 class="coming__title">{{ name }}</h1>
    <p class="coming__text">{{ name }}功能正在筹备中，敬请期待。</p>
  </div>
</template>

<style scoped>
.coming {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 48px 24px;
}

.coming__icon {
  width: 140px;
  height: 140px;
  margin-bottom: 12px;
}

.coming__title {
  margin: 0;
  font-size: 24px;
}

.coming__text {
  margin: 0;
  color: var(--color-text-muted);
}
</style>
