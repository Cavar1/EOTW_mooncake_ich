<!-- 管理后台首页：展示站点标题与后端连通状态 -->
<script setup lang="ts">
import { onMounted } from 'vue'
import { useAppStore } from '../stores/app'

const appStore = useAppStore()

onMounted(() => {
  void appStore.checkHealth()
})
</script>

<template>
  <section class="page">
    <h1>{{ appStore.title }}</h1>
    <p class="page__status">后端状态：{{ appStore.statusText }}</p>
    <button type="button" @click="appStore.checkHealth()">重新检测</button>
  </section>
</template>
