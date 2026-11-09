/** 交互统计 service 测试：mock 三个 store，验证聚合排行与单用户明细分支、summary 计算 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/readRecord.js', () => ({
  countTotals: vi.fn(),
  pageByDoc: vi.fn(),
  pageByUser: vi.fn(),
}))
vi.mock('../../src/store/checkinChat.js', () => ({
  countTotals: vi.fn(),
  pageGroupedByUser: vi.fn(),
  pageByUser: vi.fn(),
}))
vi.mock('../../src/store/checkin.js', () => ({
  countTotal: vi.fn(),
  page: vi.fn(),
}))

import * as checkinStore from '../../src/store/checkin.js'
import * as checkinChatStore from '../../src/store/checkinChat.js'
import * as readRecordStore from '../../src/store/readRecord.js'
import * as interactionStatsService from '../../src/service/interactionStats.js'

const readTotals = { totalReads: 30, readUserCount: 4, readDocCount: 12 }
const chatTotals = { totalChats: 9, chatUserCount: 2 }

describe('service/interactionStats', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  describe('getReadStats', () => {
    it('不带 userId 返回全局排行', async () => {
      vi.mocked(readRecordStore.countTotals).mockResolvedValue(readTotals)
      vi.mocked(readRecordStore.pageByDoc).mockResolvedValue({
        list: [{ docId: 1, title: '广式月饼源流', readCount: 5, lastReadTime: new Date() }],
        total: 12,
        page: 1,
        pageSize: 20,
      })

      const result = await interactionStatsService.getReadStats(1, 20)

      expect(result.mode).toBe('aggregate')
      if (result.mode === 'aggregate') {
        expect(result.summary).toEqual(readTotals)
        expect(result.list[0]?.readCount).toBe(5)
      }
      expect(readRecordStore.pageByUser).not.toHaveBeenCalled()
    })

    it('带 userId 返回该用户读完明细', async () => {
      vi.mocked(readRecordStore.countTotals).mockResolvedValue(readTotals)
      vi.mocked(readRecordStore.pageByUser).mockResolvedValue({
        list: [{ docId: 2, title: '馅料工艺', readTime: new Date() }],
        total: 3,
        page: 1,
        pageSize: 20,
      })

      const result = await interactionStatsService.getReadStats(1, 20, 7)

      expect(result.mode).toBe('records')
      expect(readRecordStore.pageByUser).toHaveBeenCalledWith(7, 1, 20)
      expect(readRecordStore.pageByDoc).not.toHaveBeenCalled()
    })
  })

  describe('getChatStats', () => {
    it('不带 userId 返回全局排行', async () => {
      vi.mocked(checkinChatStore.countTotals).mockResolvedValue(chatTotals)
      vi.mocked(checkinChatStore.pageGroupedByUser).mockResolvedValue({
        list: [{ userId: 7, userName: '小明', chatCount: 3, lastChatTime: new Date() }],
        total: 2,
        page: 1,
        pageSize: 20,
      })

      const result = await interactionStatsService.getChatStats(1, 20)

      expect(result.mode).toBe('aggregate')
      if (result.mode === 'aggregate') {
        expect(result.summary).toEqual(chatTotals)
        expect(result.list[0]?.chatCount).toBe(3)
      }
      expect(checkinChatStore.pageByUser).not.toHaveBeenCalled()
    })

    it('带 userId 返回该用户有效对话明细', async () => {
      vi.mocked(checkinChatStore.countTotals).mockResolvedValue(chatTotals)
      vi.mocked(checkinChatStore.pageByUser).mockResolvedValue({
        list: [{ messageId: 11, chatTime: new Date() }],
        total: 1,
        page: 1,
        pageSize: 20,
      })

      const result = await interactionStatsService.getChatStats(2, 10, 7)

      expect(result.mode).toBe('records')
      expect(checkinChatStore.pageByUser).toHaveBeenCalledWith(7, 2, 10)
      expect(checkinChatStore.pageGroupedByUser).not.toHaveBeenCalled()
    })
  })

  describe('getCheckinStats', () => {
    it('汇总完成总人数并分页返回记录', async () => {
      vi.mocked(checkinStore.countTotal).mockResolvedValue(6)
      vi.mocked(checkinStore.page).mockResolvedValue({
        list: [{ userId: 7, userName: '小明', checkinTime: new Date() }],
        total: 6,
        page: 1,
        pageSize: 20,
      })

      const result = await interactionStatsService.getCheckinStats(1, 20)

      expect(result.summary.totalCheckins).toBe(6)
      expect(checkinStore.page).toHaveBeenCalledWith(1, 20, undefined)
    })

    it('按用户筛选时把 userId 透传给 store', async () => {
      vi.mocked(checkinStore.countTotal).mockResolvedValue(6)
      vi.mocked(checkinStore.page).mockResolvedValue({
        list: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      await interactionStatsService.getCheckinStats(1, 20, 7)

      expect(checkinStore.page).toHaveBeenCalledWith(1, 20, 7)
    })
  })
})
