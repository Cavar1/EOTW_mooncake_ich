/** 路由守卫测试：未登录跳登录页，已登录放行 */
import { createPinia, setActivePinia } from 'pinia'
import type { RouteLocationNormalized } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  status: vi.fn(),
}))

import * as authApi from '../../src/api/auth'
import { TOKEN_STORAGE_KEY, initAuthToken } from '../../src/api/http'
import { authGuard } from '../../src/router/guard'
import { useAuthStore } from '../../src/stores/auth'

const admin = { id: 1, name: 'admin', createTime: '2026-11-04T00:00:00.000Z' }

function makeRoute(name: string): RouteLocationNormalized {
  return { name } as RouteLocationNormalized
}

describe('authGuard', () => {
  beforeEach(() => {
    localStorage.clear()
    initAuthToken()
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('未登录访问受保护页面时跳转登录页', async () => {
    expect(await authGuard(makeRoute('docs'))).toEqual({ name: 'login' })
  })

  it('已登录访问受保护页面时放行', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'token-1')
    initAuthToken()
    vi.mocked(authApi.status).mockResolvedValue({ logged_in: true, admin })
    useAuthStore()

    expect(await authGuard(makeRoute('docs'))).toBe(true)
  })

  it('令牌失效时跳转登录页', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'token-2')
    initAuthToken()
    vi.mocked(authApi.status).mockResolvedValue({ logged_in: false, admin: null })
    useAuthStore()

    expect(await authGuard(makeRoute('docs'))).toEqual({ name: 'login' })
  })

  it('已登录访问登录页时重定向到概览', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'token-3')
    initAuthToken()
    vi.mocked(authApi.status).mockResolvedValue({ logged_in: true, admin })
    useAuthStore()

    expect(await authGuard(makeRoute('login'))).toEqual({ name: 'home' })
  })
})
