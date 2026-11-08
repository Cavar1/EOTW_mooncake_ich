/** 影子 AI 审核：判断用户提问是否属于月饼 / 中秋节话题，只接受明确的「是」 */
import { env } from '../config/env.js'
import { completeOnce } from './llm.js'

/** 影子 AI 的系统提示：要求只回答「是」或「否」 */
const AUDIT_SYSTEM_PROMPT = [
  '你是内容审核员。判断用户的问题是否与「月饼」或「中秋节」相关。',
  '只输出一个字：相关回答「是」，无关回答「否」。不要输出任何解释、标点或其它内容。',
].join('\n')

/** 归一化模型输出：去掉空白与常见标点 */
function normalize(answer: string): string {
  return answer.replace(/[\s。，,.!！?？"'“”‘’]/g, '')
}

/** 审核用户提问：必须明确回答「是」才通过；答非所问、出错、超时一律不通过 */
export async function isOnTopic(question: string): Promise<boolean> {
  try {
    const answer = await completeOnce({
      model: env.llm.shadowModel,
      thinking: false,
      messages: [
        { role: 'system', content: AUDIT_SYSTEM_PROMPT },
        { role: 'user', content: question },
      ],
    })
    return normalize(answer) === '是'
  } catch (err) {
    console.warn('[chat] 影子审核失败，按不通过处理：', (err as Error | undefined)?.message ?? err)
    return false
  }
}
