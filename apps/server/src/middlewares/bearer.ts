/** Bearer 令牌解析（管理端与前台鉴权共用） */

/** 从请求头解析 Bearer 令牌，缺失或格式错误返回 null */
export function readBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null
  }
  const [scheme, token] = header.split(' ')
  if (scheme !== 'Bearer' || !token) {
    return null
  }
  return token
}
