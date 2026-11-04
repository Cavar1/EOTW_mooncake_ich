<!-- 管理后台根组件：全局主题与消息/对话框提供者 -->
<script setup lang="ts">
import { NConfigProvider, NDialogProvider, NMessageProvider, dateZhCN, zhCN } from 'naive-ui'
import type { GlobalThemeOverrides } from 'naive-ui'

/** 扁平化、直角、单主色的简约主题 */
const themeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#8c4a2f',
    primaryColorHover: '#a35c3c',
    primaryColorPressed: '#743b22',
    primaryColorSuppl: '#a35c3c',
    borderRadius: '0',
    borderRadiusSmall: '0',
  },
}
</script>

<template>
  <NConfigProvider :theme-overrides="themeOverrides" :locale="zhCN" :date-locale="dateZhCN">
    <NDialogProvider>
      <NMessageProvider>
        <RouterView />
      </NMessageProvider>
    </NDialogProvider>
  </NConfigProvider>
</template>
