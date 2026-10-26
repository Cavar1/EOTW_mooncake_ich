<!-- 管理后台根组件：布局骨架与路由出口 -->
<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="layout">
    <header class="layout__header">
      <strong class="layout__brand">{{ 'Mooncake ICH · 管理后台' }}</strong>
      <nav class="layout__nav">
        <RouterLink to="/">首页</RouterLink>
      </nav>
    </header>

    <main class="layout__main">
      <RouterView />
    </main>
  </div>
</template>
