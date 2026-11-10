<!-- 用户管理：按名查找 + 分页列表 + 新增/编辑弹窗 + 删除确认 + 吊销会话 -->
<script setup lang="ts">
import {
  NButton,
  NDataTable,
  NForm,
  NFormItem,
  NInput,
  NModal,
  NSpace,
  useDialog,
  useMessage,
} from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { computed, h, onMounted, reactive, ref } from 'vue'
import * as usersApi from '../api/users'
import type { UserDetail } from '../api/users'
import { getErrorMessage } from '../utils/error'
import { formatDateTime } from '../utils/format'

const message = useMessage()
const dialog = useDialog()

const pageSize = 20
const page = ref(1)
const total = ref(0)
const rows = ref<UserDetail[]>([])
const loading = ref(false)
const nameInput = ref('')
const searchName = ref<string | undefined>(undefined)

const modalVisible = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const form = reactive({ name: '', password: '' })

const modalTitle = computed(() => (editingId.value === null ? '新增用户' : '编辑用户'))

const columns = computed<DataTableColumns<UserDetail>>(() => [
  { title: 'ID', key: 'id', width: 70 },
  { title: '用户名', key: 'name' },
  {
    title: '创建时间',
    key: 'createTime',
    width: 180,
    render: (row) => formatDateTime(row.createTime),
  },
  { title: '操作', key: 'actions', width: 220, render: renderActions },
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
    const result = await usersApi.listUsers(page.value, pageSize, searchName.value)
    rows.value = result.list
    total.value = result.total
  } catch (err) {
    message.error(getErrorMessage(err, '加载用户失败'))
  } finally {
    loading.value = false
  }
}

/** 按用户名模糊查找，回到第 1 页 */
function onSearch(): void {
  const keyword = nameInput.value.trim()
  searchName.value = keyword === '' ? undefined : keyword
  page.value = 1
  void loadList()
}

function openCreate(): void {
  editingId.value = null
  form.name = ''
  form.password = ''
  modalVisible.value = true
}

function openEdit(row: UserDetail): void {
  editingId.value = row.id
  form.name = row.name
  form.password = ''
  modalVisible.value = true
}

async function save(): Promise<void> {
  const name = form.name.trim()
  const password = form.password

  if (!name) {
    message.warning('请填写用户名')
    return
  }
  if (editingId.value === null && !password) {
    message.warning('请填写密码')
    return
  }

  saving.value = true
  try {
    if (editingId.value === null) {
      await usersApi.createUser(name, password)
      message.success('新增成功')
    } else {
      await usersApi.updateUser(editingId.value, password ? { name, password } : { name })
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

function confirmDelete(row: UserDetail): void {
  dialog.warning({
    title: '删除用户',
    content: `确定删除用户「${row.name}」吗？删除后其登录会话立即失效，历史交互统计会保留。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await usersApi.deleteUser(row.id)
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

function confirmRevokeTokens(row: UserDetail): void {
  dialog.warning({
    title: '吊销会话',
    content: `确定吊销用户「${row.name}」的全部登录会话吗？该用户需要重新登录。`,
    positiveText: '吊销',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await usersApi.revokeUserTokens(row.id)
        message.success('已吊销')
      } catch (err) {
        message.error(getErrorMessage(err, '吊销失败'))
      }
    },
  })
}

function renderActions(row: UserDetail) {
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
        h(
          NButton,
          {
            size: 'tiny',
            type: 'warning',
            ghost: true,
            onClick: () => confirmRevokeTokens(row),
          },
          { default: () => '吊销会话' },
        ),
        h(
          NButton,
          {
            size: 'tiny',
            type: 'error',
            ghost: true,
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
        <span class="panel__title">用户管理</span>
        <p class="panel__desc">共 {{ total }} 个前台用户，可新增、改名、重置密码或删除</p>
      </div>
      <NSpace align="center">
        <NInput
          v-model:value="nameInput"
          clearable
          placeholder="按用户名查找"
          style="width: 180px"
          @keyup.enter="onSearch"
          @clear="onSearch"
        />
        <NButton type="primary" ghost @click="onSearch">查询</NButton>
        <NButton type="primary" @click="openCreate">新增用户</NButton>
      </NSpace>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(row: UserDetail) => row.id"
      @update:page="onPageChange"
    />

    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="modalTitle"
      :bordered="true"
      style="width: 480px"
    >
      <NForm label-placement="top">
        <NFormItem label="用户名" required>
          <NInput v-model:value="form.name" :maxlength="50" placeholder="最多 50 个字符" />
        </NFormItem>
        <NFormItem
          :label="editingId === null ? '密码' : '新密码（留空则不修改，填写后该用户全部会话失效）'"
        >
          <NInput
            v-model:value="form.password"
            type="password"
            show-password-on="click"
            :maxlength="24"
            placeholder="最多 24 个字符"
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
