<!-- 用户会话：活跃令牌分页 + 用户筛选 + 吊销会话 -->
<script setup lang="ts">
import { NButton, NDataTable, NEllipsis, NSelect, NSpace, useDialog, useMessage } from 'naive-ui'
import type { DataTableColumns, SelectOption } from 'naive-ui'
import { computed, h, onMounted, ref } from 'vue'
import * as userTokensApi from '../api/userTokens'
import type { UserTokenDetail } from '../api/userTokens'
import * as usersApi from '../api/users'
import { getErrorMessage } from '../utils/error'
import { formatDateTime } from '../utils/format'

const message = useMessage()
const dialog = useDialog()

const pageSize = 20
const page = ref(1)
const total = ref(0)
const rows = ref<UserTokenDetail[]>([])
const loading = ref(false)
const userId = ref<number | null>(null)
const userOptions = ref<SelectOption[]>([])

const columns = computed<DataTableColumns<UserTokenDetail>>(() => [
  { title: '用户', key: 'userName', width: 140 },
  {
    title: '令牌',
    key: 'tokenPrefix',
    width: 140,
    render: (row) => `${row.tokenPrefix}…`,
  },
  { title: '登录 IP', key: 'loginIp', width: 140, render: (row) => row.loginIp ?? '-' },
  {
    title: '客户端',
    key: 'loginUa',
    render: (row) =>
      h(NEllipsis, { style: 'max-width: 220px' }, { default: () => row.loginUa ?? '-' }),
  },
  {
    title: '登录时间',
    key: 'createTime',
    width: 160,
    render: (row) => formatDateTime(row.createTime),
  },
  {
    title: '最近活跃',
    key: 'lastActiveTime',
    width: 160,
    render: (row) => formatDateTime(row.lastActiveTime),
  },
  {
    title: '过期时间',
    key: 'expireTime',
    width: 160,
    render: (row) => formatDateTime(row.expireTime),
  },
  { title: '操作', key: 'actions', width: 100, render: renderActions },
])

const pagination = computed(() => ({
  page: page.value,
  pageSize,
  itemCount: total.value,
  showSizePicker: false,
}))

async function loadUserOptions(): Promise<void> {
  try {
    const result = await usersApi.listUsers(1, 100)
    userOptions.value = result.list.map((user) => ({ label: user.name, value: user.id }))
  } catch {
    // 筛选选项加载失败不影响会话列表本身
  }
}

async function loadList(): Promise<void> {
  loading.value = true
  try {
    const result = await userTokensApi.listUserTokens(
      page.value,
      pageSize,
      userId.value ?? undefined,
    )
    rows.value = result.list
    total.value = result.total
  } catch (err) {
    message.error(getErrorMessage(err, '加载用户会话失败'))
  } finally {
    loading.value = false
  }
}

function onFilterChange(): void {
  page.value = 1
  void loadList()
}

function confirmRevoke(row: UserTokenDetail): void {
  dialog.warning({
    title: '吊销会话',
    content: `确定吊销用户「${row.userName}」的会话「${row.tokenPrefix}…」吗？该令牌将立即失效。`,
    positiveText: '吊销',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await userTokensApi.revokeUserToken(row.id)
        message.success('已吊销')
        if (rows.value.length === 1 && page.value > 1) {
          page.value -= 1
        }
        await loadList()
      } catch (err) {
        message.error(getErrorMessage(err, '吊销失败'))
      }
    },
  })
}

function renderActions(row: UserTokenDetail) {
  return h(
    NButton,
    { size: 'tiny', type: 'error', ghost: true, onClick: () => confirmRevoke(row) },
    { default: () => '吊销' },
  )
}

function onPageChange(next: number): void {
  page.value = next
  void loadList()
}

onMounted(() => {
  void loadUserOptions()
  void loadList()
})
</script>

<template>
  <section class="panel">
    <div class="panel__head">
      <div>
        <span class="panel__title">用户会话</span>
        <p class="panel__desc">共 {{ total }} 个活跃用户会话，吊销后该令牌立即失效</p>
      </div>
      <NSpace align="center">
        <NSelect
          v-model:value="userId"
          :options="userOptions"
          clearable
          filterable
          placeholder="全部用户"
          style="width: 180px"
          @update:value="onFilterChange"
        />
      </NSpace>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(row: UserTokenDetail) => row.id"
      @update:page="onPageChange"
    />
  </section>
</template>
