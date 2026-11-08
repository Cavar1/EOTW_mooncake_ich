/** 应用入口：装配 Pinia、路由、用户令牌恢复与鉴权失效回调 */
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { initAuthToken, setUnauthorizedHandler } from './api/http'
import router from './router'
import { useAuthStore } from './stores/auth'
import { toast } from './utils/toast'
import './styles/main.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

initAuthToken()
setUnauthorizedHandler(() => {
  const authStore = useAuthStore()
  // 仅在原本处于登录态时提示，避免未登录请求 401 时打扰用户
  if (authStore.loggedIn) toast.error('登录已过期，请重新登录')
  authStore.markLoggedOut()
})

app.mount('#app')
