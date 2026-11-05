<!-- 概览页：欢迎信息、后端状态与常用入口 -->
<script setup lang="ts">
import { NButton, } from 'naive-ui'
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()

onMounted(() => {
  
})
</script>

<template>
  <section class="dashboard">
    <div class="panel">
      <h2 class="dashboard__title">你好，{{ auth.admin?.name ?? '管理员' }}</h2>
      <p class="panel__desc">这里是「月饼映匠心」管理后台，可在此管理平台内容。</p>
    </div>

    <div class="panel">
      <span class="panel__title">常用入口</span>
      <div class="dashboard__links">
        <NButton size="small" @click="router.push('/docs')">文档管理</NButton>
        <NButton size="small" @click="router.push('/admins')">管理员管理</NButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dashboard {
  display: grid;
  gap: 16px;
}

.dashboard__title {
  margin-bottom: 6px;
  font-size: 18px;
  font-weight: 600;
}

.dashboard__links {
  display: flex;
  gap: 10px;
  margin-top: 12px;
}
</style>
