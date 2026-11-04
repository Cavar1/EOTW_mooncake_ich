/** 登录状态 store 测试：登录、恢复、退出与本地存储 */
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  status: vi.fn(),
}))

import * as authApi from '../../src/api/auth'
import { TOKEN_STORAGE_KEY, initAuthToken } from '../../src/api/http'
import { useAuthStore } from '../../src/stores/auth'

const admin = { id: 1, name: 'admin', createTime: '2026-11-04T00:00:00.000Z' }

describe('useAuthStore', () => {
  beforeEach(() => {
    localStorage.clear()
    initAuthToken()
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('登录成功后保存令牌与管理员信息', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ token: 'token-1', admin })
    const store = useAuthStore()

    await store.login('admin', 'secret')

    expect(store.token).toBe('token-1')
    expect(store.admin).toEqual(admin)
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('token-1')
  })

  it('刷新后能用本地令牌恢复会话', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'token-2')
    initAuthToken()
    vi.mocked(authApi.status).mockResolvedValue({ logged_in: true, admin })
    const store = useAuthStore()

    await expect(store.restore()).resolves.toBe(true)
    expect(store.admin).toEqual(admin)
  })

  it('令牌失效时清理本地会话', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'token-3')
    initAuthToken()
    vi.mocked(authApi.status).mockResolvedValue({ logged_in: false, admin: null })
    const store = useAuthStore()

    await expect(store.restore()).resolves.toBe(false)
    expect(store.token).toBeNull()
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('退出登录无论服务端结果如何都清理本地会话', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ token: 'token-4', admin })
    vi.mocked(authApi.logout).mockRejectedValue(new Error('网络异常'))
    const store = useAuthStore()
    await store.login('admin', 'secret')

    await store.logout()

    expect(store.token).toBeNull()
    expect(store.admin).toBeNull()
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })
})
