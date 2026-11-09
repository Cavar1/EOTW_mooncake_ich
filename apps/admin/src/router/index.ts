/** 路由表：登录页独立，其余页面挂在主界面布局下，统一走鉴权守卫 */
import { createRouter, createWebHistory } from 'vue-router'
import { authGuard } from './guard'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
    },
    {
      path: '/',
      component: () => import('../layouts/AdminLayout.vue'),
      children: [
        {
          path: '',
          name: 'home',
          component: () => import('../views/DashboardView.vue'),
          meta: { title: '概览' },
        },
        {
          path: 'docs',
          name: 'docs',
          component: () => import('../views/DocManageView.vue'),
          meta: { title: '文档管理' },
        },
        {
          path: 'doc-categories',
          name: 'docCategories',
          component: () => import('../views/DocCategoryManageView.vue'),
          meta: { title: '文档分类' },
        },
        {
          path: 'admins',
          name: 'admins',
          component: () => import('../views/AdminManageView.vue'),
          meta: { title: '管理员管理' },
        },
        {
          path: 'tokens',
          name: 'tokens',
          component: () => import('../views/TokenManageView.vue'),
          meta: { title: '会话管理' },
        },
        {
          path: 'users',
          name: 'users',
          component: () => import('../views/UserManageView.vue'),
          meta: { title: '用户管理' },
        },
        {
          path: 'user-tokens',
          name: 'userTokens',
          component: () => import('../views/UserTokenManageView.vue'),
          meta: { title: '用户会话' },
        },
        {
          path: 'conversations',
          name: 'conversations',
          component: () => import('../views/ConversationRecordsView.vue'),
          meta: { title: '对话记录' },
        },
        {
          path: 'read-stats',
          name: 'readStats',
          component: () => import('../views/InteractionReadsView.vue'),
          meta: { title: '文章浏览统计' },
        },
        {
          path: 'chat-stats',
          name: 'chatStats',
          component: () => import('../views/InteractionChatsView.vue'),
          meta: { title: '对话统计' },
        },
        {
          path: 'chat-prompts',
          name: 'chatPrompts',
          component: () => import('../views/ChatPromptManageView.vue'),
          meta: { title: '提示词管理' },
        },
        {
          path: 'checkins',
          name: 'checkins',
          component: () => import('../views/CheckinRecordsView.vue'),
          meta: { title: '打卡记录' },
        },
      ],
    },
  ],
})

router.beforeEach(authGuard)

export default router
