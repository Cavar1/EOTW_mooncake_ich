# 月饼映匠心

「月饼映匠心」是一个以广式月饼制作技艺为主题的非遗文化展示与智能问答系统。项目围绕“赏其形、知其史、学其技、传其神”组织内容，提供文章浏览、站内搜索、智能问答、阅读打卡和后台内容管理等能力。

## 功能特性

### 前台站点

- 首页文化主题展示与文章分类浏览
- Markdown 文章详情、关键词搜索与正文节选高亮
- 用户注册、登录、下线及登录状态恢复
- 多会话智能问答，支持 SSE 流式输出与站内资料检索
- 阅读进度记录与任务打卡：读完 20 篇不同文章并完成 3 次有效对话后，可完成一次永久打卡

### 管理后台

- 文档、文档分类、管理员和前台用户管理
- 管理员及用户登录会话查询、吊销与批量吊销
- 问答提示词维护与对话记录查看
- 文章阅读、有效对话和打卡记录统计
- 独立管理员认证与鉴权守卫

### 服务端

- 用户与管理员两套独立账号、令牌体系
- MySQL 数据持久化，关键业务数据采用软删除
- Redis 查询缓存、对话消息快照与生成任务队列；缓存与快照异常可降级，队列不可用时提问直接失败
- 对话生成由独立 worker 进程消费 Redis Stream，API 重启、崩溃或扩容都不影响已受理的回答
- 基于 OpenAI 兼容协议接入大语言模型，默认适配 DeepSeek
- 统一的 `{ code, message, data }` API 响应结构

## 技术栈

| 层级          | 技术                                         |
| ------------- | -------------------------------------------- |
| 前台 / 管理端 | Vue 3、Vite、TypeScript、Pinia、Vue Router   |
| 前台文章渲染  | markstream-vue                               |
| 管理端 UI     | Naive UI                                     |
| 服务端        | Node.js、Express 5、TypeScript、tsx          |
| 数据库        | MySQL 8                                      |
| 缓存 / 队列   | Redis、node-redis（Stream 作为对话任务队列） |
| 模型接入      | OpenAI SDK（OpenAI 兼容协议）                |
| 工程化        | pnpm workspace、Prettier                     |
| 测试          | Vitest、Vue Test Utils、Supertest、jsdom     |

## 项目结构

```text
mooncake-ich/
├── apps/
│   ├── server/             # Express API 服务（默认端口 3000）与对话 worker 入口
│   ├── admin/              # 管理后台 SPA，默认端口 5173
│   └── web/                # 前台站点 SPA，默认端口 5174
├── packages/
│   └── shared/             # 前后端共享 TypeScript 类型
├── docs/
│   ├── articles/           # 广式月饼相关文章资料
│   ├── cake_*.sql          # MySQL 建表脚本
│   └── api.yaml            # OpenAPI 接口文档
├── .env.example            # 环境变量示例
├── package.json            # 根工作区脚本
├── pnpm-workspace.yaml     # pnpm 工作区配置
└── vitest.config.ts        # 聚合测试配置
```

## 快速开始

### 环境要求

- Node.js `>= 20.19.0`
- pnpm `12.14.0`
- MySQL 8
- Redis（对话问答必填：生成任务队列与消息快照都依赖它；其余功能在 Redis 不可用时降级直查 MySQL）
- 可用的 OpenAI 兼容模型 API（仅智能问答功能需要）

### 1. 安装依赖

```bash
pnpm install
```

### 2. 配置环境变量

复制环境变量示例文件到服务端目录：

```bash
cp .env.example apps/server/.env
```

根据本地环境修改 `apps/server/.env`，重点检查以下配置：

| 配置项                      | 说明                            |
| --------------------------- | ------------------------------- |
| `DB_HOST` / `DB_PORT`       | MySQL 地址与端口                |
| `DB_USER` / `DB_PASSWORD`   | MySQL 用户名与密码              |
| `DB_NAME`                   | 数据库名，默认为 `mooncake_ich` |
| `REDIS_HOST` / `REDIS_PORT` | Redis 地址与端口                |
| `LLM_BASE_URL`              | OpenAI 兼容接口地址             |
| `LLM_API_KEY`               | 模型服务密钥，智能问答必填      |
| `LLM_MODEL`                 | 主问答模型                      |
| `LLM_SHADOW_MODEL`          | 问答内容审核模型                |

完整的令牌、缓存和对话参数说明见 `.env.example`。

### 3. 初始化数据库

创建数据库：

```sql
CREATE DATABASE IF NOT EXISTS mooncake_ich
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

建表脚本不会自动创建数据库。请在 `mooncake_ich` 数据库中按以下顺序执行 `docs/` 下的 SQL 文件，以满足外键依赖：

```text
1.  cake_user.sql
2.  cake_admin.sql
3.  cake_auth.sql
4.  cake_admin_auth.sql
5.  cake_doc_category.sql
6.  cake_doc.sql
7.  cake_doc_body.sql
8.  cake_chat_session.sql
9.  cake_chat_message.sql
10. cake_chat_prompt.sql
11. cake_read_record.sql
12. cake_checkin_chat.sql
13. cake_checkin.sql
```

### 4. 创建初始管理员

项目不会自动生成默认管理员。可以在项目根目录生成密码的 bcrypt 哈希：

```bash
pnpm -F @mooncake/server exec node --input-type=module -e "import bcrypt from 'bcryptjs'; console.log(bcrypt.hashSync('请替换为你的密码', 10))"
```

将命令输出的哈希填入下面的 SQL 并执行：

```sql
INSERT INTO cake_admin (name, password)
VALUES ('admin', '<bcrypt-hash>');
```

请勿将明文密码直接写入数据库，也不要在公开仓库中提交真实密码或密钥。

### 5. 启动开发环境

```bash
pnpm dev
```

该命令会并行启动 API 服务、对话 worker、管理端和前台站点：

| 服务     | 地址                             |
| -------- | -------------------------------- |
| 前台站点 | http://localhost:5174            |
| 管理后台 | http://localhost:5173            |
| API 服务 | http://localhost:3000/api        |
| 健康检查 | http://localhost:3000/api/health |

对话 worker 不监听端口，作为独立进程消费 Redis Stream 中的生成任务；未启动时提问仍会受理并返回 `messageId`，但回答要等 worker 上线后才开始生成。

两个前端开发服务器均会将 `/api` 请求代理到 `http://localhost:3000`。

也可以分别启动：

```bash
pnpm dev:server
pnpm dev:worker
pnpm dev:admin
pnpm dev:web
```

## 常用命令

| 命令                | 说明                                    |
| ------------------- | --------------------------------------- |
| `pnpm dev`          | 并行启动 API、对话 worker、管理端与前台 |
| `pnpm dev:server`   | 仅启动 API 服务                         |
| `pnpm dev:worker`   | 仅启动对话 worker                       |
| `pnpm dev:admin`    | 仅启动管理后台                          |
| `pnpm dev:web`      | 仅启动前台站点                          |
| `pnpm build`        | 构建服务端、管理端和前台站点            |
| `pnpm typecheck`    | 执行所有工作区的 TypeScript 类型检查    |
| `pnpm test`         | 运行全部测试                            |
| `pnpm test:watch`   | 以监听模式运行测试                      |
| `pnpm format`       | 使用 Prettier 格式化项目                |
| `pnpm format:check` | 检查代码格式                            |

运行单个工作区的测试：

```bash
pnpm -F @mooncake/server test
pnpm -F @mooncake/admin test
pnpm -F @mooncake/web test
```

## 构建与运行

构建全部应用：

```bash
pnpm build
```

启动构建后的 API 服务与对话 worker（两者需分别运行）：

```bash
pnpm -F @mooncake/server start
pnpm -F @mooncake/server start:worker
```

前端构建产物分别位于 `apps/admin/dist/` 和 `apps/web/dist/`，可交由 Nginx 等静态服务器托管。部署时需将前端的 `/api` 请求反向代理到 API 服务，并正确配置服务端的 `CORS_ORIGINS`。

## API 说明

完整的 OpenAPI 3.1 文档位于 [`docs/api.yaml`](docs/api.yaml)，本地开发的基础地址为：

```text
http://localhost:3000/api
```

除流式接口外，响应统一采用以下结构：

```json
{
  "code": 0,
  "message": "ok",
  "data": {}
}
```

需要认证的接口通过以下请求头携带令牌：

```text
Authorization: Bearer <token>
```

前台用户与管理员令牌相互独立，不能混用。智能问答使用 SSE 传输消息快照、阶段变化、正文增量和结束事件。

## 开发约定

- TypeScript 全程启用 strict，类型导入使用 `import type`。
- 后端采用 ESM，相对路径导入保留 `.js` 后缀。
- 后端调用方向固定为 `routes → service → store`。
- 前端按 `api`、`router`、`stores`、`layouts`、`views`、`utils` 等目录组织代码。
- 代码格式统一为无分号、单引号、2 空格缩进，提交前运行 `pnpm format`。
- 测试文件放在各应用的 `tests/` 目录中，命名为 `*.test.ts`。
- 不提交 `.env`、真实密钥、构建产物或依赖目录。

更完整的架构和协作约定见 [`AGENT.md`](AGENT.md)。
