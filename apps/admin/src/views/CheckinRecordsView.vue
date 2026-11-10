<!-- 打卡记录：完成打卡总人数 + 完成记录分页列表，可按用户 ID 筛选 -->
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
const totalCheckins = ref(0)
const rows = ref<interactionsApi.CheckinStatsPage['list']>([])
const loading = ref(false)
const userIdInput = ref('')
const userId = ref<number | undefined>(undefined)

const columns = computed<DataTableColumns<interactionsApi.CheckinStatsPage['list'][number]>>(() => [
  { title: '用户 ID', key: 'userId', width: 100 },
  {
    title: '用户名',
    key: 'userName',
    width: 200,
    ellipsis: tableEllipsis,
    render: (row) => row.userName ?? '-',
  },
  {
    title: '完成时间',
    key: 'checkinTime',
    width: 160,
    render: (row) => formatDateTime(row.checkinTime),
  },
])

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
    const result = await interactionsApi.getCheckinStats(page.value, pageSize, userId.value)
    if (requestId !== latestRequest) {
      return
    }
    rows.value = result.list
    total.value = result.total
    totalCheckins.value = result.summary.totalCheckins
  } catch (err) {
    if (requestId === latestRequest) {
      message.error(getErrorMessage(err, '加载打卡记录失败'))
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
        <span class="panel__title">打卡记录</span>
        <p class="panel__desc">共 {{ total }} 条完成记录，每人永久一次</p>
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
        <span class="stats__num">{{ totalCheckins }}</span>
        <span class="stats__label">完成打卡人数</span>
      </div>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="
        (row: interactionsApi.CheckinStatsPage['list'][number]) => row.userId + row.checkinTime
      "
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
