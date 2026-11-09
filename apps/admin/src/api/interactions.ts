/** 管理端交互统计接口：文章读完、有效对话、打卡完成记录（均可按用户 ID 筛选） */
import type { AdminChatStats, AdminCheckinStatsPage, AdminReadStats } from '@mooncake/shared'
import { request } from './http'

export type ReadStats = AdminReadStats
export type ChatStats = AdminChatStats
export type CheckinStatsPage = AdminCheckinStatsPage

/** 文章读完统计：不带 userId 为全局排行，带 userId 为该用户读完明细 */
export async function getReadStats(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<ReadStats> {
  const res = await request<ReadStats>('/admin/interactions/reads', {
    query: { page, pageSize, userId },
  })
  return res.data
}

/** 有效对话统计：不带 userId 为全局排行，带 userId 为该用户明细 */
export async function getChatStats(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<ChatStats> {
  const res = await request<ChatStats>('/admin/interactions/chats', {
    query: { page, pageSize, userId },
  })
  return res.data
}

/** 打卡完成记录分页，可按 userId 筛选 */
export async function getCheckinStats(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<CheckinStatsPage> {
  const res = await request<CheckinStatsPage>('/admin/interactions/checkins', {
    query: { page, pageSize, userId },
  })
  return res.data
}
