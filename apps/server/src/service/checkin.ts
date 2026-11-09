/** 打卡业务逻辑：状态聚合、完成打卡（条件校验 + 幂等）、阅读上报、有效对话计数钩子 */
import type { CheckinReadResult, CheckinStatus } from '@mooncake/shared'
import * as checkinStore from '../store/checkin.js'
import * as checkinChatStore from '../store/checkinChat.js'
import * as docStore from '../store/doc.js'
import * as readRecordStore from '../store/readRecord.js'
import { BusinessError } from './errors.js'

/** 阅读目标数：读完 N 篇不同文章 */
export const READ_TARGET = 20

/** 对话目标数：完成 N 次有效对话 */
export const CHAT_TARGET = 3

/** 聚合当前打卡状态（阅读数 / 对话数 / 目标值 / 是否完成 / 完成时间） */
export async function getStatus(userId: number): Promise<CheckinStatus> {
  const [readCount, chatCount, checkin] = await Promise.all([
    readRecordStore.countDocsByUser(userId),
    checkinChatStore.countByUser(userId),
    checkinStore.findByUser(userId),
  ])
  return {
    readCount,
    readTarget: READ_TARGET,
    chatCount,
    chatTarget: CHAT_TARGET,
    completed: checkin !== null,
    completedTime: checkin ? checkin.createTime.toISOString() : null,
  }
}

/** 上报读完某篇文档（幂等），返回最新阅读计数 */
export async function reportRead(userId: number, docId: number): Promise<CheckinReadResult> {
  const doc = await docStore.findById(docId)
  if (!doc) {
    throw new BusinessError(404, '文档不存在')
  }
  await readRecordStore.insertIgnore(userId, docId)
  const readCount = await readRecordStore.countDocsByUser(userId)
  return { readCount }
}

/** 查当前用户是否已读完某篇文档 */
export async function hasRead(userId: number, docId: number): Promise<boolean> {
  return readRecordStore.exists(userId, docId)
}

/** 查当前用户全部已读文档 ID */
export async function listReadDocIds(userId: number): Promise<number[]> {
  return readRecordStore.listDocIdsByUser(userId)
}

/** 完成打卡：已完成幂等返回；条件不足抛 400 */
export async function complete(userId: number): Promise<CheckinStatus> {
  const existing = await checkinStore.findByUser(userId)
  if (existing) {
    return getStatus(userId)
  }
  const status = await getStatus(userId)
  if (status.readCount < READ_TARGET || status.chatCount < CHAT_TARGET) {
    throw new BusinessError(400, '尚未满足打卡条件')
  }
  await checkinStore.insertIgnore(userId)
  return getStatus(userId)
}

/** 有效对话计数钩子：助手消息流式生成完毕时由对话事务调用（幂等） */
export async function recordChatDone(userId: number, messageId: number): Promise<void> {
  await checkinChatStore.insertIgnore(userId, messageId)
}
