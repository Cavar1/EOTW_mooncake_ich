/** 注入提示词管理（管理端）：分页、新增、修改、启用切换、删除，以及对话侧读取启用项 */
import * as chatPromptStore from '../store/chatPrompt.js'
import type { ChatPromptEntity, ChatPromptPage } from '../store/chatPrompt.js'
import { BusinessError } from './errors.js'

/** 提示词内容最大长度（text 字段，按码点控制在合理范围） */
const MAX_PROMPT_CHARS = 4000

/** 校验提示词内容长度 */
function assertContent(content: string): void {
  if ([...content].length > MAX_PROMPT_CHARS) {
    throw new BusinessError(400, `提示词不能超过 ${MAX_PROMPT_CHARS} 个字符`)
  }
}

/** 分页查询提示词 */
export async function pagePrompts(pageNo: number, pageSize: number): Promise<ChatPromptPage> {
  return chatPromptStore.page(pageNo, pageSize)
}

/** 新增提示词（默认不启用） */
export async function createPrompt(content: string, adminId: number): Promise<ChatPromptEntity> {
  assertContent(content)
  const id = await chatPromptStore.create(content, adminId)
  const prompt = await chatPromptStore.findById(id)
  if (!prompt) {
    throw new Error(`prompt created but not found: ${id}`)
  }
  return prompt
}

/** 修改提示词内容 */
export async function updatePrompt(
  id: number,
  content: string,
  adminId: number,
): Promise<ChatPromptEntity> {
  const current = await chatPromptStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '提示词不存在')
  }
  assertContent(content)
  await chatPromptStore.update(id, content, adminId)
  const prompt = await chatPromptStore.findById(id)
  if (!prompt) {
    throw new BusinessError(404, '提示词不存在')
  }
  return prompt
}

/** 启用指定提示词（互斥清除其它启用项） */
export async function enablePrompt(id: number, adminId: number): Promise<ChatPromptEntity> {
  const current = await chatPromptStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '提示词不存在')
  }
  await chatPromptStore.enable(id, adminId)
  const prompt = await chatPromptStore.findById(id)
  if (!prompt) {
    throw new BusinessError(404, '提示词不存在')
  }
  return prompt
}

/** 取消启用 */
export async function disablePrompt(adminId: number): Promise<void> {
  await chatPromptStore.disableAll(adminId)
}

/** 删除提示词（启用中的不可删） */
export async function deletePrompt(id: number): Promise<void> {
  const current = await chatPromptStore.findById(id)
  if (!current) {
    throw new BusinessError(404, '提示词不存在')
  }
  if (current.enabled) {
    throw new BusinessError(400, '启用中的提示词不可删除，请先停用')
  }
  await chatPromptStore.remove(id)
}

/** 对话侧读取启用中的提示词内容，无启用项返回 null */
export async function getEnabledPrompt(): Promise<string | null> {
  const prompt = await chatPromptStore.findEnabled()
  return prompt?.promptContent ?? null
}
