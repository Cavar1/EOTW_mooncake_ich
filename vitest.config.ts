/** 根测试配置：聚合 server/admin/web 三个子项目的 Vitest 配置 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      'apps/server/vitest.config.ts',
      'apps/admin/vitest.config.ts',
      'apps/web/vitest.config.ts',
    ],
  },
})
