/** 路由表：history 模式，首页 / 文档 / 详情 / 占位页 */
import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue'),
    },
    {
      path: '/docs',
      name: 'docs',
      component: () => import('../views/DocsView.vue'),
    },
    {
      path: '/docs/:id',
      name: 'doc-detail',
      component: () => import('../views/DocDetailView.vue'),
    },
    {
      path: '/qa',
      name: 'qa',
      component: () => import('../views/ComingSoonView.vue'),
      meta: { placeholderName: '提问' },
    },
    {
      path: '/checkin',
      name: 'checkin',
      component: () => import('../views/ComingSoonView.vue'),
      meta: { placeholderName: '签到' },
    },
  ],
})

export default router
