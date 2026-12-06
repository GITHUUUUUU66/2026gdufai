# 其喵理财助手（记账与消费分析 AI 助手）

> 2026 GDUF AI Studio 考核 · 方向一 · 选题 A。
> 状态：代码与文档定稿，进入交付验收与答辩阶段（2026-12-05 定稿）。真实 AI 语音 / 完整追问验收与手机真机复测仍需在有效密钥环境完成，未完成项见 [docs/PROBLEMS_AND_GAPS.md](docs/PROBLEMS_AND_GAPS.md)；**启动命令必须与实际一致**。
> 前端页面路由：`/`（首页与 AI 对话）、`/capture`（智能记账）、`/transactions`（账单明细）、`/stats`（消费统计）、`/budget`（月度预算）；AI 对话保留右下角「问问 AI」悬浮窗，原 `/assistant` 独立页已下线并重定向到首页。

## 项目说明

用一句话、一段语音或一张小票照片完成记账；用自然语言查账（「上个月吃饭花了多少？」）；为类别或总额设定月度预算并在接近或超支时提醒。信息不全时系统主动追问，而不是猜一个数。

## 在线评审

电脑或手机浏览器均可访问。[打开其喵记账](https://qimiaojizhang.cn/)

| 评审账号 | 密码 |
| --- | --- |
| `qimiao_review` | `Qr8!IfJwH3gWASvZzUc26cijS2rV` |

1. **智能记账**。录入一笔虚构的「午饭 20 元」，核对草稿后确认入账。也可以试传一张虚构小票或一段测试录音。
2. **账单明细**。找到刚入账的记录，展开详情，核对金额、类别和录入方式。
3. **自然语言查账**。回到首页问「本月花了多少？」或「本月餐饮支出是多少？」，对照账单核验结果。
4. **月度预算**。设置测试预算，再录入支出，检查已用金额、剩余金额和达到告警阈值后的状态。

同一个评审账号会保留此前的测试记录，请使用虚构数据。详细验收清单和问题反馈见 [Issue #161](https://github.com/Tarnishedtaffy/2026gdufai/issues/161)。

## 功能清单

| # | 功能 | 模块 | 状态 | 验证方式 |
|---|---|---|---|---|
| MVP-1 | 自然语言 / 语音记账 + 小票截图 OCR，识别结果可确认修正 | M1 | 已实现（上传/抽取路由、文字/语音/图片识别、追问与确认入库、附件体积/MIME 校验、核对台刷新与附件说明合并已合入） | 单元测试 stub + 路由级虚构素材验证；真实 AI 语音与完整追问链路人工验收待补 |
| MVP-2 | 消费自动分类，按类别 / 时间维度统计 | M2 | 已实现分类入库、统计与中性记录处理 | backend test/m2；frontend/verify2.test.ts |
| MVP-3 | 自然语言查账与 AI 助手多轮对话 | M3 + 前端 | 真实模式下右下角「问问 AI」悬浮窗通过服务端 `POST /api/assistant/chat`（Responses 协议）调用受控查账/预算/草稿工具；统计页与离线演示模式保留 `query.ts` 双轨规则解析 | backend test/assistant；frontend/app-query.test.ts、app-assistant.test.ts |
| MVP-4 | 月度预算设定与超支提醒 | M4 | 已实现预算 CRUD、告警重算和可选 SMTP 邮件通知 | backend test/m4；frontend/app-budget.test.ts |
| 扩展 | 多轮追问、可视化报表 | — | 已实现（多轮追问、统计图与近 7 天记账树） | 前后端测试与浏览器回归 |
| 扩展 | 游戏化成长 | M2 + 前端 | 已实现（累计记账天数、阶段与距下一阶段天数） | backend test/m2/recording-progress.test.ts；frontend/app-recording-tree.test.ts |
| 扩展 | 异常审计 | M2 + 前端 | 已实现月度类别级审计（只读）与单笔异常标记（v1.16 写入 `anomalyFlag` / `anomalyReason`） | backend test/m2/audit-monthly.test.ts、transaction-anomaly.test.ts；frontend app-audit.test.ts |

## 技术栈与架构

- 后端：Node.js + TypeScript + Fastify + SQLite（better-sqlite3）
- 前端：Vite + Vue 3 + TypeScript
- AI 能力：OpenAI 兼容协议统一适配（M1 通过 Node 22 原生 `fetch` 调用 Chat Completions JSON 文本/追问抽取、Vision 多模态小票识别与 `/audio/transcriptions` 语音转写，支持 DeepSeek `/tools/ocr`、`/tools/asr` 等；「问问 AI」多轮 Agent 对话通过服务端 `POST /api/assistant/chat` 调用 **Responses 协议 `POST {LLM_API_BASE_URL}/responses`** 并显式设置 `store: false`；选型见 [ADR-0002](docs/decisions/ADR-0002-m1-ai-provider-adapter.md)）
- 工程：pnpm workspace、Vitest、Docker Compose

架构与模块边界见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，选型理由见 [ADR-0001](docs/decisions/ADR-0001-tech-stack.md)。

## 快速开始

### Docker（本地复现）

```bash
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
docker compose up --build
# 浏览器打开 http://localhost:3000
```

| 项 | 值 |
|---|---|
| 端口 | 默认 `127.0.0.1:3000`，宿主端口可用 `.env` 中的 `PORT` 调整 |
| 数据持久化 | Compose 命名卷 `app-data`（SQLite）与 `app-uploads`（上传文件） |
| 环境变量 | 见 [.env.example](.env.example) |

镜像以非 root 用户运行，由 Fastify 在同一端口托管 Vue 构建产物和 API。
构建和运行固定使用 `node:22.23.5-bookworm-slim` 及 Dockerfile 中的 digest，CI 使用 `.node-version` 中的同一版本；升级时同步更新这两处并重新验证。该标签已对照 [Docker 官方镜像清单](https://github.com/docker-library/official-images/blob/master/library/node) 和 registry manifest 核实。
`assets/` 中符合 Vite 默认八位 hash 命名的资源使用一年 immutable 缓存；所有 HTML（含 Vue 页面回退）及未版本化文件使用 `no-cache`，浏览器通过 ETag 重新验证。
镜像中的前端固定使用真实 API（`VITE_USE_MOCK=false`）。采集页已接入文字、图片、语音上传与识别，支持追问补全和明确确认后提交 M2；真实识别需在 `.env` 配置可用的 AI 密钥。容器启动检查和记账流程回归分别验证。
数据库与上传目录在容器内固定为 `/app/data/app.db`、`/app/uploads`；`docker compose down` 保留数据，`down --volumes` 会删除数据。
部署与本地运行时，`UPLOAD_DIR` 应指向真实受控目录（勿经由不可控符号链接）；受控读写在 Linux 下通过 `O_NOFOLLOW`、`fstat` 与逐级 `realpath` 拦截符号链接与 TOCTOU，Windows 下 `O_NOFOLLOW` 回退并由逐级 `lstat` + `realpath` 校验兜底。

### 用户与鉴权变量（契约 v1.2 / v1.12 DSH 风格会话扩展）

| 变量 | 默认值 | 用途 | 实现状态 |
|---|---|---|---|
| `AUTH_REQUIRED` | 非 `test` 环境为 `true` | 开启全站强门禁；未登录时拦截全部业务 `/api/*` 并锁定前端在星空登录门禁 | 已实现（`onRequest` + 前端门禁） |
| `AUTH_ALLOW_REGISTER` | 生产 `false` / 非生产 `true`（docker compose 演示容器显式默认 `true`，属演示例外） | 是否开放自助注册；未预置管理员且开放注册时，首个账号自动成为 `admin`，其余为 `user`，数据按 `userId` 严格隔离 | 已实现（`POST /api/auth/register`） |
| `AUTH_SESSION_TTL_SEC` | `604800`（7 天） | SQLite `auth_sessions` 持久化会话与 `HttpOnly` Cookie 有效期（秒） | 已实现 |
| `AUTH_COOKIE_SECURE` | `false` | 强制 Cookie 携带 `Secure`（或由 `X-Forwarded-Proto: https` 自动开启） | 已实现 |
| `TRUST_PROXY` | `false` | 是否信任反向代理的 `X-Forwarded-For` / `X-Forwarded-Host`；仅部署在可信反代后时设为 `true`，否则按 `Host` 校验同源写请求 | 已实现 |
| `AUTH_ADMIN_USERNAME` / `AUTH_ADMIN_PASSWORD` / `AUTH_ADMIN_PASSWORD_HASH` | 空 | 可选启动期预置管理员（绑定 `DEMO_USER_ID`，密码使用 Node 原生 `scrypt` 加盐哈希） | 已实现（`seedAdminAccount`） |
| `DEMO_USER_ID` | `u_001` | Bearer 兼容模式与开发免密模式的默认用户；多用户 Cookie 会话各自使用独立 `userId` | 已实现（服务端校验 + 前端 `VITE_DEMO_USER_ID`） |
| `APP_AUTH_TOKEN` | `change-me` | 兼容 Bearer 鉴权令牌；非占位值时可通过 `Authorization: Bearer` 接入，或与 Cookie 会话并行使用 | 已实现（`/api/*` 双轨校验） |
| `VITE_DEMO_USER_ID` | `u_001` | 前端构建期变量；必须与 `DEMO_USER_ID` 相同 | 已实现（未配置时按 `u_001`） |

`docker compose` 演示容器默认 `AUTH_ALLOW_REGISTER=true` 以便空库首次启动（这是对「生产默认 `false`」的唯一例外，见 `docker-compose.yml` 注释）；容器内 `NODE_ENV=production`，因此正式部署必须在 `.env` 中显式设为 `false`，并同时配置 `AUTH_ADMIN_USERNAME` + `AUTH_ADMIN_PASSWORD_HASH` 预置管理员，不要依赖首个注册账号成为 admin。Compose 构建自动使用 `DEMO_USER_ID` 设置前端的 `VITE_DEMO_USER_ID`。更换演示用户后执行 `docker compose up --build`；直接运行 Docker build 时可用同名 build arg 设置前端用户，并确保运行时 `DEMO_USER_ID` 相同。分开开发前后端时，在根 `.env` 中同时设置这两个变量。

默认真实模式下采用 DSH 风格「账号密码 + SQLite `auth_sessions` `HttpOnly; SameSite=Lax` Cookie + 失败限流与注册成功频控」全站门禁，支持多账号数据隔离与「设备会话」实时查看/踢出。若需自动化脚本直连，仍可配置 `APP_AUTH_TOKEN` 并通过 Bearer 头或在弹窗「服务令牌」标签接入。生产部署请先用 `AUTH_ADMIN_USERNAME` + `AUTH_ADMIN_PASSWORD_HASH` 预置管理员，并保持 `AUTH_ALLOW_REGISTER=false`；生产默认关闭自助注册，不要依赖首个注册账号成为 admin。启动时若检测到生产环境仍开放注册会打印告警。生产部署严禁提交真实 `.env` 或明文口令。

### 预算邮件通知（可选）

在 QQ 邮箱网页的设置中开启 IMAP/SMTP 服务并生成授权码。将以下变量填入服务器的 `.env`，并重新创建应用容器，以便加载新环境变量。部署前备份账本数据。

```env
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_USER=sender@example.com
SMTP_PASSWORD=
EMAIL_CODE_SECRET=
SMTP_TO=
```

`SMTP_USER` 填完整的发件邮箱，`SMTP_PASSWORD` 填 QQ 邮箱生成的授权码，端口默认 465。`EMAIL_CODE_SECRET` 可选，用于验证码 HMAC 摘要，留空回落 `SMTP_PASSWORD`；轮换该密钥会使在途验证码失效。登录后打开「月度预算 → 邮件提醒」，验证收件地址后即可接收新触发的预算邮件，也可以更换地址或关闭提醒。个人邮箱设置只需发件配置。旧部署可继续填写 `SMTP_TO` 为主账号提供默认收件人，个人设置优先；主账号关闭后仍可重新开启默认收件人。

全部留空时只保留站内告警。发件配置缺项时，启动日志会列出缺少的环境变量名，配置完整但端口或地址格式无效时启动会报错。历史站内告警不补发。预算邮件包含月份、预算范围、阈值与触发时金额。发信在后台进行，失败后等待 30 秒再重试，最多尝试三次。

验收可建一个 100 元预算，依次确认入账 79 元、1 元、20 元，分别检查收不到提醒、收到 80% 提醒、收到 100% 提醒。再次入账不应重复发送同一档提醒。

### AI 服务变量（M1 多模态识别与抽取）

| 变量 | 默认值 | 用途 | 实现状态 |
|---|---|---|---|
| `LLM_API_BASE_URL` | `https://api.openai.com/v1`（仅设 `DEEPSEEK_API_KEY` 时为 `https://api.deepseek.com/v1`） | OpenAI 兼容服务基址 | 已接入 `loadAiConfig` 与适配器 |
| `LLM_API_KEY` | 空（`null`） | 文本与追问抽取密钥；未配置且无回退时返回 `AI_NOT_CONFIGURED` | 已接入（仅服务端读取，不入前端） |
| `LLM_MODEL` | `gpt-4o-mini`（DeepSeek 域名默认 `deepseek-flash`） | 文本与追问抽取模型名 | 已接入 |
| `DEEPSEEK_API_KEY` | 空（`null`） | 可选快捷回退密钥；未配置 `LLM_API_KEY` 时自动回退为 DeepSeek 默认地址与 `deepseek-flash`，并启用 `/tools/ocr` 与 `/tools/asr` | 已接入 |
| `OCR_API_BASE_URL` / `OCR_API_KEY` / `OCR_MODEL` / `OCR_PROTOCOL` | 地址默认复用 `LLM_*`；仅同源回退复用 `LLM` 密钥（跨源须配 `OCR_API_KEY`）；DeepSeek 默认 `deepseek-ocr` | 小票图片识别独立端点与协议覆盖 | 已接入 |
| `ASR_API_BASE_URL` / `ASR_API_KEY` / `ASR_PROTOCOL` | 地址默认复用 `LLM_*`；仅同源回退复用 `LLM` 密钥（跨源须配 `ASR_API_KEY`）；DeepSeek 默认 `deepseek-asr` | 语音转写独立端点与协议覆盖（DeepSeek 预检 WAV / Ogg Opus、≤ 8 MiB 及 WAV ≤ 120 秒；Ogg Opus 时长由上游与后续路由层约束） | 已接入 |
| `ASR_MODEL` | `whisper-1`（仅 `openai-asr` 使用） | 语音转写模型名 | 已接入 |
| `AI_TIMEOUT_MS` | `30000` | 外部 AI HTTP 请求超时毫秒数（`1–2147483647`，含响应体读取） | 已接入 |

> **对话数据外发说明**：在真实模式（`VITE_USE_MOCK=false`）下使用「问问 AI」悬浮窗多轮对话时，服务端仅在用户主动提问时将对话上下文及工具查出的账单统计/明细/预算摘要发往配置的 LLM `POST /responses` 接口，并显式传入 `store: false`（DeepSeek `/v1/responses` 已实测支持，防止上游留存账务对话；兼容第三方网关以服务端支持为准）。服务端不外发密钥与宿主机文件路径，也不跳过「智能记账」确认直接写库。

### 异常审计变量（M2，契约 v1.13 §2.15）

`GET /api/audit/monthly` 只读计算月度收支异常（类别 × 方向对比基线中位数）；单笔异常 v1.16 起复用同一组阈值写入 `transactions.anomaly_flag` / `anomaly_reason`（导入/PATCH 时重算，不回填历史）。以下变量均可选，留空使用默认值；非法值在启动期直接报错，避免静默降级。

| 变量 | 默认值 | 允许范围 | 用途 |
|---|---|---|---|
| `AUDIT_BASELINE_MONTHS` | `3` | 1–24 | 基线取审计月之前最近几个有账单的完整自然月 |
| `AUDIT_MIN_BASELINE_MONTHS` | `2` | 1–`AUDIT_BASELINE_MONTHS` | 冷启动门限，不足时返回 `insufficient_history` |
| `AUDIT_EXPENSE_MIN_DELTA_CENTS` | `3000` | 0–100000000 | 支出异常最小增额（分） |
| `AUDIT_EXPENSE_MIN_PERCENT` | `30` | 0–1000 | 支出异常最小涨幅（%） |
| `AUDIT_INCOME_MIN_DELTA_CENTS` | `10000` | 0–100000000 | 收入异常最小缺口（分） |
| `AUDIT_INCOME_MIN_PERCENT` | `20` | 0–1000 | 收入异常最小跌幅（%） |
| `AUDIT_NEW_CATEGORY_MIN_CENTS` | `5000` | 0–100000000 | 新增类别进入结果的最小金额（分） |

响应里的 `thresholds` 会回显本次实际生效值，前端统计页「月度收支异常」卡片据此展示与复现。

#### 已有数据卷出现权限错误

镜像构建时的 `chown` 不会修复已经存在的命名卷。遇到 `EACCES` 或 SQLite 无法写入时，在原部署目录、使用原 Compose project 和镜像执行下面的维护流程。先停止所有写入这两个卷的服务；任何一步失败都先停止排查，备份未成功落盘前不要修改权限。

下面的备份目录和临时容器名称仅为示例，每次改用新的唯一名称；不要覆盖历史备份。离线归档同时保存整个 data 目录（含 SQLite WAL/SHM）和上传目录。
首次使用时先执行 `mkdir backups` 创建父目录；父目录已存在则跳过。

```bash
docker compose stop app
mkdir backups/permission-repair-20261117-01
docker compose run --name gdufai-backup-20261117-01 --no-deps --user 0:0 --entrypoint sh app -c 'tar -cpf /tmp/gdufai-volumes.tar -C /app data uploads'
docker cp gdufai-backup-20261117-01:/tmp/gdufai-volumes.tar ./backups/permission-repair-20261117-01/volumes.tar
tar -tf ./backups/permission-repair-20261117-01/volumes.tar
```

确认宿主机备份可以列出内容后，再运行修复并重新启动：

```bash
docker compose run --rm --no-deps --user 0:0 --entrypoint repair-volume-permissions app
docker compose up -d --no-build --wait
docker compose exec app id
```

修复脚本只调整两个现有卷中的属主以及属主的读写/目录进入权限，不跟随符号链接，不清空数据，也不使用 `chmod 777`。维护容器临时使用 root；正常应用仍以 `node` 用户运行。确认历史账单和上传文件可读后，可以用 `docker rm gdufai-backup-20261117-01` 删除备份临时容器，保留宿主机归档。
如果应用仍报错，保留卷、归档和临时容器继续排查；不要用 `down --volumes` 修复权限。宿主机 `backups/` 已排除出 Git 和 Docker 构建上下文。

### 本地开发

```bash
pnpm install
cp .env.example .env
mkdir backend/data          # 首次运行创建默认数据库目录
pnpm dev                    # 后端
# 另一个终端：pnpm dev:frontend
```

### 演示数据

仓库不预置示例 CSV：演示时通过「智能记账」录入虚构账单，或按契约 §1.1 调用 `POST /api/transactions/import` 提交虚构批次。

### CI/CD

[GitHub Actions](https://github.com/Tarnishedtaffy/2026gdufai/actions/workflows/ci.yml) 对所有 PR（含 base 为功能分支的 stacked PR）和 `main` 提交执行：

- 冻结锁文件安装、前后端类型检查、已声明的 lint（当前为 backend）、全部 Vitest 测试及前端构建；前端构建产物保存 7 天。
- Docker 构建与启动，验证首页、Vue 路由、API 404、SQLite 迁移/预设类别、非 root 运行，以及重建容器后数据库和上传卷的持久化。
- 仅主仓库 `main` 的 push 在两项检查均通过后发布 **同一个已验证镜像**（Linux amd64）到 `ghcr.io/tarnishedtaffy/2026gdufai`，标签为 `main` 和 `sha-<完整提交 SHA>`。PR、fork 和手动检查均不发布；旧提交重跑只发布 SHA 标签。

发布使用该仓库的 `GITHUB_TOKEN`，只给发布 job `packages: write`；不需要新增 PAT 或 AI 密钥。
首次发布需仓库允许 Actions 写入 Packages；若同名包已存在，需为本仓库授予该包的 Actions 访问权限。包的可见性由负责人在 GHCR 设置，私有包拉取需先登录。
建议 reviewer 将 `install / typecheck / lint / test / build` 和 `Docker build / smoke` 设为 main 的必需检查；工作流本身不修改仓库保护规则。required checks 只作用于目标为 `main` 的 PR，stacked PR 合入功能分支前仍需人工确认 `gh pr checks <n>` 非空且全绿。
本仓库使用私有仓库 Fork + PR 协作，管理员还需在 Settings → Actions → General 中允许 `Run workflows from fork pull requests`；无需开启向 fork 发送 secrets 或写权限。设置说明见 [GitHub 官方文档](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#enabling-workflows-for-forks-of-private-repositories)。

发布完成后，在 `.env` 中设置 `IMAGE_NAME=ghcr.io/tarnishedtaffy/2026gdufai:sha-<完整提交 SHA>`，执行：

```bash
docker compose pull
docker compose up -d --no-build --wait
```

`IMAGE_NAME` 只供 Compose 选择镜像。Compose 仅将非敏感的 `DEMO_USER_ID` 作为前端构建参数；其余服务端配置在运行时注入，不打包进前端。预构建镜像必须与其构建时的演示用户一致。
镜像回滚可切换到之前的 SHA 标签；已有数据库迁移需另外评估兼容性并备份。此流程提供持续交付，服务器部署仍由团队执行。

## 团队分工

> 仅使用 GitHub 用户名。日志文件名与用户名一致：`docs/agent-logs/<github-id>.md`。

| GitHub 用户名 | 角色 | 负责模块 | 个人日志 |
|---|---|---|---|
| `Tarnishedtaffy` | 主仓库负责人 / reviewer | 前端框架、Docker、代码审核、汇总日志 | [Tarnishedtaffy.md](docs/agent-logs/Tarnishedtaffy.md) |
| `mianyoubiaoqing` | 开发 | M1 多模态记账；游戏化、异常审计（暂领） | [mianyoubiaoqing.md](docs/agent-logs/mianyoubiaoqing.md) |
| `yukacezar569-blip` | 开发 | M1 多模态记账；M3 自然语言查账；答辩 PPT | [yukacezar569-blip.md](docs/agent-logs/yukacezar569-blip.md) |
| `Z_Wen` | 开发 | M2 分类入库与统计（主做分类算法）；M4 预算提醒 | [Z_Wen.md](docs/agent-logs/Z_Wen.md) |
| `huangsiting546` | 已退出项目（2026-12-02） | M2 分类入库与统计；M4 预算提醒（原职责暂由 reviewer 代管） | [huangsiting546.md](docs/agent-logs/huangsiting546.md) |

M2 与 M4 由 `Z_Wen` 与 reviewer 临时承接；`docs/contracts/` 由该组维护，huangsiting546 原负责的确认事项暂由 reviewer 代行，所有代行结论在对应 issue / PR 留痕。

## 项目文档

| 文档 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) / [CLAUDE.md](CLAUDE.md) | AI 编码代理工作规则 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Fork + PR 流程、分支与 commit 规范 |
| [docs/GLOSSARY.md](docs/GLOSSARY.md) | 项目术语规范表 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 方案设计与模块边界 |
| [docs/contracts/](docs/contracts/) | 模块间接口契约 |
| [docs/CODING_STANDARDS.md](docs/CODING_STANDARDS.md) | 编码规范 |
| [docs/AI_CODING_POLICY.md](docs/AI_CODING_POLICY.md) | AI 辅助编码规范 |
| [docs/decisions/](docs/decisions/) | 架构决策记录（ADR） |
| [docs/agent-logs/](docs/agent-logs/) | AI 辅助编码过程记录 |
| [docs/PROBLEMS_AND_GAPS.md](docs/PROBLEMS_AND_GAPS.md) | 遇到的问题与未完成项 |
