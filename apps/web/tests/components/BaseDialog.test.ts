/** 通用弹窗组件测试：三种用法、按钮文案与关闭行为 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BaseDialog from '../../src/components/BaseDialog.vue'

type DialogProps = {
  visible: boolean
  preset?: 'tip' | 'confirm' | null
  message?: string
  title?: string
  confirmText?: string
  cancelText?: string
  closable?: boolean
}

function mountDialog(props: Partial<DialogProps>, slots?: Record<string, string>) {
  return mount(BaseDialog, {
    props: { visible: false, ...props },
    slots,
    // stub Teleport 让内容原地渲染，便于断言
    global: { stubs: { teleport: true } },
  })
}

describe('BaseDialog', () => {
  it('提示预设：渲染提示内容与确认键', () => {
    const wrapper = mountDialog({ visible: true, preset: 'tip', message: '操作成功' })
    expect(wrapper.text()).toContain('操作成功')
    expect(wrapper.text()).toContain('确认')
    expect(wrapper.find('.dialog__footer').exists()).toBe(true)
  })

  it('选择预设：渲染确认与取消按钮', () => {
    const wrapper = mountDialog({ visible: true, preset: 'confirm', message: '确定删除？' })
    expect(wrapper.text()).toContain('确定删除？')
    expect(wrapper.text()).toContain('确认')
    expect(wrapper.text()).toContain('取消')
  })

  it('按钮文案可通过参数修改', async () => {
    const wrapper = mountDialog({
      visible: true,
      preset: 'confirm',
      message: 'x',
      confirmText: '好',
      cancelText: '不了',
    })
    expect(wrapper.text()).toContain('好')
    expect(wrapper.text()).toContain('不了')
    await wrapper.findAll('.dialog__footer button')[1].trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('update:visible')?.[0]).toEqual([false])
  })

  it('自定义插槽：渲染任意内容且不渲染预设按钮', () => {
    const wrapper = mountDialog(
      { visible: true },
      { default: '<input class="slot-input" placeholder="账号" />' },
    )
    expect(wrapper.find('.slot-input').exists()).toBe(true)
    expect(wrapper.find('.dialog__footer').exists()).toBe(false)
  })

  it('可随意关闭：点击遮罩与 × 均触发关闭', async () => {
    const wrapper = mountDialog({ visible: true, preset: 'tip', message: 'x' })
    await wrapper.find('.dialog__mask').trigger('click')
    expect(wrapper.emitted('update:visible')?.[0]).toEqual([false])
    await wrapper.find('.dialog__close').trigger('click')
    expect(wrapper.emitted('update:visible')?.[1]).toEqual([false])
  })

  it('closable 为 false：遮罩无反应且隐藏 ×', async () => {
    const wrapper = mountDialog({ visible: true, preset: 'tip', message: 'x', closable: false })
    expect(wrapper.find('.dialog__close').exists()).toBe(false)
    await wrapper.find('.dialog__mask').trigger('click')
    expect(wrapper.emitted('update:visible')).toBeUndefined()
  })

  it('closable 为 false：Esc 不触发关闭', async () => {
    const wrapper = mountDialog({ visible: true, preset: 'tip', message: 'x', closable: false })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update:visible')).toBeUndefined()
  })

  it('取消按钮触发 cancel 事件并关闭', async () => {
    const wrapper = mountDialog({ visible: true, preset: 'confirm', message: 'x' })
    await wrapper.findAll('.dialog__footer button')[0].trigger('click')
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('update:visible')?.[0]).toEqual([false])
  })

  it('隐藏时不渲染弹窗内容', () => {
    const wrapper = mountDialog({ visible: false, preset: 'tip', message: 'x' })
    expect(wrapper.find('.dialog').exists()).toBe(false)
  })
})
