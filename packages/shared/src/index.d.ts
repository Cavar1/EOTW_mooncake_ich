/**
 * 前后端共享的类型定义入口
 *
 * 本包为纯类型包（仅 .d.ts），不产出任何运行时文件，
 * 因此前后端都无需额外构建步骤即可直接引用。
 */

/** 后端统一响应结构 */
export interface ApiResponse<T = unknown> {
  /** 业务状态码，0 表示成功 */
  code: number
  /** 提示信息 */
  message: string
  /** 业务数据 */
  data: T
}

/** 健康检查结果 */
export interface HealthStatus {
  status: 'ok'
  /** 进程已运行秒数 */
  uptime: number
  /** ISO 格式时间戳 */
  timestamp: string
}
