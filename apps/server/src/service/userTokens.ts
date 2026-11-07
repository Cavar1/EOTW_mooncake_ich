/** 管理端用户令牌管理业务逻辑：活跃会话分页、单条吊销、按用户批量吊销（吊销即时清缓存） */
import * as userStore from '../store/user.js'
import * as authTokenStore from '../store/authToken.js'
import type { UserTokenPage } from '../store/authToken.js'
import { cacheDel, cacheKeys } from '../store/redis.js'
import { BusinessError } from './errors.js'

/** 吊销某用户全部令牌并清除对应缓存 */
export async function revokeUserTokens(userId: number): Promise<void> {
  const tokens = await authTokenStore.listActiveTokensByUser(userId)
  await authTokenStore.disableByUserId(userId)
  const keys = tokens.map((token) => cacheKeys.userToken(token))
  if (keys.length > 0) {
    await cacheDel(keys, { retries: 1 })
  }
}

/** 分页查询活跃会话，可按用户筛选 */
export async function pageActiveTokens(
  pageNo: number,
  pageSize: number,
  userId?: number,
): Promise<UserTokenPage> {
  return authTokenStore.pageActive(userId, pageNo, pageSize)
}

/** 吊销单个会话：不存在 404 */
export async function revokeToken(id: number): Promise<void> {
  const record = await authTokenStore.findActiveById(id)
  if (!record) {
    throw new BusinessError(404, '令牌不存在或已失效')
  }
  await authTokenStore.disableById(id)
  await cacheDel([cacheKeys.userToken(record.token)], { retries: 1 })
}

/** 吊销指定用户的全部会话：用户不存在 404 */
export async function revokeAllByUser(userId: number): Promise<void> {
  const user = await userStore.findById(userId)
  if (!user) {
    throw new BusinessError(404, '用户不存在')
  }
  await revokeUserTokens(userId)
}
