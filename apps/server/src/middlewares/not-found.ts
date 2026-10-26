/** 404 兜底中间件：未匹配到任何路由时返回统一结构 */
import type { RequestHandler } from 'express'
import type { ApiResponse } from '@mooncake/shared'

export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ApiResponse<null> = {
    code: 404,
    message: `接口不存在：${req.method} ${req.originalUrl}`,
    data: null,
  }

  res.status(404).json(body)
}
