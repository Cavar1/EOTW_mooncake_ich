<!-- 对话统计：有效对话汇总数字 + 每用户次数排行，可按用户 ID 看其有效对话明细 -->
<script setup lang="ts">
import { NButton, NDataTable, NInput, NSpace, useMessage } from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { computed, onMounted, ref } from 'vue'
import * as interactionsApi from '../api/interactions'
import { getErrorMessage } from '../utils/error'
import { formatDateTime } from '../utils/format'
import { tableEllipsis } from '../utils/table'

const message = useMessage()

const pageSize = 20
const page = ref(1)
const total = ref(0)
const stats = ref<interactionsApi.ChatStats | null>(null)
const loading = ref(false)
const userIdInput = ref('')
const userId = ref<number | undefined>(undefined)

/** 表格行：排行与明细两种形态字段取并集，按 mode 取用 */
interface ChatRow {
  userId?: number
  userName?: string | null
  chatCount?: number
  lastChatTime?: string
  messageId?: number
  chatTime?: string
}

const rows = computed<ChatRow[]>(() => stats.value?.list ?? [])
const isRecords = computed(() => stats.value?.mode === 'records')

const desc = computed(() =>
  isRecords.value ? `共 ${total.value} 条有效对话记录` : `共 ${total.value} 位用户完成过有效对话`,
)

const columns = computed<DataTableColumns<ChatRow>>(() => {
  if (isRecords.value) {
    return [
      { title: '消息 ID', key: 'messageId', width: 110 },
      {
        title: '完成时间',
        key: 'chatTime',
        width: 160,
        render: (row) => formatDateTime(row.chatTime ?? ''),
      },
    ]
  }
  return [
    { title: '用户 ID', key: 'userId', width: 100 },
    {
      title: '用户名',
      key: 'userName',
      width: 160,
      ellipsis: tableEllipsis,
      render: (row) => row.userName ?? '-',
    },
    { title: '有效对话次数', key: 'chatCount', width: 120 },
    {
      title: '最后对话时间',
      key: 'lastChatTime',
      width: 160,
      render: (row) => formatDateTime(row.lastChatTime ?? ''),
    },
  ]
})

const pagination = computed(() => ({
  page: page.value,
  pageSize,
  itemCount: total.value,
  showSizePicker: false,
}))

let latestRequest = 0

async function loadList(): Promise<void> {
  const requestId = ++latestRequest
  loading.value = true
  try {
    const result = await interactionsApi.getChatStats(page.value, pageSize, userId.value)
    if (requestId !== latestRequest) {
      return
    }
    stats.value = result
    total.value = result.total
  } catch (err) {
    if (requestId === latestRequest) {
      message.error(getErrorMessage(err, '加载对话统计失败'))
    }
  } finally {
    if (requestId === latestRequest) {
      loading.value = false
    }
  }
}

/** 按用户 ID 筛选，非法输入不发起请求 */
function onFilterQuery(): void {
  const raw = userIdInput.value.trim()
  if (!raw) {
    userId.value = undefined
  } else {
    const value = Number(raw)
    if (!Number.isInteger(value) || value <= 0) {
      message.warning('请输入有效的用户 ID')
      return
    }
    userId.value = value
  }
  page.value = 1
  void loadList()
}

function onPageChange(next: number): void {
  page.value = next
  void loadList()
}

onMounted(() => {
  void loadList()
})
</script>

<template>
  <section class="panel">
    <div class="panel__head">
      <div>
        <span class="panel__title">对话统计</span>
        <p class="panel__desc">{{ desc }}，统计口径为有效对话（助手回复生成完毕）</p>
      </div>
      <NSpace align="center">
        <NInput
          v-model:value="userIdInput"
          clearable
          placeholder="按用户 ID 筛选"
          style="width: 160px"
          @keyup.enter="onFilterQuery"
          @clear="onFilterQuery"
        />
        <NButton type="primary" ghost @click="onFilterQuery">查询</NButton>
      </NSpace>
    </div>

    <div class="stats">
      <div class="stats__item">
        <span class="stats__num">{{ stats?.summary.totalChats ?? 0 }}</span>
        <span class="stats__label">有效对话次数</span>
      </div>
      <div class="stats__item">
        <span class="stats__num">{{ stats?.summary.chatUserCount ?? 0 }}</span>
        <span class="stats__label">参与用户</span>
      </div>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(row: ChatRow) => row.messageId ?? row.userId ?? 0"
      @update:page="onPageChange"
    />
  </section>
</template>

<style scoped>
.stats {
  display: flex;
  gap: 32px;
  margin-bottom: 16px;
}

.stats__item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stats__num {
  font-size: 22px;
  font-weight: 600;
  color: #8c4a2f;
}

.stats__label {
  font-size: 12px;
  color: #8c8c8c;
}
</style>
