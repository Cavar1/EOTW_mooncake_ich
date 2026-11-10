<!-- 管理员管理：按名查找 + 分页列表 + 新增/编辑弹窗 + 删除确认 -->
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
import { computed, h, onMounted, reactive, ref } from 'vue'
import * as adminsApi from '../api/admins'
import type { AdminDetail } from '../api/admins'
import * as tokensApi from '../api/tokens'
import { useAuthStore } from '../stores/auth'
import { getErrorMessage } from '../utils/error'
import { formatDateTime } from '../utils/format'

const message = useMessage()
const dialog = useDialog()
const auth = useAuthStore()

const pageSize = 20
const page = ref(1)
const total = ref(0)
const rows = ref<AdminDetail[]>([])
const loading = ref(false)
const nameInput = ref('')
const searchName = ref<string | undefined>(undefined)

const modalVisible = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const form = reactive({ name: '', password: '' })

const modalTitle = computed(() => (editingId.value === null ? '新增管理员' : '编辑管理员'))

const columns = computed<DataTableColumns<AdminDetail>>(() => [
  { title: 'ID', key: 'id', width: 70 },
  {
    title: '用户名',
    key: 'name',
    render: (row) =>
      h(
        NSpace,
        { size: 6, align: 'center' },
        {
          default: () => [
            row.name,
            row.id === auth.admin?.id
              ? h(
                  NTag,
                  { size: 'small', type: 'primary', bordered: false },
                  { default: () => '当前登录' },
                )
              : null,
          ],
        },
      ),
  },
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
    const result = await adminsApi.listAdmins(page.value, pageSize, searchName.value)
    rows.value = result.list
    total.value = result.total
  } catch (err) {
    message.error(getErrorMessage(err, '加载管理员失败'))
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

function openEdit(row: AdminDetail): void {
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
      await adminsApi.createAdmin(name, password)
      message.success('新增成功')
    } else {
      await adminsApi.updateAdmin(editingId.value, password ? { name, password } : { name })
      message.success('修改成功')
      if (editingId.value === auth.admin?.id) {
        await auth.restore()
      }
    }
    modalVisible.value = false
    await loadList()
  } catch (err) {
    message.error(getErrorMessage(err, '保存失败'))
  } finally {
    saving.value = false
  }
}

function confirmDelete(row: AdminDetail): void {
  dialog.warning({
    title: '删除管理员',
    content: `确定删除管理员「${row.name}」吗？删除后不可恢复。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await adminsApi.deleteAdmin(row.id)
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

function confirmRevokeTokens(row: AdminDetail): void {
  dialog.warning({
    title: '吊销令牌',
    content: `确定吊销管理员「${row.name}」的全部登录会话吗？该管理员需要重新登录。`,
    positiveText: '吊销',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await tokensApi.revokeAdminTokens(row.id)
        message.success('已吊销')
      } catch (err) {
        message.error(getErrorMessage(err, '吊销失败'))
      }
    },
  })
}

function renderActions(row: AdminDetail) {
  const isSelf = row.id === auth.admin?.id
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
            disabled: isSelf,
            onClick: () => confirmRevokeTokens(row),
          },
          { default: () => '吊销令牌' },
        ),
        h(
          NButton,
          {
            size: 'tiny',
            type: 'error',
            ghost: true,
            disabled: isSelf,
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
        <span class="panel__title">管理员管理</span>
        <p class="panel__desc">共 {{ total }} 个管理员账号，可新增、改名或重置密码</p>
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
        <NButton type="primary" @click="openCreate">新增管理员</NButton>
      </NSpace>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(row: AdminDetail) => row.id"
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
        <NFormItem :label="editingId === null ? '密码' : '新密码（留空则不修改）'">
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
