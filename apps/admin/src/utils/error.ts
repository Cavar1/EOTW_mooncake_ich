/** 通用错误处理工具 */
/** 从任意异常中取出可展示的错误文案 */
export function getErrorMessage(err: unknown, fallback = '操作失败'): string {
  return err instanceof Error && err.message ? err.message : fallback
}
