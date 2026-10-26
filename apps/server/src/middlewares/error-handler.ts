/** 统一错误处理中间件：兜住所有未捕获异常，避免进程退出 */
import type { ErrorRequestHandler } from 'express'
import type { ApiResponse } from '@mooncake/shared'

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const body: ApiResponse<null> = {
    code: 500,
    message: err instanceof Error ? err.message : '服务器内部错误',
    data: null,
  }

  console.error('[server] 未处理的错误：', err)
  res.status(500).json(body)
}
