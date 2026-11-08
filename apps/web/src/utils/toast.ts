/** 全局气泡提示：模块级队列、自动消失与同文案去重 */
import { reactive } from 'vue'

/** 气泡类型：普通 / 成功 / 错误 */
export type ToastType = 'info' | 'success' | 'error'

/** 单条气泡 */
export interface ToastItem {
  id: number
  type: ToastType
  message: string
}

/** 当前展示中的气泡（组件读取，修改请走 showToast / dismissToast） */
export const toastItems = reactive<ToastItem[]>([])

/** 默认展示时长（毫秒） */
const DEFAULT_DURATION = 3200

const timers = new Map<number, ReturnType<typeof setTimeout>>()
let nextId = 1

/** 重置某条气泡的自动消失计时 */
function schedule(id: number, duration: number): void {
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  if (duration <= 0) return
  timers.set(
    id,
    setTimeout(() => dismissToast(id), duration),
  )
}

/** 关闭一条气泡 */
export function dismissToast(id: number): void {
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
  const index = toastItems.findIndex((item) => item.id === id)
  if (index !== -1) toastItems.splice(index, 1)
}

/**
 * 展示一条气泡。相同类型与相同文案的气泡会复用并重新计时，
 * 避免多个请求同时失败时刷屏。
 */
export function showToast(
  message: string,
  type: ToastType = 'info',
  duration = DEFAULT_DURATION,
): number {
  const text = message.trim()
  if (!text) return 0
  const existing = toastItems.find((item) => item.type === type && item.message === text)
  if (existing) {
    schedule(existing.id, duration)
    return existing.id
  }
  const id = nextId++
  toastItems.push({ id, type, message: text })
  schedule(id, duration)
  return id
}

/** 便捷入口 */
export const toast = {
  show: showToast,
  info: (message: string, duration?: number) => showToast(message, 'info', duration),
  success: (message: string, duration?: number) => showToast(message, 'success', duration),
  error: (message: string, duration?: number) => showToast(message, 'error', duration),
  dismiss: dismissToast,
}
