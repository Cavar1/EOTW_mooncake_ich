/** 业务错误类型：code 同时作为 HTTP 状态码与统一信封的业务码 */
export class BusinessError extends Error {
  /** 业务码（与 HTTP 状态码一致） */
  readonly code: number

  constructor(code: number, message: string) {
    super(message)
    this.name = 'BusinessError'
    this.code = code
  }
}
