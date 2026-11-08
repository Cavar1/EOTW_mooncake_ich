/** 请求封装：注入用户令牌、解析统一响应信封、处理鉴权失效（对齐管理端） */
import type { ApiResponse } from '@mooncake/shared'

/** API 根地址（流式请求复用同一来源） */
export const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

/** 本地存储中保存用户令牌的键 */
export const TOKEN_STORAGE_KEY = 'mooncake_user_token'

/** 当前内存中的令牌，随登录状态变化更新 */
let authToken: string | null = null

/** 鉴权失效（401）时的回调，由应用入口注入 */
let unauthorizedHandler: (() => void) | null = null

/** 读取本地保存的令牌 */
export function readStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY)
}

/** 写入（或清除）令牌，同时同步内存副本 */
export function writeStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
  }
  authToken = token
}

/** 启动时把本地令牌载入内存 */
export function initAuthToken(): void {
  authToken = readStoredToken()
}

/** 注册鉴权失效回调 */
export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler
}

/** 读取当前内存中的令牌（流式请求需自行注入 Authorization） */
export function getAuthToken(): string | null {
  return authToken
}

/** 接口错误：带 HTTP 状态码与后端提示信息 */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** 请求选项：在原生的 RequestInit 上追加查询参数 */
export type RequestOptions = RequestInit & {
  query?: Record<string, string | number | undefined | null>
}

/** 拼接查询字符串 */
function buildUrl(path: string, query?: RequestOptions['query']): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) {
      search.set(key, String(value))
    }
  }
  const queryString = search.toString()
  return `${BASE_URL}${path}${queryString ? `?${queryString}` : ''}`
}

/** 发起 JSON 请求，成功时返回后端统一响应结构 */
export async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponse<T>> {
  const { query, ...init } = options
  const response = await fetch(buildUrl(path, query), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(init.headers ?? {}),
    },
  })

  let payload: ApiResponse<T> | null = null
  try {
    payload = (await response.json()) as ApiResponse<T>
  } catch {
    payload = null
  }

  if (!response.ok || (payload && payload.code !== 0)) {
    if (response.status === 401) {
      writeStoredToken(null)
      unauthorizedHandler?.()
    }
    throw new ApiError(response.status, payload?.message || `请求失败：${response.status}`)
  }

  return payload as ApiResponse<T>
}
