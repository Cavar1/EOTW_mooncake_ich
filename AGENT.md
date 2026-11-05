# AGENT.md

## 一、项目简介

「月饼映匠心」—— 广式月饼非遗文化展示系统（mooncake-ich）。

以广式月饼制作技艺（非物质文化遗产）为主题的内容展示 + 智能问答平台。内容主线为"赏其形、知其史、学其技、传其神"。

**刻意保持简单**，当前范围收敛为：

- 前台（web）：用户界面，浏览文章、登录、打卡、问答
- 管理端（admin）：管理面板，内容管理
- 后端（server）：文章、用户、管理员、对话（问答）、打卡

## 二、技术栈

| 层     | 技术                                                                                        |
| ------ | ------------------------------------------------------------------------------------------- |
| 前端   | Vue 3 + Vite + TypeScript + Pinia + vue-router + Naive UI（仅 admin）；admin / web 两个 SPA |
| 后端   | Express 5 + TypeScript（tsx 运行，ESM）                                                     |
| 数据库 | MySQL 8（建表脚本在 `docs/*.sql`）                                                          |
| 缓存   | Redis（node-redis v6，仅作查询缓存，不可用时降级直查 MySQL）                                |
| 工程   | pnpm workspace monorepo；Prettier 统一格式；无 ESLint                                       |
| 测试   | Vitest 4（server：Node + supertest；admin/web：jsdom + @vue/test-utils）                    |

## 三、仓库结构

```
mooncake-ich/
├── .agent/plan/            # 计划书（见"开发约定"）
├── apps/
│   ├── server/             # @mooncake/server —— Express API（端口 3000），tests/ 为后端测试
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

**骨架已搭好，管理端后端已成形。** 截至 2026-11-05：

- [x] monorepo 骨架、三个应用可并行启动（`pnpm dev`），`/api/health` 正常（计划书 `.agent/plan/init-monorepo.md` 已完成）
- [x] 数据库设计启动：`docs/` 下已有 `cake_user`、`cake_admin`、`cake_auth`、`cake_admin_auth`、`cake_doc`、`cake_doc_body`、`cake_doc_category` 七张表的建表 SQL（前台用户与管理员两套独立账号，不含角色/权限体系；`cake_doc.doc_category_id` 外键关联 `cake_doc_category`，分类删除受外键约束保护；`cake_doc_category.category_name` 为 `varchar(50)` 且唯一；`cake_auth` / `cake_admin_auth` 含 `expire_time`，`cake_admin_auth` 另含 `login_ip`、`login_ua`、`last_active_time` 会话审计字段）
- [x] 后端已接入 MySQL：`store/db.ts` 连接池（含 `withTransaction` 事务辅助） + 上述各表的数据访问层完成（计划书 `.agent/plan/user-store.md`、`.agent/plan/user-admin-split.md`、`.agent/plan/doc-store.md`、`.agent/plan/doc-store-sql-sync.md`）
- [x] 管理端后端完成：认证（登录/下线/状态）、管理员管理、文档管理、文档分类管理（列表带文档数 / 单个查询 / 新增 / 改名 / 删除，分类名唯一、仍被文档引用时拒绝删除）、令牌管理（会话分页/单条吊销/按管理员吊销）的 `service/` + `/api/admin` 路由 + `requireAdmin` 鉴权中间件，附 Vitest 单元/接口测试（计划书 `.agent/plan/admin-service.md`、`.agent/plan/admin-doc-category-manage.md`）；令牌为不透明随机串，入库 `cake_admin_auth`，每请求查库校验；令牌带过期时间（`ADMIN_TOKEN_TTL` 可配，默认 7 天）且校验时滑动续期，改密与删除管理员会联动吊销会话（计划书 `.agent/plan/admin-token-manage.md`）
- [x] Vitest 测试体系已配置（根 `vitest.config.ts` 聚合三应用、各包 `tests/` 目录）；server 已有 `tests/service`、`tests/routes`、`tests/store` 下的用例
- [x] 后端已接入 Redis 缓存：`store/redis.ts` 封装懒连接与读写（失败降级直查 MySQL），service 层查询走 cache-aside、写后删除缓存，统一 TTL 600 秒（`REDIS_CACHE_TTL` 可配）（计划书 `.agent/plan/server-redis-cache.md`）
- [x] 前台后端完成：用户认证（注册/登录/下线/状态，令牌入库 `cake_auth`，实现对齐管理端，含 `expire_time` 与滑动续期，`USER_TOKEN_TTL` 可配）+ 文档浏览（分类列表、分页（可选 `categoryId` 筛选）、详情、正文；前台形状不含时间与人员字段），附 Vitest 测试（计划书 `.agent/plan/web-service.md`）
- [x] 管理端前端：登录页 + 主界面布局（顶栏 / 左侧菜单 / 内容区）+ 文档管理 + 文档分类管理 + 管理员管理（含吊销令牌）+ 会话管理 + 对话/打卡占位页，含鉴权守卫、令牌持久化与 Naive UI 扁平直角主题（计划书 `.agent/plan/admin-panel-ui.md`、`.agent/plan/admin-token-manage.md`、`.agent/plan/admin-doc-category-manage.md`）
- [ ] 前台（web）仅有骨架首页（HomeView），路由、状态管理待扩展
- [ ] 对话（问答）、打卡功能完全未动工
- [x] 令牌超时机制：两张令牌表补 `expire_time`，签发写入、校验判断过期、剩余寿命过半滑动续期、登录时清理过期行；管理端另有会话管理接口（计划书 `.agent/plan/admin-token-manage.md`）

**后端开发计划（待办）**：对话（问答）与打卡功能，计划在其它功能开发成熟后再开始。

## 五、开发约定

### 代码风格

- 每个代码文件**第一行写文件级注释**，几个字简洁说明该文件实现什么，格式：`/** 说明 */`（中文）。
- Prettier 统一格式：**无分号、单引号、2 空格缩进、printWidth 100、trailingComma all、LF**。提交前跑 `pnpm format`。
- TypeScript 全程 strict；`verbatimModuleSyntax` 开启，类型导入必须写 `import type`。
- 后端 ESM，import 相对路径带 `.js` 后缀（如 `./health.js`）。
- 中文注释与文案、英文标识符；变量/函数 camelCase，文件名 camelCase，组件名 PascalCase（.vue）。

### 模块结构习惯

- 后端：`config/`（环境变量）、`routes/`（路由，按业务拆文件并在 `routes/index.ts` 汇总）、`middlewares/`（错误处理、鉴权等）、`service/`（业务逻辑，按业务域拆文件，调用 `store/`，不感知 Express）、`store/`（数据访问层，按表拆文件，统一经 `store/db.ts` 的连接池访问，查询出口 camelCase；`redis.ts` 为缓存读写封装，操作失败仅告警并降级，绝不抛错）、`tests/`（Vitest 测试，目录与 `src/` 镜像，用 `vi.mock` 隔离 store/service/缓存，不依赖真实数据库与 Redis）。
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

### 工作流

- 新增依赖、端口、脚本、目录结构等约定变更时，同步更新本文件。
- 已 `git init -b main`，但**不擅自创建提交**，由用户明确要求后再提交。

### 环境注意

- pnpm install 等命令需脱离沙箱执行（写入路径在工作区白名单之外）。
- pnpm 12 用 `pnpm-workspace.yaml` 的 `allowBuilds` 白名单放行 esbuild 构建脚本。

## 六、何时更新本文件

出现以下变动时，请同步修订 AGENT.md 对应章节：

1. **项目范围/功能域**增减（如决定接入 LLM 问答、增加收藏/搜索）→ 更新"项目简介""当前状态"。
2. **表结构**新增或调整 → 更新"当前状态"中的数据库清单，并保证 `docs/*.sql` 与之一致。
3. **端口、代理、目录结构、依赖、脚本**变化 → 更新"仓库结构""技术栈"。
4. **约定变化**（代码风格、工作流、提交流程等）→ 更新"开发约定"。
5. 阶段性验收完成（如"后端鉴权完成""前端页面完成"）→ 更新"当前状态"勾选。
6. 测试设施（框架、目录、脚本、依赖）变化 → 更新"技术栈"与"开发约定 · 测试"。
