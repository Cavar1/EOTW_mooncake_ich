<!-- 占位页：尚未开发的功能入口 -->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()

const title = computed(() => String(route.meta.title ?? '该功能'))
</script>

<template>
  <section class="panel placeholder">
    <h2 class="placeholder__title">{{ title }}</h2>
    <p class="panel__desc">该功能尚未开发，敬请期待。</p>
  </section>
</template>

<style scoped>
.placeholder {
  min-height: 240px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.placeholder__title {
  font-size: 16px;
  font-weight: 600;
}
</style>
