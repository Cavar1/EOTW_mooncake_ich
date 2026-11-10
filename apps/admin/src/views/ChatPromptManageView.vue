<!-- 提示词管理：分页列表 + 新增/编辑弹窗 + 启用切换 + 删除确认 -->
<script setup lang="ts">
import {
  NButton,
  NDataTable,
  NForm,
  NFormItem,
  NInput,
  NModal,
  NSpace,
  NTag,
  useDialog,
  useMessage,
} from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { computed, h, onMounted, ref } from 'vue'
import * as chatApi from '../api/chat'
import type { ChatPrompt } from '../api/chat'
import { getErrorMessage } from '../utils/error'
import { formatDateTime } from '../utils/format'
import { tableEllipsis } from '../utils/table'

/** 提示词内容最大字符数（与后端 MAX_PROMPT_CHARS 一致） */
const MAX_PROMPT_CHARS = 4000

const message = useMessage()
const dialog = useDialog()

const pageSize = 20
const page = ref(1)
const total = ref(0)
const rows = ref<ChatPrompt[]>([])
const loading = ref(false)

const modalVisible = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const promptContent = ref('')

const modalTitle = computed(() => (editingId.value === null ? '新增提示词' : '编辑提示词'))

const columns = computed<DataTableColumns<ChatPrompt>>(() => [
  { title: 'ID', key: 'id', width: 70 },
  { title: '提示词内容', key: 'promptContent', ellipsis: tableEllipsis },
  { title: '状态', key: 'enabled', width: 100, render: renderStatus },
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
  { title: '操作', key: 'actions', width: 210, render: renderActions },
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
    const result = await chatApi.listPrompts(page.value, pageSize)
    rows.value = result.list
    total.value = result.total
  } catch (err) {
    message.error(getErrorMessage(err, '加载提示词失败'))
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editingId.value = null
  promptContent.value = ''
  modalVisible.value = true
}

function openEdit(row: ChatPrompt): void {
  editingId.value = row.id
  promptContent.value = row.promptContent
  modalVisible.value = true
}

async function save(): Promise<void> {
  const content = promptContent.value.trim()
  if (!content) {
    message.warning('请填写提示词内容')
    return
  }
  if ([...content].length > MAX_PROMPT_CHARS) {
    message.warning(`提示词不能超过 ${MAX_PROMPT_CHARS} 个字符`)
    return
  }

  saving.value = true
  try {
    if (editingId.value === null) {
      await chatApi.createPrompt(content)
      message.success('新增成功')
    } else {
      await chatApi.updatePrompt(editingId.value, content)
      message.success('修改成功')
    }
    modalVisible.value = false
    await loadList()
  } catch (err) {
    message.error(getErrorMessage(err, '保存失败'))
  } finally {
    saving.value = false
  }
}

async function enable(row: ChatPrompt): Promise<void> {
  try {
    await chatApi.enablePrompt(row.id)
    message.success('已启用')
    await loadList()
  } catch (err) {
    message.error(getErrorMessage(err, '启用失败'))
  }
}

async function disableCurrent(): Promise<void> {
  try {
    await chatApi.disablePrompt()
    message.success('已停用')
    await loadList()
  } catch (err) {
    message.error(getErrorMessage(err, '停用失败'))
  }
}

function confirmDelete(row: ChatPrompt): void {
  dialog.warning({
    title: '删除提示词',
    content: `确定删除提示词 #${row.id} 吗？删除后不可恢复。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await chatApi.deletePrompt(row.id)
        message.success('已删除')
        if (rows.value.length === 1 && page.value > 1) {
          page.value -= 1
        }
        await loadList()
      } catch (err) {
        message.error(getErrorMessage(err, '删除失败'))
      }
    },
  })
}

function renderStatus(row: ChatPrompt) {
  return row.enabled
    ? h(NTag, { size: 'small', type: 'success', bordered: false }, { default: () => '启用中' })
    : h('span', { style: 'color: #8c8c8c' }, '未启用')
}

function renderActions(row: ChatPrompt) {
  return h(
    NSpace,
    { size: 4 },
    {
      default: () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', ghost: true, onClick: () => openEdit(row) },
          { default: () => '编辑' },
        ),
        row.enabled
          ? h(
              NButton,
              { size: 'tiny', type: 'warning', ghost: true, onClick: () => void disableCurrent() },
              { default: () => '停用' },
            )
          : h(
              NButton,
              { size: 'tiny', type: 'success', ghost: true, onClick: () => void enable(row) },
              { default: () => '启用' },
            ),
        h(
          NButton,
          {
            size: 'tiny',
            type: 'error',
            ghost: true,
            disabled: row.enabled,
            onClick: () => confirmDelete(row),
          },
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
        <span class="panel__title">提示词管理</span>
        <p class="panel__desc">
          共 {{ total }} 条注入提示词，同一时间至多一条启用，启用后将注入对话系统
        </p>
      </div>
      <NButton type="primary" @click="openCreate">新增提示词</NButton>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(row: ChatPrompt) => row.id"
      @update:page="onPageChange"
    />

    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="modalTitle"
      :bordered="true"
      style="width: 640px"
    >
      <NForm label-placement="top">
        <NFormItem label="提示词内容" required>
          <NInput
            v-model:value="promptContent"
            type="textarea"
            :autosize="{ minRows: 8, maxRows: 16 }"
            :maxlength="MAX_PROMPT_CHARS"
            show-count
            placeholder="请输入要注入对话系统的提示词内容"
          />
        </NFormItem>
      </NForm>

      <template #footer>
        <NSpace justify="end">
          <NButton @click="modalVisible = false">取消</NButton>
          <NButton type="primary" :loading="saving" @click="save">保存</NButton>
        </NSpace>
      </template>
    </NModal>
  </section>
</template>
