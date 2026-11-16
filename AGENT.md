# AGENT.md

## 一、项目简介

「月饼映匠心」—— 广式月饼非遗文化展示系统（mooncake-ich）。

以广式月饼制作技艺（非物质文化遗产）为主题的内容展示 + 智能问答平台。内容主线为"赏其形、知其史、学其技、传其神"。

**刻意保持简单**，当前范围收敛为：

- 前台（web）：用户界面，浏览文章、登录、打卡、问答
- 管理端（admin）：管理面板，内容管理
- 后端（server）：文章、用户、管理员、对话（问答）、打卡

## 二、技术栈

| 层     | 技术                                                                                                                  |
| ------ | --------------------------------------------------------------------------------------------------------------------- |
| 前端   | Vue 3 + Vite + TypeScript + Pinia + vue-router + Naive UI（仅 admin）+ markstream-vue（仅 web）；admin / web 两个 SPA |
| 后端   | Express 5 + TypeScript（tsx 运行，ESM）；openai SDK（OpenAI 兼容协议，接 DeepSeek）                                   |
| 数据库 | MySQL 8（建表脚本在 `docs/*.sql`）                                                                                    |
| 缓存   | Redis（node-redis v6，查询缓存、对话进行中快照与生成任务队列；缓存与快照失败降级，队列不可用不降级）                  |
| 工程   | pnpm workspace monorepo；Prettier 统一格式；无 ESLint                                                                 |
| 测试   | Vitest 4（server：Node + supertest；admin/web：jsdom + @vue/test-utils）                                              |

## 三、仓库结构

```
mooncake-ich/
├── .agent/plan/            # 计划书（见"开发约定"）
├── apps/
│   ├── server/             # @mooncake/server —— Express API（端口 3000）+ 对话 worker 入口，tests/ 为后端测试
│   ├── admin/              # @mooncake/admin —— 管理后台 SPA（端口 5173），tests/ 为组件测试
│   └── web/                # @mooncake/web —— 前台站点 SPA（端口 5174），tests/ 为组件测试
├── packages/
│   └── shared/             # @mooncake/shared —— 纯类型声明包（src/index.d.ts，零构建）
├── docs/                   # 项目文档与初始化
│   ├── *.sql               # 数据库建表 SQL
│   └── api.yaml            # API 文档（`docs/api.yaml`）
├── tsconfig.base.json      # 共享 TS 配置（strict）
└── pnpm-workspace.yaml
```

- 所有业务 API 统一挂载在 `/api` 前缀下；两个 SPA 经 Vite `server.proxy` 把 `/api` 转发到 3000。
- 统一响应格式 `{ code, message, data }`（见 `packages/shared/src/index.d.ts`）。
- 全局配置唯一出口：`apps/server/src/config/env.ts`（dotenv）。

## 四、当前状态

**骨架、后端与管理端已成形；前台 web 首页 / 文档浏览 / 登录注册 / 对话（问答）/ 打卡已交付。** 截至 2026-11-16：

- [x] monorepo 骨架：API、对话 worker 与两个 SPA 可并行启动（`pnpm dev`），`/api/health` 正常
- [x] 数据库：`docs/*.sql` 下 13 张表（`cake_user`、`cake_admin`、`cake_auth`、`cake_admin_auth`、`cake_doc`、`cake_doc_body`、`cake_doc_category`、`cake_chat_session`、`cake_chat_message`、`cake_chat_prompt`、`cake_read_record`、`cake_checkin_chat`、`cake_checkin`），前台用户与管理员两套独立账号，无角色/权限体系
- [x] 后端基础：MySQL 连接池（含事务辅助）+ 各表数据访问层；Redis 缓存（cache-aside，失败降级直查、TTL 600 秒可配）与对话任务队列（Stream，硬依赖、不降级）
- [x] 管理端后端：认证、管理员、文档、文档分类、令牌管理（会话分页 / 吊销）、用户管理（CRUD）、用户会话（分页 / 吊销 / 按用户批量吊销）、对话提示词与对话记录（查看 / 软删除）、交互统计（文章读完排行 / 有效对话排行 / 打卡完成记录，均可按用户 ID 筛选）+ `requireAdmin` 鉴权，附 Vitest 测试；用户、文档、会话采用软删除并保留历史交互统计
- [x] 前台后端：用户认证（注册 / 登录 / 下线 / 状态）+ 文档浏览（分类、分页、详情、正文）+ 文档搜索（`GET /api/docs/search`，标题 LIKE + 正文全文索引，返回标题 / 分类 ID / 正文节选，固定前 20 条）+ 对话问答（多会话、影子 AI 话题审核、队列驱动的生成事务、站内资料检索工具）+ 打卡（计次制、每人永久一次），附 Vitest 测试
- [x] 对话生成队列：Redis Stream（`chat:run`）投递 + 独立 worker 进程消费（工作区 `pnpm dev:worker`，随根 `pnpm dev` 一起启动）；消费组 + 执行租约防重复执行，`XAUTOCLAIM` 回收崩溃遗留任务，失败有限重试、超限与脏任务进死信（`chat:run:dead`），入队失败回滚占位消息并返回 503
- [x] 令牌机制：两张令牌表含 `expire_time`，签发写入、过期校验、剩余寿命过半滑动续期、登录时清理过期行；TTL 可配（管理端默认 7 天）
- [x] 管理端前端：登录 + 布局 + 文档 / 分类 / 管理员 / 会话 / 用户 / 用户会话 / 提示词管理 / 对话记录 / 交互统计（文章浏览统计、对话统计、打卡记录三页，支持按用户 ID 筛选）；含鉴权守卫、令牌持久化、Naive UI 扁平直角主题
- [x] 前台前端：首页（`mooncake_bg.jpg` 铺底 + 介绍卡）、文档浏览（分类侧栏 + 文章详情，Markdown 走 markstream-vue，滚动到底自动上报读完并显示「已读完」）、文章搜索（侧栏顶部入口 + 搜索弹窗，确认性搜索，结果显示标题 / 分类 / 正文节选并高亮关键词，点击跳转文章）、登录注册弹窗（自定义插槽版 BaseDialog：提示 / 选择 / 插槽三种用法）、智能问答（会话列表 + 聊天窗，SSE 流式渲染）、打卡页（计次进度卡片 + 完成打卡按钮）；含用户令牌持久化与状态恢复，以及「气泡 / 弹窗 / 元素旁」三级反馈（全局 `AppToast`、审核拒绝与会话终止弹窗、字段级提示）
- [x] 打卡功能：浏览 20 篇不同文章到底部 + 完成 3 次有效对话（助手回复生成完毕）→ 打卡页点击「完成打卡」，每人永久一次；前端签到占位页已由打卡页替换

### 对话系统要点

- 模型接入：OpenAI 兼容协议（DeepSeek），`config/env.ts` 的 `llm.*` 统一配置；主模型默认 `deepseek-flash` 且开启思考模式，影子 AI 默认同款但关闭思考模式。
- API 与执行解耦：`POST /api/chat/sessions/{id}/messages` 只做归属校验、并发校验、影子审核与落库，随后把生成任务投递到 Redis Stream（`chat:run`）并立即返回 `messageId`，由独立 worker 进程（`pnpm dev:worker`）消费执行；全部流式读取统一走 `GET /api/chat/messages/{id}/stream`（先 Redis 快照、再按间隔轮询增量、结束以数据库为准）。
- 队列可靠性：消费组 `chat-workers` 配合执行租约（`chat:run:lease:{messageId}`）保证同一消息只被一个 worker 执行；崩溃遗留的 pending 条目由 `XAUTOCLAIM` 回收；失败任务按 `CHAT_QUEUE_MAX_ATTEMPTS` 重投，超限与「已有中间行残留」的脏任务写入死信流 `chat:run:dead`。
- 注入提示词：管理员维护多条、互斥启用一条；每次请求前把启用项临时追加为最后一条 `system` 消息，不落库，用户端与管理端记录均不可见。
- 站内资料工具：`get_doc_body`（按 id 返回正文）、`search_docs`（标题 LIKE + 正文全文索引检索，标题命中优先、正文相关度其次，仅返回基础信息与相关度）。
- 思维链与工具调用只落库供管理端查看，不对用户端暴露；进行中按 `phase`（thinking / tool / writing）显示「想一下」「看看文章」提示。

## 五、开发约定

### 代码风格

- 每个代码文件**第一行写文件级注释**，几个字简洁说明该文件实现什么，格式：`/** 说明 */`（中文）。
- Prettier 统一格式：**无分号、单引号、2 空格缩进、printWidth 100、trailingComma all、LF**。提交前跑 `pnpm format`。
- TypeScript 全程 strict；`verbatimModuleSyntax` 开启，类型导入必须写 `import type`。
- 后端 ESM，import 相对路径带 `.js` 后缀（如 `./health.js`）。
- 中文注释与文案、英文标识符；变量/函数 camelCase，文件名 camelCase，组件名 PascalCase（.vue）。

### 模块结构习惯

- 后端：`config/`（环境变量）、`routes/`（路由，按业务拆文件并在 `routes/index.ts` 汇总）、`middlewares/`（错误处理、鉴权等）、`service/`（业务逻辑，按业务域拆文件，调用 `store/`，不感知 Express）、`store/`（数据访问层，按表拆文件，统一经 `store/db.ts` 的连接池访问，查询出口 camelCase；`redis.ts` 为缓存读写封装，操作失败仅告警并降级，绝不抛错；`queue.ts` 为对话任务队列封装，硬依赖、失败即抛错）、`worker.ts`（对话生成 worker 入口）、`tests/`（Vitest 测试，目录与 `src/` 镜像，用 `vi.mock` 隔离 store/service/缓存，不依赖真实数据库与 Redis）。
- 后端调用方向固定为 `routes → service → store`，禁止反向依赖；业务错误统一抛 `service/errors.ts` 的 `BusinessError`，由 `middlewares/error-handler.ts` 按 `code` 转成统一信封。
- 前端：`api/`（`http.ts` fetch 封装 + 统一错误与令牌注入，按业务域拆文件）、`router/`（路由表与守卫）、`stores/`（Pinia）、`layouts/`（布局）、`views/`（页面）、`utils/`（通用小工具）、`styles/`。管理端 UI 统一用 Naive UI，主题在 `App.vue` 通过 `n-config-provider` 覆盖（扁平、直角、单主色）。

### 测试

- 统一使用 Vitest 4；根 `vitest.config.ts` 聚合 `apps/*/vitest.config.ts`。`pnpm test` 跑全部项目，`pnpm test:watch` 监听，单包用 `pnpm -F <pkg> test`。
- 测试文件放各包 `tests/` 目录，命名 `*.test.ts`；后端从 `tests/` 导入源码时沿用 `.js` 后缀（如 `../src/app.js`）。
- 后端用 supertest + `createApp()` 测 HTTP，不 `listen`、不依赖 MySQL；前端用 `@vue/test-utils` + jsdom，Pinia 用 `createPinia()` + `setActivePinia`（暂不引 `@pinia/testing`）。
- 后端 `typecheck` 走 `tsconfig.test.json`（覆盖 `src` + `tests`）；`build` 仍只编译 `src`，测试不进 `dist`。

### 数据库

- 表名 `cake_` 前缀；每张表的建表 SQL 单独放在 `docs/` 下，命名 `cake_xxx.sql`，带字段注释。
- `cake_user` 与 `cake_admin` 的密码字段为 `varchar(100)`，存 bcrypt 哈希；`name` 为 `varchar(50)`。应用层统一限制：用户名最多 50 个字符、明文密码最多 24 个字符（UTF-8 编码后不得超过 bcrypt 的 72 字节，service 层用 `bcrypt.truncates()` 兜底）。
- `cake_user`、`cake_doc`、`cake_chat_session`、`cake_doc_category` 使用可空 `delete_time` 软删除；正常业务查询只取 `delete_time IS NULL`，交互统计仍 JOIN 已软删除主体以保留用户名、文档标题与历史记录。已有数据库升级时需先为这四表补 `delete_time` 字段。
- `cake_doc_category` 的分类名唯一约束建在生成列 `active_name`（未删除时等于 `category_name`，已删除为 NULL）上：同名活跃分类仍由唯一索引 `cake_doc_category_active_name_uindex` 兜底，已删除分类名可复用。存量库迁移还需 `DROP INDEX cake_doc_category_name_uindex` 并补生成列与新唯一索引（完整迁移 SQL 见 `.agent/plan/doc-category-soft-delete.md`）。

### 工作流

- 新增依赖、端口、脚本、目录结构等约定变更时，同步更新本文件。
- 已 `git init -b main`，但**不擅自创建提交**，由用户明确要求后再提交。

### 环境注意

- pnpm install 等命令需脱离沙箱执行（写入路径在工作区白名单之外）。
- pnpm 12 用 `pnpm-workspace.yaml` 的 `allowBuilds` 白名单放行 esbuild 构建脚本。
- 根 `pnpm dev` 会并行启动 API、对话 worker 与两个 SPA（`concurrently -n server,worker,admin,web`）；单独启动可用 `pnpm dev:server`、`pnpm dev:worker`、`pnpm dev:admin`、`pnpm dev:web`。只启 API 时提问会入队但不生成，SSE 停在 `streaming` 直到 worker 上线。

## 六、何时更新本文件

出现以下变动时，请同步修订 AGENT.md 对应章节：

1. **项目范围/功能域**增减（如决定接入 LLM 问答、增加收藏/搜索）→ 更新"项目简介""当前状态"。
2. **表结构**新增或调整 → 更新"当前状态"中的数据库清单，并保证 `docs/*.sql` 与之一致。
3. **端口、代理、目录结构、依赖、脚本**变化 → 更新"仓库结构""技术栈"。
4. **约定变化**（代码风格、工作流、提交流程等）→ 更新"开发约定"。
5. 阶段性验收完成（如"后端鉴权完成""前端页面完成"）→ 更新"当前状态"勾选。
6. 测试设施（框架、目录、脚本、依赖）变化 → 更新"技术栈"与"开发约定 · 测试"。
