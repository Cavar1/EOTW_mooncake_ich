/** 路由守卫：未登录跳登录页，已登录不再进入登录页 */
import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router'
import { useAuthStore } from '../stores/auth'

/** 全局前置守卫 */
export async function authGuard(to: RouteLocationNormalized): Promise<boolean | RouteLocationRaw> {
  const auth = useAuthStore()

  if (to.name === 'login') {
    if (!auth.token) {
      return true
    }
    if (auth.admin || (await auth.restore())) {
      return { name: 'home' }
    }
    return true
  }

  if (!auth.token) {
    return { name: 'login' }
  }
  if (!auth.admin && !(await auth.restore())) {
    return { name: 'login' }
  }
  return true
}
