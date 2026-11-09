/** 管理端交互统计：文章读完、有效对话、打卡完成记录的聚合排行与单用户明细 */
import type { AdminChatStats, AdminCheckinStatsPage, AdminReadStats } from '@mooncake/shared'
import * as checkinStore from '../store/checkin.js'
import * as checkinChatStore from '../store/checkinChat.js'
import * as readRecordStore from '../store/readRecord.js'

/** 文章读完统计：不带 userId 返回全局排行，带 userId 返回该用户读完明细 */
export async function getReadStats(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<AdminReadStats> {
  const summary = await readRecordStore.countTotals()
  if (userId === undefined) {
    const result = await readRecordStore.pageByDoc(page, pageSize)
    const base = { summary, total: result.total, page: result.page, pageSize: result.pageSize }
    return {
      mode: 'aggregate',
      ...base,
      list: result.list.map((item) => ({
        docId: item.docId,
        title: item.title,
        readCount: item.readCount,
        lastReadTime: item.lastReadTime.toISOString(),
      })),
    }
  }
  const result = await readRecordStore.pageByUser(userId, page, pageSize)
  const base = { summary, total: result.total, page: result.page, pageSize: result.pageSize }
  return {
    mode: 'records',
    ...base,
    list: result.list.map((item) => ({
      docId: item.docId,
      title: item.title,
      readTime: item.readTime.toISOString(),
    })),
  }
}

/** 有效对话统计：不带 userId 返回全局排行，带 userId 返回该用户有效对话明细 */
export async function getChatStats(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<AdminChatStats> {
  const summary = await checkinChatStore.countTotals()
  if (userId === undefined) {
    const result = await checkinChatStore.pageGroupedByUser(page, pageSize)
    const base = { summary, total: result.total, page: result.page, pageSize: result.pageSize }
    return {
      mode: 'aggregate',
      ...base,
      list: result.list.map((item) => ({
        userId: item.userId,
        userName: item.userName,
        chatCount: item.chatCount,
        lastChatTime: item.lastChatTime.toISOString(),
      })),
    }
  }
  const result = await checkinChatStore.pageByUser(userId, page, pageSize)
  const base = { summary, total: result.total, page: result.page, pageSize: result.pageSize }
  return {
    mode: 'records',
    ...base,
    list: result.list.map((item) => ({
      messageId: item.messageId,
      chatTime: item.chatTime.toISOString(),
    })),
  }
}

/** 打卡完成记录分页（可按用户筛选），附完成总人数 */
export async function getCheckinStats(
  page: number,
  pageSize: number,
  userId?: number,
): Promise<AdminCheckinStatsPage> {
  const totalCheckins = await checkinStore.countTotal()
  const result = await checkinStore.page(page, pageSize, userId)
  return {
    summary: { totalCheckins },
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    list: result.list.map((item) => ({
      userId: item.userId,
      userName: item.userName,
      checkinTime: item.checkinTime.toISOString(),
    })),
  }
}
