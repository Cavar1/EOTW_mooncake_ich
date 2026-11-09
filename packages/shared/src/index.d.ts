/**
 * 前后端共享的类型定义入口
 *
 * 本包为纯类型包（仅 .d.ts），不产出任何运行时文件，
 * 因此前后端都无需额外构建步骤即可直接引用。
 */

/** 后端统一响应结构 */
export interface ApiResponse<T = unknown> {
  /** 业务状态码，0 表示成功 */
  code: number
  /** 提示信息 */
  message: string
  /** 业务数据 */
  data: T
}

/** 对话消息状态：进行中 / 完成 / 中断 */
export type ChatMessageStatus = 'streaming' | 'done' | 'aborted'

/** 消息阶段（进行中时前端据此显示「想一下」「看看文章」提示） */
export type ChatPhase = 'thinking' | 'tool' | 'writing'

/** 用户视角的会话 */
export interface ChatSession {
  id: number
  title: string
  /** 是否已封禁（对话超时终止后不可再提问） */
  banned: boolean
  createTime: string
  updateTime: string
}

/** 用户视角的消息（已过滤工具行与思维链） */
export interface ChatMessage {
  id: number
  sessionId: number
  seq: number
  role: 'user' | 'assistant'
  content: string
  status: ChatMessageStatus
  createTime: string
}

/** 会话详情（含消息历史） */
export interface ChatSessionDetail {
  session: ChatSession
  messages: ChatMessage[]
}

/** 管理端视角的消息（含思维链与工具调用全过程，角色含 tool） */
export interface AdminChatMessage {
  id: number
  sessionId: number
  seq: number
  role: 'user' | 'assistant' | 'tool'
  content: string
  status: ChatMessageStatus
  createTime: string
  reasoning: string | null
  toolCalls: unknown | null
  toolCallId: string | null
}

/** 管理端会话详情 */
export interface AdminChatSessionDetail {
  session: ChatSession & { userId: number }
  messages: AdminChatMessage[]
}

/** 注入提示词 */
export interface ChatPrompt {
  id: number
  promptContent: string
  enabled: boolean
  createTime: string
  creatorId: number
  updateTime: string
  updaterId: number
}

/** 提问受理结果（事务已在后台运行） */
export interface ChatAskResult {
  messageId: number
  sessionId: number
}

/** 打卡状态（目标值由后端下发，前端不写死） */
export interface CheckinStatus {
  /** 已读完的不同文章数 */
  readCount: number
  /** 阅读目标数 */
  readTarget: number
  /** 已完成的有效对话数 */
  chatCount: number
  /** 对话目标数 */
  chatTarget: number
  /** 是否已完成打卡（每人永久一次） */
  completed: boolean
  /** 完成打卡时间，未完成为 null */
  completedTime: string | null
}

/** 阅读上报结果 */
export interface CheckinReadResult {
  /** 上报后已读完的不同文章数 */
  readCount: number
}

/** 单篇文档已读状态（文章页「已读完」提示用） */
export interface CheckinReadState {
  read: boolean
}

/** 当前用户全部已读文档 ID（文章侧栏隐性提示用） */
export interface CheckinReadList {
  docIds: number[]
}

/** 文章读完统计汇总数字 */
export interface AdminReadStatsSummary {
  /** 读完总人次 */
  totalReads: number
  /** 读完用户数 */
  readUserCount: number
  /** 被读文档数 */
  readDocCount: number
}

/** 文章读完统计：全局聚合（每篇读完人数排行） */
export interface AdminReadStatsAggregate {
  mode: 'aggregate'
  summary: AdminReadStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    docId: number
    title: string
    readCount: number
    lastReadTime: string
  }[]
}

/** 文章读完统计：单用户明细 */
export interface AdminReadStatsRecords {
  mode: 'records'
  summary: AdminReadStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    docId: number
    title: string
    readTime: string
  }[]
}

/** 文章读完统计（管理端） */
export type AdminReadStats = AdminReadStatsAggregate | AdminReadStatsRecords

/** 有效对话统计汇总数字 */
export interface AdminChatStatsSummary {
  /** 有效对话总次数 */
  totalChats: number
  /** 参与用户数 */
  chatUserCount: number
}

/** 有效对话统计：全局聚合（每用户次数排行） */
export interface AdminChatStatsAggregate {
  mode: 'aggregate'
  summary: AdminChatStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    userId: number
    /** 用户名，用户已删除时为 null */
    userName: string | null
    chatCount: number
    lastChatTime: string
  }[]
}

/** 有效对话统计：单用户明细 */
export interface AdminChatStatsRecords {
  mode: 'records'
  summary: AdminChatStatsSummary
  total: number
  page: number
  pageSize: number
  list: {
    messageId: number
    chatTime: string
  }[]
}

/** 有效对话统计（管理端） */
export type AdminChatStats = AdminChatStatsAggregate | AdminChatStatsRecords

/** 打卡完成记录分页（管理端，可按用户筛选） */
export interface AdminCheckinStatsPage {
  summary: {
    /** 完成打卡总人数 */
    totalCheckins: number
  }
  total: number
  page: number
  pageSize: number
  list: {
    userId: number
    /** 用户名，用户已删除时为 null */
    userName: string | null
    checkinTime: string
  }[]
}
