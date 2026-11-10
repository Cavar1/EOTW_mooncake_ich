<!-- 文档管理：分页列表 + 新增/编辑弹窗 + 删除确认 -->
<script setup lang="ts">
import {
  NButton,
  NDataTable,
  NForm,
  NFormItem,
  NInput,
  NModal,
  NSelect,
  NSpace,
  useDialog,
  useMessage,
} from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { computed, h, onMounted, reactive, ref } from 'vue'
import * as docsApi from '../api/docs'
import type { AdminDoc, DocCategory } from '../api/docs'
import { getErrorMessage } from '../utils/error'
import { formatDateTime } from '../utils/format'
import { tableEllipsis } from '../utils/table'

const message = useMessage()
const dialog = useDialog()

const pageSize = 20
const page = ref(1)
const total = ref(0)
const rows = ref<AdminDoc[]>([])
const loading = ref(false)

const categories = ref<DocCategory[]>([])
const categoryOptions = computed(() =>
  categories.value.map((item) => ({ label: item.categoryName, value: item.id })),
)
const categoryNameMap = computed(
  () => new Map(categories.value.map((item) => [item.id, item.categoryName])),
)

const modalVisible = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const form = reactive({
  docTitle: '',
  docCategoryId: null as number | null,
  docReference: '',
  docReferenceLink: '',
  docBody: '',
})

const modalTitle = computed(() => (editingId.value === null ? '新增文档' : '编辑文档'))

const columns = computed<DataTableColumns<AdminDoc>>(() => [
  { title: 'ID', key: 'id', width: 70 },
  { title: '标题', key: 'docTitle', ellipsis: tableEllipsis },
  {
    title: '分类',
    key: 'docCategoryId',
    width: 120,
    render: (row) => categoryNameMap.value.get(row.docCategoryId) ?? String(row.docCategoryId),
  },
  {
    title: '更新时间',
    key: 'updateTime',
    width: 160,
    render: (row) => formatDateTime(row.updateTime),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 160,
    render: (row) => formatDateTime(row.createTime),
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
    const result = await docsApi.listDocs(page.value, pageSize)
    rows.value = result.list
    total.value = result.total
  } catch (err) {
    message.error(getErrorMessage(err, '加载文档失败'))
  } finally {
    loading.value = false
  }
}

async function loadCategories(): Promise<void> {
  try {
    categories.value = await docsApi.listCategories()
  } catch (err) {
    message.error(getErrorMessage(err, '加载分类失败'))
  }
}

function resetForm(): void {
  form.docTitle = ''
  form.docCategoryId = null
  form.docReference = ''
  form.docReferenceLink = ''
  form.docBody = ''
}

function openCreate(): void {
  editingId.value = null
  resetForm()
  modalVisible.value = true
}

async function openEdit(row: AdminDoc): Promise<void> {
  try {
    const detail = await docsApi.getDoc(row.id)
    editingId.value = row.id
    form.docTitle = detail.docTitle
    form.docCategoryId = detail.docCategoryId
    form.docReference = detail.docReference
    form.docReferenceLink = detail.docReferenceLink
    form.docBody = detail.docBody
    modalVisible.value = true
  } catch (err) {
    message.error(getErrorMessage(err, '读取文档失败'))
  }
}

async function save(): Promise<void> {
  const docTitle = form.docTitle.trim()
  const docReference = form.docReference.trim()
  const docReferenceLink = form.docReferenceLink.trim()
  const docBody = form.docBody.trim()

  if (!docTitle) {
    message.warning('请填写文档标题')
    return
  }
  if (!form.docCategoryId) {
    message.warning('请选择文档分类')
    return
  }
  if (!docReference) {
    message.warning('请填写参考来源')
    return
  }
  if (!docReferenceLink) {
    message.warning('请填写参考来源链接')
    return
  }
  if (!docBody) {
    message.warning('请填写文档正文')
    return
  }

  saving.value = true
  try {
    const payload = {
      docTitle,
      docCategoryId: form.docCategoryId,
      docReference,
      docReferenceLink,
      docBody,
    }
    if (editingId.value === null) {
      await docsApi.createDoc(payload)
      message.success('新增成功')
    } else {
      await docsApi.updateDoc(editingId.value, payload)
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

function confirmDelete(row: AdminDoc): void {
  dialog.warning({
    title: '删除文档',
    content: `确定删除「${row.docTitle}」吗？删除后将不再显示，正文与读完统计会保留。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await docsApi.deleteDoc(row.id)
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

function renderActions(row: AdminDoc) {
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

function onPageChange(next: number): void {
  page.value = next
  void loadList()
}

onMounted(() => {
  void loadCategories()
  void loadList()
})
</script>

<template>
  <section class="panel">
    <div class="panel__head">
      <div>
        <span class="panel__title">文档管理</span>
        <p class="panel__desc">共 {{ total }} 篇文档，按更新时间查看与维护内容</p>
      </div>
      <NButton type="primary" @click="openCreate">新增文档</NButton>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(row: AdminDoc) => row.id"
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
        <NFormItem label="文档标题" required>
          <NInput v-model:value="form.docTitle" placeholder="请输入文档标题" />
        </NFormItem>
        <NFormItem label="文档分类" required>
          <NSelect
            v-model:value="form.docCategoryId"
            :options="categoryOptions"
            placeholder="请选择分类"
            filterable
          />
        </NFormItem>
        <NFormItem label="参考来源" required>
          <NInput v-model:value="form.docReference" placeholder="如：某某志书、某篇文章" />
        </NFormItem>
        <NFormItem label="参考来源链接" required>
          <NInput v-model:value="form.docReferenceLink" placeholder="https://" />
        </NFormItem>
        <NFormItem label="文档正文" required>
          <NInput
            v-model:value="form.docBody"
            type="textarea"
            :autosize="{ minRows: 8, maxRows: 16 }"
            placeholder="请输入文档正文"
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
