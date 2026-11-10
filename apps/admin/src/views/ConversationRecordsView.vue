<!-- 对话记录：会话分页（可按用户筛选） + 详情抽屉（消息全过程） + 删除确认 -->
<script setup lang="ts">
import {
  NButton,
  NCollapse,
  NCollapseItem,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NEmpty,
  NInput,
  NSpace,
  NSpin,
  NTag,
  useDialog,
  useMessage,
} from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { computed, h, onMounted, ref } from 'vue'
import * as chatApi from '../api/chat'
import type { AdminChatMessage, ChatMessageRole, ChatMessageStatus, ChatSession } from '../api/chat'
import { getErrorMessage } from '../utils/error'
import { formatDateTime } from '../utils/format'
import { tableEllipsis } from '../utils/table'

/** 消息角色对应的中文名 */
const ROLE_LABELS: Record<ChatMessageRole, string> = {
  user: '用户',
  assistant: '助手',
  tool: '工具',
}

const message = useMessage()
const dialog = useDialog()

const pageSize = 20
const page = ref(1)
const total = ref(0)
const rows = ref<ChatSession[]>([])
const loading = ref(false)
const userIdInput = ref('')
const userId = ref<number | undefined>(undefined)

const drawerVisible = ref(false)
const detailLoading = ref(false)
const detailSession = ref<ChatSession | null>(null)
const detailMessages = ref<AdminChatMessage[]>([])
const activeSessionId = ref<number | null>(null)

const drawerTitle = computed(() =>
  detailSession.value
    ? `会话 #${detailSession.value.id} · 用户 ${detailSession.value.userId}`
    : '会话详情',
)

const columns = computed<DataTableColumns<ChatSession>>(() => [
  { title: 'ID', key: 'id', width: 70 },
  { title: '用户 ID', key: 'userId', width: 100 },
  {
    title: '标题',
    key: 'title',
    ellipsis: tableEllipsis,
    render: (row) => row.title || '-',
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 160,
    render: (row) => formatDateTime(row.createTime),
  },
  {
    title: '更新时间',
    key: 'updateTime',
    width: 160,
    render: (row) => formatDateTime(row.updateTime),
  },
  { title: '操作', key: 'actions', width: 140, render: renderActions },
])

const pagination = computed(() => ({
  page: page.value,
  pageSize,
  itemCount: total.value,
  showSizePicker: false,
}))

async function loadList(): Promise<void> {
  loading.value = true
  try {
    const result = await chatApi.listSessions(page.value, pageSize, userId.value)
    rows.value = result.list
    total.value = result.total
  } catch (err) {
    message.error(getErrorMessage(err, '加载对话记录失败'))
  } finally {
    loading.value = false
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

async function openDetail(row: ChatSession): Promise<void> {
  activeSessionId.value = row.id
  detailSession.value = row
  detailMessages.value = []
  drawerVisible.value = true
  detailLoading.value = true
  try {
    const detail = await chatApi.getSessionDetail(row.id)
    detailSession.value = detail.session
    detailMessages.value = detail.messages
  } catch (err) {
    message.error(getErrorMessage(err, '读取会话详情失败'))
  } finally {
    detailLoading.value = false
  }
}

function confirmDelete(row: ChatSession): void {
  dialog.warning({
    title: '删除会话',
    content: `确定删除会话「${row.title || `#${row.id}`}」吗？删除后将不再显示，消息与有效对话统计会保留。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await chatApi.deleteSession(row.id)
        message.success('已删除')
        if (activeSessionId.value === row.id) {
          drawerVisible.value = false
        }
        if (rows.value.length === 1 && page.value > 1) {
          page.value -= 1
        }
        await loadList()
      } catch (err) {
        message.error(getErrorMessage(err, '删除会话失败'))
      }
    },
  })
}

function roleLabel(role: ChatMessageRole): string {
  return ROLE_LABELS[role] ?? role
}

function statusLabel(status: ChatMessageStatus): string {
  if (status === 'streaming') {
    return '生成中'
  }
  if (status === 'aborted') {
    return '已中断'
  }
  return '已完成'
}

function statusTagType(status: ChatMessageStatus): 'warning' | 'error' {
  return status === 'aborted' ? 'error' : 'warning'
}

function renderActions(row: ChatSession) {
  return h(
    NSpace,
    { size: 4 },
    {
      default: () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', ghost: true, onClick: () => void openDetail(row) },
          { default: () => '查看' },
        ),
        h(
          NButton,
          { size: 'tiny', type: 'error', ghost: true, onClick: () => confirmDelete(row) },
          { default: () => '删除' },
        ),
      ],
    },
  )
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
        <span class="panel__title">对话记录</span>
        <p class="panel__desc">
          共 {{ total }} 个会话，可查看用户提问、回答、思维链与工具调用全过程
        </p>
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

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(row: ChatSession) => row.id"
      @update:page="onPageChange"
    />

    <NDrawer v-model:show="drawerVisible" :width="720" placement="right">
      <NDrawerContent :title="drawerTitle" closable>
        <NSpin :show="detailLoading">
          <NEmpty v-if="!detailMessages.length" description="该会话暂无消息" />
          <div v-else class="messages">
            <div
              v-for="msg in detailMessages"
              :key="msg.id"
              :class="['message', `message--${msg.role}`]"
            >
              <div class="message__head">
                <span class="message__role">{{ roleLabel(msg.role) }}</span>
                <span>#{{ msg.seq }}</span>
                <NTag
                  v-if="msg.status !== 'done'"
                  size="small"
                  :type="statusTagType(msg.status)"
                  :bordered="false"
                >
                  {{ statusLabel(msg.status) }}
                </NTag>
                <span class="message__time">{{ formatDateTime(msg.createTime) }}</span>
              </div>

              <div v-if="msg.role === 'tool'" class="message__tool-id">
                toolCallId：{{ msg.toolCallId ?? '-' }}
              </div>

              <pre class="message__content">{{ msg.content || '（空内容）' }}</pre>

              <NCollapse v-if="msg.reasoning" class="message__reasoning">
                <NCollapseItem title="思维链" name="reasoning">
                  <pre class="message__content">{{ msg.reasoning }}</pre>
                </NCollapseItem>
              </NCollapse>
            </div>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </section>
</template>

<style scoped>
.messages {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.message {
  padding: 10px 12px;
  border: 1px solid #e0e0e0;
}

.message--user {
  background: #faf6f3;
  border-color: #e6d5c9;
}

.message--assistant {
  background: #ffffff;
}

.message--tool {
  background: #f4f4f4;
  border-style: dashed;
}

.message__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 12px;
  color: #8c8c8c;
}

.message__role {
  font-weight: 600;
  color: #262626;
}

.message__time {
  margin-left: auto;
}

.message__tool-id {
  margin-bottom: 6px;
  font-size: 12px;
  color: #8c4a2f;
  word-break: break-all;
}

.message__content {
  margin: 0;
  font: inherit;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.message__reasoning {
  margin-top: 8px;
}
</style>
