<!-- 站点默认布局：顶部导航 + 路由出口 + 登录注册弹窗 + 全局气泡提示 -->
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterView } from 'vue-router'
import AppHeader from '../components/AppHeader.vue'
import AppToast from '../components/AppToast.vue'
import AuthDialog from '../components/AuthDialog.vue'
import { useAuthStore } from '../stores/auth'

const authStore = useAuthStore()

const authDialogVisible = ref(false)

onMounted(() => {
  void authStore.restore()
})
</script>

<template>
  <div class="layout">
    <AppHeader @open-auth="authDialogVisible = true" />
    <main class="layout__main">
      <RouterView />
    </main>
    <AuthDialog v-model:visible="authDialogVisible" />
    <AppToast />
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
}

.layout__main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>
