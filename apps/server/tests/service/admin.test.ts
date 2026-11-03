/** 管理员管理 service 单元测试：mock 数据层，覆盖判重/哈希/存在性/自删保护 */
import bcrypt from 'bcryptjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/store/admin.js', () => ({
  page: vi.fn(),
  findById: vi.fn(),
  existsByName: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))

import * as adminStore from '../../src/store/admin.js'
import {
  createAdmin,
  deleteAdmin,
  getAdmin,
  pageAdmins,
  updateAdmin,
} from '../../src/service/admin.js'

const createTime = new Date('2026-01-01T00:00:00Z')
const admin = { id: 1, name: 'root', createTime }

describe('service/admin', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('分页查询直透数据层', async () => {
    const pageData = { list: [admin], total: 1, page: 2, pageSize: 10 }
    vi.mocked(adminStore.page).mockResolvedValue(pageData)

    expect(await pageAdmins(2, 10)).toEqual(pageData)
    expect(adminStore.page).toHaveBeenCalledWith(2, 10)
  })

  it('查询不存在的管理员返回 404', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    await expect(getAdmin(9)).rejects.toMatchObject({ code: 404 })
  })

  it('新增重名管理员返回 409', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(true)

    await expect(createAdmin('root', 'p@ss')).rejects.toMatchObject({ code: 409 })
    expect(adminStore.create).not.toHaveBeenCalled()
  })

  it('并发重名被唯一索引拦截时新增返回 409', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(false)
    vi.mocked(adminStore.create).mockRejectedValue(
      Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }),
    )

    await expect(createAdmin('root', 'p@ss')).rejects.toMatchObject({ code: 409 })
  })

  it('并发改名被唯一索引拦截时修改返回 409', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)
    vi.mocked(adminStore.existsByName).mockResolvedValue(false)
    vi.mocked(adminStore.update).mockRejectedValue(
      Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }),
    )

    await expect(updateAdmin(1, { name: 'taken' })).rejects.toMatchObject({ code: 409 })
  })

  it('新增管理员时密码以哈希形式入库', async () => {
    vi.mocked(adminStore.existsByName).mockResolvedValue(false)
    vi.mocked(adminStore.create).mockResolvedValue(admin)

    await createAdmin('root', 'p@ss')

    const input = vi.mocked(adminStore.create).mock.calls[0][0]
    expect(input.name).toBe('root')
    expect(input.password).not.toBe('p@ss')
    expect(await bcrypt.compare('p@ss', input.password)).toBe(true)
  })

  it('修改不存在的管理员返回 404', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    await expect(updateAdmin(9, { name: 'next' })).rejects.toMatchObject({ code: 404 })
    expect(adminStore.update).not.toHaveBeenCalled()
  })

  it('改名与他人冲突时返回 409', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)
    vi.mocked(adminStore.existsByName).mockResolvedValue(true)

    await expect(updateAdmin(1, { name: 'taken' })).rejects.toMatchObject({ code: 409 })
    expect(adminStore.update).not.toHaveBeenCalled()
  })

  it('提交与原名相同的名称不触发判重', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await updateAdmin(1, { name: 'root' })

    expect(adminStore.existsByName).not.toHaveBeenCalled()
    expect(adminStore.update).toHaveBeenCalledWith(1, {})
  })

  it('修改密码时以哈希形式入库', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await updateAdmin(1, { password: 'new-p@ss' })

    const patch = vi.mocked(adminStore.update).mock.calls[0][1]
    expect(patch.name).toBeUndefined()
    expect(await bcrypt.compare('new-p@ss', patch.password ?? '')).toBe(true)
  })

  it('删除不存在的管理员返回 404', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(null)

    await expect(deleteAdmin(9, 1)).rejects.toMatchObject({ code: 404 })
    expect(adminStore.remove).not.toHaveBeenCalled()
  })

  it('不允许删除当前登录的管理员', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue(admin)

    await expect(deleteAdmin(1, 1)).rejects.toMatchObject({ code: 400 })
    expect(adminStore.remove).not.toHaveBeenCalled()
  })

  it('删除其他管理员时调用数据层', async () => {
    vi.mocked(adminStore.findById).mockResolvedValue({ id: 2, name: 'other', createTime })
    vi.mocked(adminStore.remove).mockResolvedValue(undefined)

    await deleteAdmin(2, 1)

    expect(adminStore.remove).toHaveBeenCalledWith(2)
  })
})
