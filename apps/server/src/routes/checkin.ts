/** 前台打卡路由：状态查询、完成打卡、阅读上报与已读查询 */
import { Router } from 'express'
import type {
  ApiResponse,
  CheckinReadList,
  CheckinReadResult,
  CheckinReadState,
  CheckinStatus,
} from '@mooncake/shared'
import { currentUser, requireUser } from '../middlewares/user-auth.js'
import * as checkinService from '../service/checkin.js'
import { BusinessError } from '../service/errors.js'
import { requirePositiveInt } from './params.js'

export const checkinRouter = Router()

checkinRouter.use(requireUser)

/** 解析路径中的 docId，非法抛 400 */
function parseDocIdParam(value: string): number {
  const docId = Number(value)
  if (!Number.isInteger(docId) || docId <= 0) {
    throw new BusinessError(400, 'docId 必须为正整数')
  }
  return docId
}

/** 读当前用户的打卡状态 */
checkinRouter.get('/status', async (_req, res, next) => {
  try {
    const data: CheckinStatus = await checkinService.getStatus(currentUser(res).user.id)
    const body: ApiResponse<CheckinStatus> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 完成打卡（条件校验 + 幂等），返回最新状态 */
checkinRouter.post('/complete', async (_req, res, next) => {
  try {
    const data: CheckinStatus = await checkinService.complete(currentUser(res).user.id)
    const body: ApiResponse<CheckinStatus> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 查当前用户全部已读文档 ID */
checkinRouter.get('/reads', async (_req, res, next) => {
  try {
    const docIds = await checkinService.listReadDocIds(currentUser(res).user.id)
    const data: CheckinReadList = { docIds }
    const body: ApiResponse<CheckinReadList> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 上报读完某篇文档（幂等），返回最新阅读计数 */
checkinRouter.post('/reads', async (req, res, next) => {
  try {
    const docId = requirePositiveInt(req.body, 'docId', '文档ID')
    const data: CheckinReadResult = await checkinService.reportRead(currentUser(res).user.id, docId)
    const body: ApiResponse<CheckinReadResult> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})

/** 查当前用户是否已读完某篇文档 */
checkinRouter.get('/reads/:docId', async (req, res, next) => {
  try {
    const docId = parseDocIdParam(req.params.docId)
    const read = await checkinService.hasRead(currentUser(res).user.id, docId)
    const data: CheckinReadState = { read }
    const body: ApiResponse<CheckinReadState> = { code: 0, message: 'ok', data }
    res.json(body)
  } catch (err) {
    next(err)
  }
})
