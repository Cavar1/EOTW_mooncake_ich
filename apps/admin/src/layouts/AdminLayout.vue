<!-- 主界面布局：顶栏（图标+标题/用户区）、左侧菜单、右侧内容区 -->
<script setup lang="ts">
import {
  NDropdown,
  NLayout,
  NLayoutContent,
  NLayoutHeader,
  NLayoutSider,
  NMenu,
  useMessage,
} from 'naive-ui'
import type { MenuOption } from 'naive-ui'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const appStore = useAppStore()
const message = useMessage()

const menuOptions: MenuOption[] = [
  { label: '概览', key: '/' },
  {
    label: '文档中心',
    key: 'group-docs',
    children: [
      { label: '文档管理', key: '/docs' },
      { label: '文档分类', key: '/doc-categories' },
    ],
  },
  {
    label: '系统管理',
    key: 'group-system',
    children: [
      { label: '管理员管理', key: '/admins' },
      { label: '会话管理', key: '/tokens' },
    ],
  },
  {
    label: '用户中心',
    key: 'group-users',
    children: [
      { label: '用户管理', key: '/users' },
      { label: '用户会话', key: '/user-tokens' },
    ],
  },
  {
    label: '数据记录',
    key: 'group-data',
    children: [
      { label: '对话记录', key: '/conversations' },
      { label: '文章浏览统计', key: '/read-stats' },
      { label: '对话统计', key: '/chat-stats' },
      { label: '提示词管理', key: '/chat-prompts' },
      { label: '打卡记录', key: '/checkins' },
    ],
  },
]

/** 分组菜单默认全部展开 */
const defaultExpandedKeys = ['group-docs', 'group-system', 'group-users', 'group-data']

const userOptions = [{ label: '退出登录', key: 'logout' }]

/** 当前菜单高亮项 */
const activeKey = computed(() => route.path)

function onMenuSelect(key: string): void {
  void router.push(key)
}

async function onUserSelect(key: string): Promise<void> {
  if (key !== 'logout') {
    return
  }
  await auth.logout()
  message.success('已退出登录')
  await router.replace({ name: 'login' })
}
</script>

<template>
  <NLayout class="app" style="height: 100vh">
    <NLayoutHeader bordered class="app-header">
      <div class="brand">
        <span class="brand__mark">月</span>
        <span class="brand__title">{{ appStore.title }}</span>
      </div>
      <NDropdown :options="userOptions" trigger="click" @select="onUserSelect">
        <button type="button" class="user">
          <span class="user__name">{{ auth.admin?.name ?? '未登录' }}</span>
          <span class="user__arrow">▾</span>
        </button>
      </NDropdown>
    </NLayoutHeader>

    <NLayout has-sider style="height: calc(100vh - 56px)">
      <NLayoutSider bordered :width="200" :native-scrollbar="false">
        <NMenu
          :options="menuOptions"
          :value="activeKey"
          :indent="20"
          :default-expanded-keys="defaultExpandedKeys"
          @update:value="onMenuSelect"
        />
      </NLayoutSider>
      <NLayoutContent content-style="padding: 20px" class="app-main">
        <RouterView />
      </NLayoutContent>
    </NLayout>
  </NLayout>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 20px;
  background: #ffffff;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand__mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  font-size: 14px;
  color: #ffffff;
  background: #8c4a2f;
}

.brand__title {
  font-size: 15px;
  font-weight: 600;
}

.user {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  font: inherit;
  font-size: 13px;
  color: #262626;
  background: transparent;
  border: 1px solid #e0e0e0;
  cursor: pointer;
}

.user:hover {
  background: #f4f4f4;
}

.user__arrow {
  color: #8c8c8c;
}

.app-main {
  background: #f4f4f4;
}
</style>
