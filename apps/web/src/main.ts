/** 应用入口：装配 Pinia、路由、用户令牌恢复与鉴权失效回调 */
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { initAuthToken, setUnauthorizedHandler } from './api/http'
import router from './router'
import { useAuthStore } from './stores/auth'
import './styles/main.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

initAuthToken()
setUnauthorizedHandler(() => useAuthStore().markLoggedOut())

app.mount('#app')
