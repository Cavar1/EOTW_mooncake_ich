/** 提示词管理页测试：列表渲染、启用接口调用、删除被后端拒绝时的错误提示 */
import { flushPromises, mount } from '@vue/test-utils'
import { NDataTable, NDialogProvider, NMessageProvider } from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

vi.mock('../../src/api/chat', () => ({
  listPrompts: vi.fn(),
  createPrompt: vi.fn(),
  updatePrompt: vi.fn(),
  enablePrompt: vi.fn(),
  disablePrompt: vi.fn(),
  deletePrompt: vi.fn(),
  listSessions: vi.fn(),
  getSessionDetail: vi.fn(),
  deleteSession: vi.fn(),
}))

import * as chatApi from '../../src/api/chat'
import ChatPromptManageView from '../../src/views/ChatPromptManageView.vue'

/** 未启用的提示词 */
const promptRow = {
  id: 1,
  promptContent: '回答时优先引用广式月饼的历史与技艺',
  enabled: false,
  createTime: '2026-11-05T01:00:00.000Z',
  creatorId: 1,
  updateTime: '2026-11-05T02:00:00.000Z',
  updaterId: 1,
}

/** 启用中的提示词 */
const enabledPromptRow = {
  ...promptRow,
  id: 2,
  promptContent: '以非遗传承人的视角作答',
  enabled: true,
}

function mountView() {
  return mount(
    defineComponent({
      setup() {
        return () =>
          h(NDialogProvider, null, {
            default: () => h(NMessageProvider, null, { default: () => h(ChatPromptManageView) }),
          })
      },
    }),
    { global: { plugins: [createPinia()] }, attachTo: document.body },
  )
}

/** 点击确认弹窗中指定文案的按钮 */
function clickDialogButton(label: string): void {
  const button = Array.from(document.querySelectorAll('.n-dialog button')).find(
    (item) => item.textContent?.trim() === label,
  ) as HTMLButtonElement
  button.click()
}

describe('ChatPromptManageView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.body.innerHTML = ''
    vi.mocked(chatApi.listPrompts).mockResolvedValue({
      list: [],
      total: 0,
      page: 1,
      pageSize: 20,
    })
  })

  it('挂载时按默认分页加载提示词并渲染列表', async () => {
    vi.mocked(chatApi.listPrompts).mockResolvedValue({
      list: [promptRow, enabledPromptRow],
      total: 2,
      page: 1,
      pageSize: 20,
    })
    const wrapper = mountView()
    await flushPromises()

    expect(chatApi.listPrompts).toHaveBeenCalledWith(1, 20)
    expect(wrapper.text()).toContain('提示词管理')
    expect(wrapper.text()).toContain('回答时优先引用广式月饼的历史与技艺')
    expect(wrapper.text()).toContain('启用中')
    expect(wrapper.text()).toContain('未启用')

    // 提示词内容列使用受限尺寸、可换行与滚动的详情气泡
    const columns = wrapper.findComponent(NDataTable).props('columns') as DataTableColumns
    const promptColumn = columns.find((column) => 'key' in column && column.key === 'promptContent')
    expect(promptColumn?.ellipsis).toEqual({
      tooltip: {
        scrollable: true,
        contentStyle: {
          maxWidth: 'min(480px, calc(100vw - 32px))',
          maxHeight: '50vh',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
        },
      },
    })

    // 启用中的行禁用删除按钮，未启用的行可删除
    const deleteButtons = wrapper.findAll('button').filter((button) => button.text() === '删除')
    expect(deleteButtons).toHaveLength(2)
    expect(deleteButtons[0].attributes('disabled')).toBeUndefined()
    expect(deleteButtons[1].attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('点击启用调用接口并刷新列表', async () => {
    vi.mocked(chatApi.listPrompts).mockResolvedValue({
      list: [promptRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(chatApi.enablePrompt).mockResolvedValue({ ...promptRow, enabled: true })
    const wrapper = mountView()
    await flushPromises()

    const enableButton = wrapper.findAll('button').find((button) => button.text() === '启用')!
    await enableButton.trigger('click')
    await flushPromises()

    expect(chatApi.enablePrompt).toHaveBeenCalledWith(1)
    expect(chatApi.listPrompts).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('删除被后端拒绝时展示错误提示', async () => {
    // 列表快照中该提示词尚未启用，但后端判定为启用中并拒绝删除
    vi.mocked(chatApi.listPrompts).mockResolvedValue({
      list: [promptRow],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(chatApi.deletePrompt).mockRejectedValue(new Error('启用中的提示词不可删除，请先停用'))
    const wrapper = mountView()
    await flushPromises()

    const deleteButton = wrapper.findAll('button').find((button) => button.text() === '删除')!
    await deleteButton.trigger('click')
    await flushPromises()

    expect(chatApi.deletePrompt).not.toHaveBeenCalled()

    clickDialogButton('删除')
    await flushPromises()

    expect(chatApi.deletePrompt).toHaveBeenCalledWith(1)
    expect(document.body.textContent).toContain('启用中的提示词不可删除，请先停用')
    expect(chatApi.listPrompts).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
