/** 全局应用状态：站点标题与后端健康状态 */
import type { HealthStatus } from '@mooncake/shared'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { request } from '../api/http'

export const useAppStore = defineStore('app', () => {
  const title = 'Mooncake ICH 管理后台'
  const health = ref<HealthStatus | null>(null)
  const error = ref('')

  const statusText = computed(() => {
    if (error.value) return `异常：${error.value}`
    if (!health.value) return '检测中…'
    return `正常（已运行 ${health.value.uptime.toFixed(1)} 秒）`
  })

  async function checkHealth(): Promise<void> {
    error.value = ''
    try {
      const res = await request<HealthStatus>('/health')
      health.value = res.data
    } catch (err) {
      health.value = null
      error.value = err instanceof Error ? err.message : '未知错误'
    }
  }

  return { title, health, error, statusText, checkHealth }
})
