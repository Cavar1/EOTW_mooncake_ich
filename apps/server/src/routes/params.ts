/** 路由参数解析：统一分页、主键与正整数字段校验（管理端与前台共用） */
import type { Request } from 'express'
import { BusinessError } from '../service/errors.js'

/** 默认分页大小 */
const DEFAULT_PAGE_SIZE = 20

/** 分页大小上限（与 api.yaml PageSizeParam 的 maximum 一致） */
const MAX_PAGE_SIZE = 100

/** 用户名最大字符数（与 cake_user/cake_admin 的 name varchar(50) 一致） */
export const MAX_NAME_CHARS = 50

/** 密码最大字符数（按码点计；UTF-8 编码后仍可能超出 bcrypt 的 72 字节，service 层另做兜底） */
export const MAX_PASSWORD_CHARS = 24

/** 文档分类名最大字符数（与 cake_doc_category 的 category_name varchar(50) 一致） */
export const MAX_CATEGORY_NAME_CHARS = 50

/** 按 Unicode 码点统计字符数（emoji 等代理对按 1 个字符计，与 MySQL varchar 语义一致） */
function countChars(value: string): number {
  return [...value].length
}

/** 把字符串解析为正整数，非法返回 null */
function toPositiveInt(value: unknown): number | null {
  if (typeof value !== 'string' || value.trim() === '') {
    return null
  }
  const num = Number(value)
  if (!Number.isInteger(num) || num <= 0) {
    return null
  }
  return num
}

/** 解析 query 中的分页参数，缺省时用默认值 */
export function parsePageQuery(req: Request): { page: number; pageSize: number } {
  const { page: rawPage, pageSize: rawPageSize } = req.query

  let page = 1
  if (rawPage !== undefined) {
    const parsed = toPositiveInt(rawPage)
    if (parsed === null) {
      throw new BusinessError(400, 'page 必须为正整数')
    }
    page = parsed
  }

  let pageSize = DEFAULT_PAGE_SIZE
  if (rawPageSize !== undefined) {
    const parsed = toPositiveInt(rawPageSize)
    if (parsed === null) {
      throw new BusinessError(400, 'pageSize 必须为正整数')
    }
    if (parsed > MAX_PAGE_SIZE) {
      throw new BusinessError(400, 'pageSize 不能超过 100')
    }
    pageSize = parsed
  }

  return { page, pageSize }
}

/** 解析路径主键 id，非法抛 400 */
export function parseId(req: Request): number {
  const id = toPositiveInt(req.params.id)
  if (id === null) {
    throw new BusinessError(400, 'id 必须为正整数')
  }
  return id
}

/** 解析可选的正整数 query 参数；未提供返回 undefined，非法抛 400 */
export function optionalPositiveIntQuery(
  req: Request,
  field: string,
  label: string,
): number | undefined {
  const value = req.query[field]
  if (value === undefined) {
    return undefined
  }
  const parsed = toPositiveInt(value)
  if (parsed === null) {
    throw new BusinessError(400, `${label}必须为正整数`)
  }
  return parsed
}

/** 取可选字符串 query 参数；未提供或 trim 后为空返回 undefined，非字符串或超长抛 400 */
export function optionalStringQuery(
  req: Request,
  field: string,
  label: string,
  maxLength?: number,
): string | undefined {
  const value = req.query[field]
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'string') {
    throw new BusinessError(400, `${label}必须为字符串`)
  }
  const trimmed = value.trim()
  if (trimmed === '') {
    return undefined
  }
  if (maxLength !== undefined && countChars(trimmed) > maxLength) {
    throw new BusinessError(400, `${label}不能超过 ${maxLength} 个字符`)
  }
  return trimmed
}

/** 取必填字符串字段，缺失或非字符串抛 400；给定 maxLength 时超长同样抛 400 */
export function requireString(
  body: unknown,
  field: string,
  label: string,
  maxLength?: number,
): string {
  const value = (body as Record<string, unknown> | null | undefined)?.[field]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BusinessError(400, `${label}不能为空`)
  }
  if (maxLength !== undefined && countChars(value) > maxLength) {
    throw new BusinessError(400, `${label}不能超过 ${maxLength} 个字符`)
  }
  return value
}

/** 取可选字符串字段；未提供返回 undefined，类型错误抛 400，给定 maxLength 时超长抛 400 */
export function optionalString(
  body: unknown,
  field: string,
  label: string,
  maxLength?: number,
): string | undefined {
  const value = (body as Record<string, unknown> | null | undefined)?.[field]
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'string') {
    throw new BusinessError(400, `${label}必须为字符串`)
  }
  if (value.trim() === '') {
    throw new BusinessError(400, `${label}不能为空`)
  }
  if (maxLength !== undefined && countChars(value) > maxLength) {
    throw new BusinessError(400, `${label}不能超过 ${maxLength} 个字符`)
  }
  return value
}

/** 取可选正整数字段；未提供返回 undefined，类型错误抛 400 */
export function optionalPositiveInt(
  body: unknown,
  field: string,
  label: string,
): number | undefined {
  const value = (body as Record<string, unknown> | null | undefined)?.[field]
  if (value === undefined) {
    return undefined
  }
  if (!Number.isInteger(value) || (value as number) <= 0) {
    throw new BusinessError(400, `${label}必须为正整数`)
  }
  return value as number
}

/** 取必填正整数字段，缺失或类型错误抛 400 */
export function requirePositiveInt(body: unknown, field: string, label: string): number {
  const value = optionalPositiveInt(body, field, label)
  if (value === undefined) {
    throw new BusinessError(400, `${label}不能为空`)
  }
  return value
}
