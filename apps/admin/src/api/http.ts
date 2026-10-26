/** 请求封装：基于 fetch 的轻量客户端，统一处理基础路径与错误 */
import type { ApiResponse } from '@mooncake/shared'

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

/** 发起 JSON 请求，返回后端统一响应结构 */
export async function request<T>(path: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  })

  if (!response.ok) {
    throw new Error(`请求失败：${response.status} ${response.statusText}`)
  }

  return (await response.json()) as ApiResponse<T>
}
