/** 前台打卡接口：状态查询、完成打卡、阅读上报与已读查询 */
import type {
  CheckinReadList,
  CheckinReadResult,
  CheckinReadState,
  CheckinStatus,
} from '@mooncake/shared'
import { request } from './http'

/** 读当前用户的打卡状态 */
export async function getStatus(): Promise<CheckinStatus> {
  const res = await request<CheckinStatus>('/checkin/status')
  return res.data
}

/** 完成打卡（后端校验条件），返回最新状态 */
export async function complete(): Promise<CheckinStatus> {
  const res = await request<CheckinStatus>('/checkin/complete', { method: 'POST' })
  return res.data
}

/** 上报读完某篇文档（幂等），返回最新阅读计数 */
export async function reportRead(docId: number): Promise<CheckinReadResult> {
  const res = await request<CheckinReadResult>('/checkin/reads', {
    method: 'POST',
    body: JSON.stringify({ docId }),
  })
  return res.data
}

/** 查当前用户全部已读文档 ID */
export async function getReadDocIds(): Promise<number[]> {
  const res = await request<CheckinReadList>('/checkin/reads')
  return res.data.docIds
}

/** 查当前用户是否已读完某篇文档 */
export async function getReadState(docId: number): Promise<boolean> {
  const res = await request<CheckinReadState>(`/checkin/reads/${docId}`)
  return res.data.read
}
