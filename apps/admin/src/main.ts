/** 应用入口：装配 Pinia、路由并挂载根组件 */
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { initAuthToken, setUnauthorizedHandler } from './api/http'
import router from './router'
import { useAuthStore } from './stores/auth'
import './styles/main.css'

const pinia = createPinia()
const app = createApp(App)

initAuthToken()
setUnauthorizedHandler(() => {
  useAuthStore(pinia).clearSession()
  void router.replace({ name: 'login' })
})

app.use(pinia)
app.use(router)

app.mount('#app')
