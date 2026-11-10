/** 表格省略与长内容气泡配置 */
import type { EllipsisProps } from 'naive-ui'

/** 限制详情气泡尺寸，长文保留换行并在内部滚动 */
export const tableEllipsis: EllipsisProps = {
  tooltip: {
    scrollable: true,
    contentStyle: {
      maxWidth: 'min(480px, calc(100vw - 32px))',
      maxHeight: '50vh',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    },
  },
}
