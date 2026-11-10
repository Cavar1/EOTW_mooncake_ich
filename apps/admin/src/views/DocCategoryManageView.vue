<!-- 文档分类管理：列表（含文档数） + 新增/编辑弹窗 + 删除确认 -->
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
import { computed, h, onMounted, ref } from 'vue'
import * as docCategoriesApi from '../api/docCategories'
import type { AdminDocCategory } from '../api/docCategories'
import { getErrorMessage } from '../utils/error'
import { tableEllipsis } from '../utils/table'

/** 分类名最大字符数（与后端 MAX_CATEGORY_NAME_CHARS 一致） */
const MAX_CATEGORY_NAME_CHARS = 50

const message = useMessage()
const dialog = useDialog()

const rows = ref<AdminDocCategory[]>([])
const loading = ref(false)

const modalVisible = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const categoryName = ref('')

const modalTitle = computed(() => (editingId.value === null ? '新增分类' : '编辑分类'))

const columns = computed<DataTableColumns<AdminDocCategory>>(() => [
  { title: 'ID', key: 'id', width: 70 },
  { title: '分类名', key: 'categoryName', ellipsis: tableEllipsis },
  { title: '文档数', key: 'docCount', width: 100 },
  { title: '操作', key: 'actions', width: 140, render: renderActions },
])

async function loadList(): Promise<void> {
  loading.value = true
  try {
    rows.value = await docCategoriesApi.listCategories()
  } catch (err) {
    message.error(getErrorMessage(err, '加载分类失败'))
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editingId.value = null
  categoryName.value = ''
  modalVisible.value = true
}

async function openEdit(row: AdminDocCategory): Promise<void> {
  try {
    const category = await docCategoriesApi.getCategory(row.id)
    editingId.value = row.id
    categoryName.value = category.categoryName
    modalVisible.value = true
  } catch (err) {
    message.error(getErrorMessage(err, '读取分类失败'))
  }
}

async function save(): Promise<void> {
  const name = categoryName.value.trim()
  if (!name) {
    message.warning('请填写分类名')
    return
  }
  if ([...name].length > MAX_CATEGORY_NAME_CHARS) {
    message.warning(`分类名不能超过 ${MAX_CATEGORY_NAME_CHARS} 个字符`)
    return
  }

  saving.value = true
  try {
    if (editingId.value === null) {
      await docCategoriesApi.createCategory(name)
      message.success('新增成功')
    } else {
      await docCategoriesApi.renameCategory(editingId.value, name)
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

function confirmDelete(row: AdminDocCategory): void {
  dialog.warning({
    title: '删除分类',
    content: `确定删除「${row.categoryName}」吗？该分类下仍有文档时无法删除。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await docCategoriesApi.deleteCategory(row.id)
        message.success('已删除')
        await loadList()
      } catch (err) {
        message.error(getErrorMessage(err, '删除失败'))
      }
    },
  })
}

function renderActions(row: AdminDocCategory) {
  return h(
    NSpace,
    { size: 4 },
    {
      default: () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', ghost: true, onClick: () => void openEdit(row) },
          { default: () => '编辑' },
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

onMounted(() => {
  void loadList()
})
</script>

<template>
  <section class="panel">
    <div class="panel__head">
      <div>
        <span class="panel__title">文档分类</span>
        <p class="panel__desc">共 {{ rows.length }} 个分类，分类下仍有文档时不可删除</p>
      </div>
      <NButton type="primary" @click="openCreate">新增分类</NButton>
    </div>

    <NDataTable
      :columns="columns"
      :data="rows"
      :loading="loading"
      :row-key="(row: AdminDocCategory) => row.id"
      :pagination="false"
    />

    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="modalTitle"
      :bordered="true"
      style="width: 420px"
    >
      <NForm label-placement="top">
        <NFormItem label="分类名" required>
          <NInput
            v-model:value="categoryName"
            placeholder="请输入分类名"
            :maxlength="MAX_CATEGORY_NAME_CHARS"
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
