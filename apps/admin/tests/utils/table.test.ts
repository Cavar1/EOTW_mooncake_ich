/** 表格长内容气泡配置测试 */
import { describe, expect, it } from 'vitest'
import { tableEllipsis } from '../../src/utils/table'

describe('tableEllipsis', () => {
  it('限制气泡尺寸并支持长文本换行与内部滚动', () => {
    expect(tableEllipsis).toEqual({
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
  })
})
