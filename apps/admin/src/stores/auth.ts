/** 登录状态：令牌持久化、登录/下线、刷新后恢复会话 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as authApi from '../api/auth'
import type { AdminSelf } from '../api/auth'
import { readStoredToken, writeStoredToken } from '../api/http'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(readStoredToken())
  const admin = ref<AdminSelf | null>(null)
  const restoring = ref(false)

  const loggedIn = computed(() => token.value !== null && admin.value !== null)

  /** 清理本地会话 */
  function clearSession(): void {
    writeStoredToken(null)
    token.value = null
    admin.value = null
  }

  /** 登录成功后保存令牌与管理员信息 */
  async function login(name: string, password: string): Promise<void> {
    const result = await authApi.login(name, password)
    writeStoredToken(result.token)
    token.value = result.token
    admin.value = result.admin
  }

  /** 下线：通知服务端失效令牌，无论成功与否都清理本地会话 */
  async function logout(): Promise<void> {
    try {
      await authApi.logout()
    } catch {
      // 令牌可能已失效，本地照常清理
    } finally {
      clearSession()
    }
  }

  /** 用本地令牌向服务端校验并恢复会话，返回是否仍登录 */
  async function restore(): Promise<boolean> {
    if (!token.value) {
      return false
    }
    if (restoring.value) {
      return admin.value !== null
    }
    restoring.value = true
    try {
      const result = await authApi.status()
      if (!result.logged_in || !result.admin) {
        clearSession()
        return false
      }
      admin.value = result.admin
      return true
    } catch {
      clearSession()
      return false
    } finally {
      restoring.value = false
    }
  }

  return { token, admin, restoring, loggedIn, login, logout, restore, clearSession }
})
