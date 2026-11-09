/** 打卡 service 单元测试：mock 数据层，覆盖状态聚合、完成校验、阅读上报与对话计数钩子 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/readRecord.js', () => ({
  insertIgnore: vi.fn(),
  countDocsByUser: vi.fn(),
  exists: vi.fn(),
  listDocIdsByUser: vi.fn(),
}))
vi.mock('../../src/store/checkinChat.js', () => ({
  insertIgnore: vi.fn(),
  countByUser: vi.fn(),
}))
vi.mock('../../src/store/checkin.js', () => ({
  findByUser: vi.fn(),
  insertIgnore: vi.fn(),
}))
vi.mock('../../src/store/doc.js', () => ({
  findById: vi.fn(),
}))

import * as checkinStore from '../../src/store/checkin.js'
import * as checkinChatStore from '../../src/store/checkinChat.js'
import * as docStore from '../../src/store/doc.js'
import * as readRecordStore from '../../src/store/readRecord.js'
import {
  CHAT_TARGET,
  READ_TARGET,
  complete,
  getStatus,
  hasRead,
  listReadDocIds,
  recordChatDone,
  reportRead,
} from '../../src/service/checkin.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const doc = {
  id: 3,
  docTitle: '广式月饼',
  docCategoryId: 1,
  docReference: '非遗名录',
  docReferenceLink: 'https://example.com',
  createTime,
  creatorId: 1,
  updateTime: createTime,
  updaterId: 1,
}
const checkinRecord = { id: 1, userId: 7, createTime }

describe('service/checkin', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('未完成时聚合阅读数、对话数与目标值', async () => {
    vi.mocked(readRecordStore.countDocsByUser).mockResolvedValue(5)
    vi.mocked(checkinChatStore.countByUser).mockResolvedValue(1)
    vi.mocked(checkinStore.findByUser).mockResolvedValue(null)

    const status = await getStatus(7)

    expect(status).toEqual({
      readCount: 5,
      readTarget: READ_TARGET,
      chatCount: 1,
      chatTarget: CHAT_TARGET,
      completed: false,
      completedTime: null,
    })
  })

  it('已完成时返回完成记录的创建时间', async () => {
    vi.mocked(readRecordStore.countDocsByUser).mockResolvedValue(20)
    vi.mocked(checkinChatStore.countByUser).mockResolvedValue(3)
    vi.mocked(checkinStore.findByUser).mockResolvedValue(checkinRecord)

    const status = await getStatus(7)

    expect(status.completed).toBe(true)
    expect(status.completedTime).toBe(createTime.toISOString())
  })

  it('阅读数不足时完成打卡返回 400 且不写记录', async () => {
    vi.mocked(checkinStore.findByUser).mockResolvedValue(null)
    vi.mocked(readRecordStore.countDocsByUser).mockResolvedValue(19)
    vi.mocked(checkinChatStore.countByUser).mockResolvedValue(3)

    await expect(complete(7)).rejects.toMatchObject({ code: 400, message: '尚未满足打卡条件' })
    expect(checkinStore.insertIgnore).not.toHaveBeenCalled()
  })

  it('对话数不足时完成打卡返回 400', async () => {
    vi.mocked(checkinStore.findByUser).mockResolvedValue(null)
    vi.mocked(readRecordStore.countDocsByUser).mockResolvedValue(20)
    vi.mocked(checkinChatStore.countByUser).mockResolvedValue(2)

    await expect(complete(7)).rejects.toMatchObject({ code: 400 })
    expect(checkinStore.insertIgnore).not.toHaveBeenCalled()
  })

  it('已完成时幂等返回当前状态且不重复写入', async () => {
    vi.mocked(checkinStore.findByUser).mockResolvedValue(checkinRecord)
    vi.mocked(readRecordStore.countDocsByUser).mockResolvedValue(20)
    vi.mocked(checkinChatStore.countByUser).mockResolvedValue(3)

    const status = await complete(7)

    expect(checkinStore.insertIgnore).not.toHaveBeenCalled()
    expect(status.completed).toBe(true)
    expect(status.completedTime).toBe(createTime.toISOString())
  })

  it('条件满足时写入完成记录并返回最新状态', async () => {
    vi.mocked(checkinStore.findByUser)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(checkinRecord)
    vi.mocked(readRecordStore.countDocsByUser).mockResolvedValue(20)
    vi.mocked(checkinChatStore.countByUser).mockResolvedValue(3)

    const status = await complete(7)

    expect(checkinStore.insertIgnore).toHaveBeenCalledWith(7)
    expect(status.completed).toBe(true)
    expect(status.completedTime).toBe(createTime.toISOString())
  })

  it('阅读上报时文档不存在返回 404 且不写记录', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(null)

    await expect(reportRead(7, 9)).rejects.toMatchObject({ code: 404, message: '文档不存在' })
    expect(readRecordStore.insertIgnore).not.toHaveBeenCalled()
  })

  it('阅读上报幂等并返回最新计数', async () => {
    vi.mocked(docStore.findById).mockResolvedValue(doc)
    vi.mocked(readRecordStore.countDocsByUser).mockResolvedValue(12)

    const result = await reportRead(7, 3)

    expect(readRecordStore.insertIgnore).toHaveBeenCalledWith(7, 3)
    expect(result).toEqual({ readCount: 12 })
  })

  it('hasRead 透传已读查询结果', async () => {
    vi.mocked(readRecordStore.exists).mockResolvedValueOnce(true).mockResolvedValueOnce(false)

    expect(await hasRead(7, 3)).toBe(true)
    expect(await hasRead(7, 4)).toBe(false)
    expect(readRecordStore.exists).toHaveBeenNthCalledWith(1, 7, 3)
    expect(readRecordStore.exists).toHaveBeenNthCalledWith(2, 7, 4)
  })

  it('listReadDocIds 返回当前用户全部已读文档 ID', async () => {
    vi.mocked(readRecordStore.listDocIdsByUser).mockResolvedValue([2, 3])

    expect(await listReadDocIds(7)).toEqual([2, 3])
    expect(readRecordStore.listDocIdsByUser).toHaveBeenCalledWith(7)
  })

  it('recordChatDone 幂等插入对话记录', async () => {
    await recordChatDone(7, 20)

    expect(checkinChatStore.insertIgnore).toHaveBeenCalledWith(7, 20)
  })
})
