/** 管理后台测试配置：jsdom 环境 + Vue SFC 支持（关闭资源 URL 转换，避免测试加载静态文件） */
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls: false } })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    name: 'admin',
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
})
