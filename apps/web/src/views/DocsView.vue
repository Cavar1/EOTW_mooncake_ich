<!-- 文档入口：重定向到首篇文章详情 -->
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDocNavStore } from '../stores/docs'
import { toast } from '../utils/toast'

const router = useRouter()
const docNavStore = useDocNavStore()

const loadError = ref('')

onMounted(async () => {
  try {
    await docNavStore.ensureCategories()
    const firstCategoryId = docNavStore.categories[0]?.id
    if (firstCategoryId == null) {
      loadError.value = '暂无分类'
      return
    }
    const docs = await docNavStore.ensureDocs(firstCategoryId)
    if (docs.length === 0) {
      loadError.value = '暂无文章'
      return
    }
    await router.replace(`/docs/${docs[0].id}`)
  } catch {
    toast.error('文章加载失败，请刷新重试')
    loadError.value = '加载失败，请刷新重试'
  }
})
</script>

<template>
  <div class="docs-redirect">
    <p v-if="loadError" class="docs-redirect__error">{{ loadError }}</p>
    <p v-else class="docs-redirect__loading">正在进入文章…</p>
  </div>
</template>

<style scoped>
.docs-redirect {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-muted);
}
</style>
