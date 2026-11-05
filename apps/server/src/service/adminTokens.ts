/** 管理端令牌管理业务逻辑：活跃会话分页、单条吊销、按管理员批量吊销（吊销即时清缓存） */
import * as adminStore from '../store/admin.js'
import * as adminAuthTokenStore from '../store/adminAuthToken.js'
import type { AdminTokenPage } from '../store/adminAuthToken.js'
import { cacheDel, cacheKeys } from '../store/redis.js'
import { BusinessError } from './errors.js'

/** 吊销某管理员全部令牌并清除对应缓存；exceptToken 为保留的当前登录会话 */
export async function revokeAdminTokens(adminId: number, exceptToken?: string): Promise<void> {
  const tokens = await adminAuthTokenStore.listActiveTokensByAdmin(adminId)
  await adminAuthTokenStore.disableByAdminId(adminId, exceptToken)
  const keys = tokens
    .filter((token) => token !== exceptToken)
    .map((token) => cacheKeys.adminToken(token))
  if (keys.length > 0) {
    await cacheDel(keys, { retries: 1 })
  }
}

/** 分页查询活跃会话，可按管理员筛选 */
export async function pageActiveTokens(
  pageNo: number,
  pageSize: number,
  adminId?: number,
): Promise<AdminTokenPage> {
  return adminAuthTokenStore.pageActive(adminId, pageNo, pageSize)
}

/** 吊销单个会话：不存在 404，不允许吊销当前会话（应使用下线） */
export async function revokeToken(id: number, currentToken: string): Promise<void> {
  const record = await adminAuthTokenStore.findActiveById(id)
  if (!record) {
    throw new BusinessError(404, '令牌不存在或已失效')
  }
  if (record.token === currentToken) {
    throw new BusinessError(400, '不能吊销当前会话，请使用下线')
  }
  await adminAuthTokenStore.disableById(id)
  await cacheDel([cacheKeys.adminToken(record.token)], { retries: 1 })
}

/** 吊销指定管理员的全部会话：管理员不存在 404，不允许针对自己 */
export async function revokeAllByAdmin(adminId: number, currentAdminId: number): Promise<void> {
  if (adminId === currentAdminId) {
    throw new BusinessError(400, '不能吊销自己的全部会话')
  }
  const admin = await adminStore.findById(adminId)
  if (!admin) {
    throw new BusinessError(404, '管理员不存在')
  }
  await revokeAdminTokens(adminId)
}
