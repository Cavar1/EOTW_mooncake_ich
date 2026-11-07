/** 前台用户认证状态：令牌持久化、登录注册、状态恢复 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import * as authApi from '../api/auth'
import type { UserSelf } from '../api/auth'
import { writeStoredToken } from '../api/http'

/** 应用侧用户名与明文密码长度上限（对齐后端约束） */
export const NAME_MAX_LENGTH = 50
export const PASSWORD_MAX_LENGTH = 24

export const useAuthStore = defineStore('auth', () => {
  /** 当前登录用户，null 表示未登录 */
  const user = ref<UserSelf | null>(null)
  /** 是否已请求过状态恢复（避免重复查询） */
  const restored = ref(false)

  /** 已登录与否 */
  const loggedIn = ref(false)

  function markLoggedIn(current: UserSelf, token: string): void {
    user.value = current
    loggedIn.value = true
    writeStoredToken(token)
  }

  function markLoggedOut(): void {
    user.value = null
    loggedIn.value = false
    writeStoredToken(null)
  }

  /** 恢复登录状态：有本地令牌时查 /auth/status */
  async function restore(): Promise<void> {
    if (restored.value) return
    restored.value = true
    try {
      const data = await authApi.status()
      if (data.logged_in) {
        user.value = data.user
        loggedIn.value = true
      } else {
        writeStoredToken(null)
      }
    } catch {
      // 状态查询失败（网络异常等）视为未登录，不打扰用户
    }
  }

  /** 登录并持久化令牌 */
  async function login(name: string, password: string): Promise<void> {
    const data = await authApi.login(name, password)
    markLoggedIn(data.user, data.token)
  }

  /** 注册：不自动登录 */
  async function register(name: string, password: string): Promise<void> {
    await authApi.register(name, password)
  }

  /** 下线并使服务端令牌失效 */
  async function logout(): Promise<void> {
    try {
      await authApi.logout()
    } finally {
      markLoggedOut()
    }
  }

  return { user, loggedIn, restored, restore, login, register, logout, markLoggedOut }
})
