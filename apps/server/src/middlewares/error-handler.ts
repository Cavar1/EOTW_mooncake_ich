/** 统一错误处理中间件：业务错误按自身状态码返回，其余兜底 500 */
import type { ErrorRequestHandler } from 'express'
import type { ApiResponse } from '@mooncake/shared'
import { BusinessError } from '../service/errors.js'

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const isBusiness = err instanceof BusinessError

  if (!isBusiness) {
    console.error('[server] 未处理的错误：', err)
  }

  const body: ApiResponse<null> = {
    code: isBusiness ? err.code : 500,
    message: err instanceof Error ? err.message : '服务器内部错误',
    data: null,
  }

  res.status(body.code).json(body)
}
