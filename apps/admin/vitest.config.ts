/** 管理后台测试配置：jsdom 环境 + Vue SFC 支持 */
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue()],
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
