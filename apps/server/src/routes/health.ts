/** 健康检查路由：GET /api/health */
import { Router } from 'express'
import type { ApiResponse, HealthStatus } from '@mooncake/shared'

export const healthRouter = Router()

healthRouter.get('/health', (_req, res) => {
  const body: ApiResponse<HealthStatus> = {
    code: 0,
    message: 'ok',
    data: {
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    },
  }

  res.json(body)
})
