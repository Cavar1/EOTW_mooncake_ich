/** 请求封装测试：令牌注入、统一信封解析、401 鉴权失效处理 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  initAuthToken,
  readStoredToken,
  request,
  setUnauthorizedHandler,
  writeStoredToken,
  TOKEN_STORAGE_KEY,
} from '../../src/api/http'

function mockFetch(status: number, payload: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(payload), { status })),
  )
}

describe('api/http', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
    setUnauthorizedHandler(() => {})
  })

  it('令牌读写与内存同步', () => {
    expect(readStoredToken()).toBeNull()
    writeStoredToken('tk')
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('tk')
    initAuthToken()
    writeStoredToken(null)
    expect(readStoredToken()).toBeNull()
  })

  it('请求携带 Authorization 与查询参数', async () => {
    writeStoredToken('tk-1')
    mockFetch(200, { code: 0, message: 'ok', data: { ok: true } })
    const res = await request('/docs', { query: { page: 1, categoryId: 2 } })
    expect(res.data).toEqual({ ok: true })
    const fetchMock = vi.mocked(fetch)
    const url = fetchMock.mock.calls[0][0] as string
    expect(url).toContain('/api/docs?page=1&categoryId=2')
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer tk-1')
  })

  it('业务码非 0 时抛 ApiError', async () => {
    mockFetch(200, { code: 409, message: '用户名已存在', data: null })
    await expect(request('/auth/register')).rejects.toThrowError(ApiError)
    await expect(request('/auth/register')).rejects.toMatchObject({
      message: '用户名已存在',
    })
  })

  it('401 时清空令牌并触发失效回调', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    writeStoredToken('tk-2')
    mockFetch(401, { code: 401, message: '未登录', data: null })
    await expect(request('/auth/status')).rejects.toThrowError(ApiError)
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })
})
