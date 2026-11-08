/** 气泡提示工具测试：同文案去重、自动消失与手动关闭 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissToast, showToast, toastItems } from '../../src/utils/toast'

/** 清理全局队列与计时器 */
function clearAll(): void {
  const snapshot = [...toastItems]
  snapshot.forEach((item) => dismissToast(item.id))
}

beforeEach(() => {
  clearAll()
})

afterEach(() => {
  clearAll()
  vi.useRealTimers()
})

describe('toast', () => {
  it('相同类型与文案复用同一条气泡', () => {
    showToast('网络异常', 'error', 0)
    showToast('网络异常', 'error', 0)
    expect(toastItems).toHaveLength(1)

    showToast('网络异常', 'info', 0)
    expect(toastItems).toHaveLength(2)
  })

  it('到时自动消失', () => {
    vi.useFakeTimers()
    showToast('已退出登录', 'info', 100)
    expect(toastItems).toHaveLength(1)

    vi.advanceTimersByTime(100)
    expect(toastItems).toHaveLength(0)
  })

  it('可手动关闭', () => {
    const id = showToast('会话加载失败', 'error', 0)
    dismissToast(id)
    expect(toastItems).toHaveLength(0)
  })
})
