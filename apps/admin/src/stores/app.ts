/** 全局应用状态：站点标题与后端健康状态 */
import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useAppStore = defineStore('app', () => {
  const title = '月饼映匠心 · 管理后台'
  const error = ref('')

  return { title, error }
})
