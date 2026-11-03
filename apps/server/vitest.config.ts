/** 后端测试配置：Node 环境，tests/ 下的 *.test.ts */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: 'server',
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
