/** 密码长度兜底：bcrypt 只取明文前 72 字节，超长必须显式拒绝（前台与管理端共用） */
import bcrypt from 'bcryptjs'
import { BusinessError } from './errors.js'

/** bcrypt 的明文输入上限（UTF-8 字节） */
const BCRYPT_MAX_BYTES = 72

/** 密码按 UTF-8 编码超过 72 字节时抛 400，避免 bcrypt 静默截断让不同密码变得等价 */
export function assertPasswordFitsBcrypt(password: string): void {
  if (bcrypt.truncates(password)) {
    throw new BusinessError(400, `密码过长（UTF-8 编码后不能超过 ${BCRYPT_MAX_BYTES} 字节）`)
  }
}
