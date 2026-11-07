/** 用户认证状态测试：登录注册、状态恢复、令牌持久化 */
import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const login = vi.fn()
const register = vi.fn()
const logout = vi.fn()
const status = vi.fn()

vi.mock('../../src/api/auth', () => ({
  login: (...args: unknown[]) => login(...args),
  register: (...args: unknown[]) => register(...args),
  logout: (...args: unknown[]) => logout(...args),
  status: (...args: unknown[]) => status(...args),
}))

import { useAuthStore } from '../../src/stores/auth'

let pinia: Pinia

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  vi.clearAllMocks()
})

describe('useAuthStore', () => {
  it('登录成功写入令牌与用户信息', async () => {
    login.mockResolvedValue({ token: 'tk-1', user: { id: 1, name: '阿饼' } })
    const store = useAuthStore()
    await store.login('阿饼', 'pwd')
    expect(store.loggedIn).toBe(true)
    expect(store.user?.name).toBe('阿饼')
    expect(localStorage.getItem('mooncake_user_token')).toBe('tk-1')
  })

  it('注册不自动登录', async () => {
    register.mockResolvedValue({ id: 2, name: '新用户' })
    const store = useAuthStore()
    await store.register('新用户', 'pwd')
    expect(register).toHaveBeenCalledWith('新用户', 'pwd')
    expect(store.loggedIn).toBe(false)
    expect(localStorage.getItem('mooncake_user_token')).toBeNull()
  })

  it('下线清除令牌与用户', async () => {
    login.mockResolvedValue({ token: 'tk-2', user: { id: 1, name: '阿饼' } })
    const store = useAuthStore()
    await store.login('阿饼', 'pwd')
    logout.mockResolvedValue(undefined)
    await store.logout()
    expect(logout).toHaveBeenCalledOnce()
    expect(store.loggedIn).toBe(false)
    expect(store.user).toBeNull()
    expect(localStorage.getItem('mooncake_user_token')).toBeNull()
  })

  it('恢复状态：有效令牌回填用户，无效令牌清空存储', async () => {
    localStorage.setItem('mooncake_user_token', 'tk-3')
    status.mockResolvedValue({ logged_in: true, user: { id: 3, name: '老用户' } })
    const store = useAuthStore()
    await store.restore()
    expect(status).toHaveBeenCalledOnce()
    expect(store.loggedIn).toBe(true)
    expect(store.user?.name).toBe('老用户')
  })

  it('恢复状态：logged_in 为 false 时清除本地令牌', async () => {
    localStorage.setItem('mooncake_user_token', 'tk-4')
    status.mockResolvedValue({ logged_in: false, user: null })
    const store = useAuthStore()
    await store.restore()
    expect(store.loggedIn).toBe(false)
    expect(localStorage.getItem('mooncake_user_token')).toBeNull()
  })

  it('恢复状态：接口异常视为未登录且不重复恢复', async () => {
    localStorage.setItem('mooncake_user_token', 'tk-5')
    status.mockRejectedValue(new Error('network'))
    const store = useAuthStore()
    await store.restore()
    expect(store.loggedIn).toBe(false)
    await store.restore()
    expect(status).toHaveBeenCalledOnce()
  })
})
