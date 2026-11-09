/** 管理端交互统计接口：文章读完、有效对话、打卡完成记录（均可按用户 ID 筛选） */
import { request } from './http'

/** 文章读完统计汇总数字 */
export interface ReadStatsSummary {
  totalReads: number
  readUserCount: number
  readDocCount: number
}

/** 文章读完统计：全局排行（每篇读完人数） */
export interface ReadStatsAggregate {
  mode: 'aggregate'
  summary: ReadStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    docId: number
    title: string
    readCount: number
    lastReadTime: string
  }[]
}

/** 文章读完统计：单用户读完明细 */
export interface ReadStatsRecords {
  mode: 'records'
  summary: ReadStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    docId: number
    title: string
    readTime: string
  }[]
}

export type ReadStats = ReadStatsAggregate | ReadStatsRecords

/** 有效对话统计汇总数字 */
export interface ChatStatsSummary {
  totalChats: number
  chatUserCount: number
}

/** 有效对话统计：全局排行（每用户次数） */
export interface ChatStatsAggregate {
  mode: 'aggregate'
  summary: ChatStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    userId: number
    /** 用户名，用户已删除时为 null */
    userName: string | null
    chatCount: number
    lastChatTime: string
  }[]
}

/** 有效对话统计：单用户明细 */
export interface ChatStatsRecords {
  mode: 'records'
  summary: ChatStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    messageId: number
    chatTime: string
  }[]
}

export type ChatStats = ChatStatsAggregate | ChatStatsRecords

/** 打卡完成记录分页 */
export interface CheckinStatsPage {
  summary: {
    totalCheckins: number
  }
  total: number
  page: number
  pageSize: number
  list: {
    userId: number
    /** 用户名，用户已删除时为 null */
    userName: string | null
    checkinTime: string
  }[]
}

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
