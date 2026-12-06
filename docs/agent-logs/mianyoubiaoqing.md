# Agent 日志 · `mianyoubiaoqing`

> 写入者：`mianyoubiaoqing` 本人的代理，只追加到文件末尾。格式见 [README.md](README.md#条目模板)。
> 负责模块：见 [README 团队分工](../../README.md#团队分工)。

<!-- 在此线以下按时间顺序追加条目 -->

### LOG-mianyoubiaoqing-20261116-01

- **时间**：2026-11-16 14:40（+08:00）
- **工具/模型**：Antigravity / Claude Opus
- **模块 / 分支 / PR**：docs / `main`（项目初始化，经人同意直接提交至主仓库）/ 不适用
- **任务**：为团队 agent 制定协作与项目规范文档，搭建仓库文档骨架
- **关键提示词**：
  - 依据考核说明「方向一 · 选题 A」与模块 2 接口交接文档，制定 AGENTS.md、CLAUDE.md、术语规范表、分人日志与汇总日志
  - 立项会议纪要先脱敏再参考；技术栈以人确认的选型为准
- **代理做了什么**：
  - 新增 `AGENTS.md`、`CLAUDE.md`、`CONTRIBUTING.md`，重写 `README.md`
  - 新增 `docs/GLOSSARY.md`、`docs/ARCHITECTURE.md`、`docs/CODING_STANDARDS.md`、`docs/AI_CODING_POLICY.md`、`docs/PROBLEMS_AND_GAPS.md`
  - 将模块 2 交接文档收录为 `docs/contracts/module2-interface-v1.md`
  - 新增 `docs/decisions/ADR-0001-tech-stack.md` 与 ADR 模板
  - 新增 `docs/agent-logs/`：日志规范、5 份个人日志、`SUMMARY.md`
  - 新增 `.github` PR / issue 模板、`.gitignore`、`.env.example`、`.editorconfig`、`.gitattributes`
- **决策**：
  - 技术栈：Fastify + better-sqlite3 + Vite/Vue 3 + pnpm + Vitest（与纪要差异记入 ADR-0001）
  - 模块划分采用契约 v1 的 M1–M4；M2 与 M4 由同一组负责
  - 日志文件以 GitHub 用户名命名；因仓库公开，不使用以 QQ 号或真名拼音为前缀的邮箱命名
  - `CLAUDE.md` 通过 `@AGENTS.md` 导入，规则单一来源
- **验证**：文档类改动，无代码；人工核对仓库内未出现真实姓名、邮箱、QQ 号
- **人工审核**：分工、技术栈、日志命名方式已由人确认
- **遗留问题**：M2+M4 第二位协作者的 GitHub 用户名待补，由其在首次提交时重命名 `member-e.md` 并更新 README 分工表

### LOG-mianyoubiaoqing-20261116-02

- **时间**：2026-11-16 18:10（+08:00）
- **工具/模型**：Codex / GPT-6
- **模块 / 分支 / PR**：docs / `docs/docs-member-e-identity` / 待建
- **任务**：将协作文档中的成员占位更新为 `huangsiting546`
- **关键提示词**：用户要求将 `member-e` 占位更新为 `huangsiting546`
- **代理做了什么**：更新 README 团队分工及个人日志链接；重命名空白日志模板并更新标题、写入者，移除已完成的重命名提示
- **决策**：按用户明确要求修改共享文档及该成员的空白模板；保留已有日志条目，上一条日志的用户名待补事项现已解决；不改变 M2 / M4 分工和接口契约
- **验证**：`git diff --check` 通过；全文检索确认当前分工表与日志模板使用新用户名，旧占位仅保留于历史记录；仓库没有 `package.json`，typecheck / lint / test 不适用
- **人工审核**：用户名由用户明确指定；改动待 PR 审核
- **遗留问题**：PR 待创建及 reviewer 审核

### LOG-mianyoubiaoqing-20261117-01

- **时间**：2026-11-17 13:45（+08:00）
- **工具/模型**：Codex / GPT-6
- **模块 / 分支 / PR**：M1 分工、infra / `codex/chore-infra-cicd` / 待建
- **任务**：同步最新主仓库，创建 M1 双人分工工单，并通过 PR 完善 CI/CD。
- **关键提示词**：用户确认按前述双人分工创建主仓库 issue，要求先同步最新提交；要求提交 CI/CD PR，并选择 main 合入后发布 Docker 镜像到 GHCR。
- **代理做了什么**：
  - fetch/rebase 到 `f22d134` 后创建功能分支；创建并指派 [#6](https://github.com/Tarnishedtaffy/2026gdufai/issues/6)（本人：识别与抽取）、[#7](https://github.com/Tarnishedtaffy/2026gdufai/issues/7)（`yukacezar569-blip`：批次与反馈追问），补充阶段验收和相互依赖。
  - 在现有 CI 上增加容器构建、启动/持久化验证、构建产物保存，以及仅主仓库 main push 可执行的 GHCR 发布。
  - 新增 Dockerfile、Compose、构建上下文排除规则、容器验证脚本；后端通过 `@fastify/static` 托管 Vue 构建与既有页面路由，补充测试；更新 README 和 `.env.example`。
- **决策**：
  - 用户已确认 M1 双人分工与 GHCR 交付目标；发布直接复用通过验证的镜像，使用 main/SHA 标签，旧提交重跑不覆盖 main 标签。
  - 按已采纳架构使用单端口、非 root 容器和 SQLite/上传命名卷；生产构建关闭前端 mock。CI 不调用真实 AI，也不使用真实业务密钥。
  - 本次共享目录及后端入口改动是用户请求 CI/CD 所需，在 PR 中单列并请 reviewer 与后端负责人审核；业务接口契约不变。
- **验证**：`pnpm install --frozen-lockfile`、`pnpm -r typecheck`、`pnpm -r lint`、`pnpm -r test`（后端 16、前端 31）、`VITE_USE_MOCK=false pnpm --filter frontend build`、生产 Node 服务 4 个页面与 API 404 检查、`docker compose config --quiet`、`node --check tools/container-smoke.mjs`、`git diff --check` 通过。当前 lint 仅后端已声明。
- **人工审核**：用户已采纳分工与交付方案；代码待 PR 审核。
- **遗留问题**：本机 Docker Desktop 引擎未就绪，容器构建与持久化检查待 GitHub runner 执行；GHCR 实际发布需合并后验证。业务路由仍在开发，容器验证不代表 M1/M2 功能验收完成。

### LOG-mianyoubiaoqing-20261117-02

- **时间**：2026-11-17 14:00（+08:00）
- **工具/模型**：Codex / GPT-6
- **模块 / 分支 / PR**：infra / `codex/chore-infra-cicd` / [#8](https://github.com/Tarnishedtaffy/2026gdufai/pull/8)
- **任务**：验证 Actions 配置，检查 PR 运行情况，记录远端执行前提。
- **关键提示词**：延续本次用户要求的 CI/CD PR 与 GHCR 交付方案。
- **代理做了什么**：推送本人 fork 的功能分支，创建主仓库 PR #8 并请求 `Tarnishedtaffy`、`ONFAIL` 审核；验证 #6/#7 的负责人；在 README 补充私有仓库 fork PR 的 Actions 设置说明。
- **决策**：主仓库当前为私有仓库，PR 未产生 Actions 检查；当前账号有 write、无 admin 权限，设置读取 API 返回 404，因此是否禁用了 fork PR 工作流需管理员确认，未将推测写成已证实根因。无需向 fork 开放 secrets 或写权限。
- **验证**：官方 actionlint v1.7.12 压缩包通过 SHA-256 校验，工作流检查通过；`gh pr view` 确认 PR 开放且可合并，reviewer 请求已送达；`gh pr checks` 返回没有检查记录。源码与生产服务验证结果见上一条。
- **人工审核**：PR 待 reviewer 审核；已向用户说明需要管理员确认的设置。
- **遗留问题**：本机 Docker 引擎仍未可用，容器构建/持久化与远端 CI 尚未验证，GHCR 实际发布待合并后验证；没有把这些检查标为通过。

### LOG-mianyoubiaoqing-20261117-03

- **时间**：2026-11-17 21:02（+08:00）
- **工具/模型**：Codex / GPT-6
- **模块 / 分支 / PR**：infra、前端托管 / `codex/chore-infra-cicd` / [#8](https://github.com/Tarnishedtaffy/2026gdufai/pull/8)
- **任务**：处理评审中的 Node 镜像固定、已有数据卷权限、静态资源缓存三项非阻塞建议。
- **关键提示词**：用户要求按代理判断处理三项建议，数据卷必须保留数据；先完成本地验证并更新 PR，远端 CI 等负责人开启后再运行。
- **代理做了什么**：
  - 同步上游后，将构建/运行镜像固定为 `node:22.23.5-bookworm-slim` 及 manifest digest；新增 `.node-version`，两个 CI job 读取同一版本。
  - 新增仅手动执行的 `repair-volume-permissions` 维护命令；README 给出停服、离线备份到宿主机、检查归档、修复现有卷、以 node 用户重启的流程，备份目录排除出 Git 和构建上下文。
  - 对 Vite hash 资源设置一年 immutable 缓存，HTML 与未版本化文件使用 no-cache；增加缓存/条件请求测试，并在容器冒烟中加入旧卷属主和权限异常的修复回归。
- **决策**：
  - 对照 Docker 官方清单及 registry manifest 核实 22.23.5 标签、digest 和 Linux amd64 平台，使用该精确补丁版本，避免宽泛主版本标签漂移。
  - 权限修复不删除卷或文件、不跟随符号链接、不开放组/其他用户权限；维护命令要求 root 且先检查两个目录，正常服务仍以 node 用户运行。真实卷未被操作。
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm -r test`（后端 18、前端 31）、`VITE_USE_MOCK=false pnpm --filter frontend build`、`docker compose config --quiet`、`node --check tools/container-smoke.mjs`、`bash -n tools/repair-volume-permissions.sh`、actionlint v1.7.12、`git diff --check` 均通过。实际 Node 服务的 5 个 HTML 路由与 2 个 Vite 构建资源缓存头通过检查；WSL Ubuntu 的临时 chroot 执行原样权限脚本，离线归档/字节不变/属主与权限修复/node 写入/符号链接保护/root 与目录检查均通过。
- **人工审核**：用户已授权处理三项建议；新增改动待 PR 复核。
- **遗留问题**：本地 Node 检查使用现有 Node 24.14.0；固定 Node 22 镜像的实际构建、容器集成及 GHCR 发布仍待验证。本机 Docker 引擎不可用；按用户要求未手动触发远端 CI。

### LOG-mianyoubiaoqing-20261117-04

- **时间**：2026-11-17 21:14（+08:00）
- **工具/模型**：Codex / GPT-6
- **模块 / 分支 / PR**：infra / `codex/chore-infra-cicd` / [#8](https://github.com/Tarnishedtaffy/2026gdufai/pull/8)
- **任务**：负责人开启 fork PR 工作流后验证 CI，重点检查容器构建与保留数据的权限修复。
- **关键提示词**：用户要求重新触发 PR #8 的 CI，发现问题就修好并推送。
- **代理做了什么**：
  - 检查时最新提交 `b4aca9f` 已触发 [CI 44089360555](https://github.com/Tarnishedtaffy/2026gdufai/actions/runs/44089360555)，跟进该运行，源码检查与 Docker build / smoke 全部通过。
  - 核对容器日志及对应脚本：固定 Node 22.23.5 镜像构建、四个页面、API 404、SQLite 迁移和类别、非 root 运行、旧卷故障后的权限修复、数据保留和上传写入均通过；重建后的容器健康，隔离测试卷正常清理。
  - 发现 Actions 的 Node 20 弃用警告；对照官方 release、commit SHA 与 action.yml，将 checkout/setup-node/pnpm/artifact/login actions 升级为原生 Node 24 版本，继续固定完整 SHA。应用 Node 版本和发布权限条件不变。
- **决策**：首轮未发现 Docker 或权限修复失败；处理实际出现的 Action 运行时弃用提示后推送复跑。PR 事件不发布 GHCR，发布 job 跳过符合设计。
- **验证**：首轮 CI 的源码检查 54 秒、Docker job 63 秒通过；日志包含 `node: v22.23.5`、重建后 `Healthy` 和 `Container smoke passed: frontend, API 404, SQLite, non-root user, repaired persistent volumes.`。Action 元数据已核对均使用 node24、现有输入仍受支持；本地 actionlint 与 diff 检查在提交前执行，升级后的远端结果将在 PR 验证区更新。
- **人工审核**：用户已授权重跑与修复；PR 仍待 reviewer 复核。
- **遗留问题**：Action 升级需新提交 CI 再验证；GHCR 的实际推送仍需合入 main 后验证。

### LOG-mianyoubiaoqing-20261119-01

- **时间**：2026-11-19 22:56（+08:00）
- **工具/模型**：Antigravity / Orchestrator
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-extraction` / 待建（关联 [#6](https://github.com/Tarnishedtaffy/2026gdufai/issues/6)、[#21](https://github.com/Tarnishedtaffy/2026gdufai/issues/21)、[#24](https://github.com/Tarnishedtaffy/2026gdufai/issues/24)、PR [#13](https://github.com/Tarnishedtaffy/2026gdufai/pull/13)）
- **任务**：同步上游最新提交，review 契约 v1.4（#21）与 PR #13 交接，并完成 M1 #6 多模态识别与字段抽取核心。
- **关键提示词**：
  - 拉取仓库远端最新提交，review #21 号 issue，再完成 M1 模块本人部分（#6）
  - 人确认：在 #21 评论确认 M1 知悉（不代勾含 M3 的复选框）、在 PR #13 评论确认交接；一次完成 #6 后端核心并另提 contract-change issue；采用 OpenAI 兼容协议统一适配；本地提交暂不推送
- **代理做了什么**：
  - 同步本地 `main` 至 `upstream/main`（`e7180fe`）并切出功能分支 `feat/m1-capture-extraction`。
  - 在 [#21](https://github.com/Tarnishedtaffy/2026gdufai/issues/21#issuecomment-7012527951) 评论确认 M1 识别端知悉契约 v1.4；在 PR [#13](https://github.com/Tarnishedtaffy/2026gdufai/pull/13#issuecomment-7012529049) 评论确认 `CaptureDraft` / `Partial<CaptureDraft>` 交接口径与文件防冲突边界；创建契约变更议题 [#24](https://github.com/Tarnishedtaffy/2026gdufai/issues/24) 提议新增 `POST /api/capture/uploads` 与 `POST /api/capture/extract` 及对应 §2.6 错误码。
  - 新增 `backend/src/config/ai.ts` 并在 `backend/src/config/index.ts`、`.env.example`、`README.md` 同步新增 AI 环境变量说明；新增 [ADR-0002](docs/decisions/ADR-0002-m1-ai-provider-adapter.md)。
  - 新增 M1 多模态识别与抽取核心：`backend/src/modules/capture/{types,normalizers,schema,storage,provider,extractor,index}.ts` 与版本化提示词 `prompts/{extract-text,extract-followup,extract-receipt}.ts`。
  - 新增 5 组 stub 单元与真实 M2 联调测试：`backend/test/capture/{text-extraction,followup-extraction,multimodal-pipeline,openai-compatible-provider,m1-m2-handoff}.test.ts`（18 例）。
- **决策**：
  - 统一采用基于 Node 22 原生 `fetch` / `FormData` / `Blob` 的 OpenAI 兼容协议适配器，支持 `OCR_*` / `ASR_*` 未配置时自动回退至 `LLM_*`，不引入厂商专有依赖，不改动 `pnpm-lock.yaml`。
  - 提示词初始版本分别为 `m1-text-v1`、`m1-followup-v1`、`m1-receipt-v1`（首次建立，无旧版本对比）；严格剥离模型夹带的身份、幂等键与 `originalTransactionId`，将 `0` 与「未知」等占位词规整为 `null`，并将日期/时间统一规范化为合法 `+08:00` 日历时间。
  - 不修改 `backend/src/modules/ledger/`、`docs/contracts/` 或 PR #13 的 `capture/README.md`；对外上传/抽取路由待 #24 经契约组与前端确认后再挂载。
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend test`（20 文件 100 项，含 M1 新增 5 文件 18 项）、`pnpm --filter frontend test`（2 文件 33 项）、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 全部通过。
- **人工审核**：方案、交付范围与 GitHub 回复策略已由人确认；本地提交待人复核后再推送与发起 PR。
- **遗留问题**：本机暂无 `.env` 与真实 AI 密钥，真实第三方模型服务的人工联调验证待配置密钥后补记；`POST /api/capture/uploads` 与 `POST /api/capture/extract` 路由挂载与前端接入待 #24 与 PR #13 推进后跟进；游戏化与异常消费审计待后续开发。

### LOG-mianyoubiaoqing-20261120-01

- **时间**：2026-11-20 13:50（+08:00）
- **工具/模型**：Antigravity / Orchestrator
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-extraction` / 待建（关联 [#6](https://github.com/Tarnishedtaffy/2026gdufai/issues/6)、[#24](https://github.com/Tarnishedtaffy/2026gdufai/issues/24)）
- **任务**：rebase 至包含 #13 与 #17 的最新主干 `9d28ec4`，对齐 `@gduf/capture-flow` 与 #24 校验约束，使用本机环境变量中的真实 `DEEPSEEK_API_KEY` 完成真实 AI + M2 联调测试并提交 PR。
- **关键提示词**：
  - 使用环境变量中的 key 进行测试，并提交 PR
- **代理做了什么**：
  - 将 `feat/m1-capture-extraction` rebase 到 `upstream/main`（`9d28ec4`），合并解决 `README.md` 与 `backend/src/modules/capture/index.ts` 冲突（保留 `@gduf/capture-flow` 导出与全部鉴权文档），执行 `pnpm install --frozen-lockfile`。
  - 统一 `backend/src/modules/capture/types.ts` 直接复用 `@gduf/capture-flow` 的 `CaptureDraft`，在 `normalizers.ts` 与 `extractor.ts` 新增 `ACTIVE_CONTRACT_FEEDBACK_CODES` 与 `validatePendingFeedbackHints`：调用 AI 前校验 `pendingFeedback`，拒绝未知或已废弃历史码并返回 `INVALID_CAPTURE_INPUT`。
  - 在 `backend/src/config/ai.ts` 增加 `DEEPSEEK_API_KEY` 可选回退（未配置 `LLM_API_KEY` 时默认回退为 `https://api.deepseek.com/v1` + `deepseek-chat`），并同步 `.env.example`、`README.md` 与 [ADR-0002](docs/decisions/ADR-0002-m1-ai-provider-adapter.md)。
  - 补充单元测试与 `@gduf/capture-flow` → `createCaptureExtractor` → 真实 M2 的闭环集成测试；在仓外临时脚本使用环境变量 `DEEPSEEK_API_KEY`（模型 `deepseek-chat`）执行 5 项真实 AI + M2 v1.4 内存 SQLite 联调。
- **决策**：
  - 本次仅提交配置、M1 抽取核心、ADR、测试与个人日志，不修改 `docs/contracts/`（待 #23 v1.5 冻结后再按 #24 推进 v1.6 契约与 HTTP 路由挂载）。
  - 真实 API 联调通过仓外临时脚本执行，仓库内 `backend/test/capture/*.test.ts` 仍保持 100% stub 与零网络依赖，确保 CI 稳定与无密钥泄漏。
- **验证**：
  - 真实 `deepseek-chat` + `@gduf/capture-flow` + 真实 M2（v1.4）联调 5 项全部通过（不记录任何密钥内容）：
    - 单笔中文口语与相对日期（1071ms）：`b_live_2` / `r_live_1` → `confirmed`（`tx_95569e57-3298-4a74-ae1a-d54a6af55dc7`，3250 分，`2026-11-19`）；
    - 单句多笔拆分（1099ms）：`b_live_5` / `r_live_3`、`r_live_4` → 2 条均 `confirmed`；
    - 缺金额/时间追问补丁（486ms + 516ms）：首轮 `b_live_7` / `r_live_6` `pending_followup`（`MISSING_AMOUNT`）→ 追问补丁 `{ amount: 18.5, occurredAt: "2026-11-20T12:30:00+08:00" }` 保留商户「学校食堂」→ `b_live_8` `confirmed`（1850 分）；
    - v1.4 退款表述（845ms）：抽取正数 45 元并保留「退款」原文 → 首轮 `b_live_10` `MISSING_ORIGINAL_TRANSACTION` → 次轮 `b_live_11` `confirmed` 中性记录（`ORIGINAL_NOT_FOUND_RECORDED`）；
    - 文本端点调用图像 Vision 边界（89ms）：显式返回 `AI_UPSTREAM_ERROR`（HTTP 400），不抛未捕获异常、不伪造草稿。
  - 全仓静态与单测：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend test`（27 文件 205 项，含 M1 5 文件 20 项）、`pnpm --filter frontend test`（12 文件 73 项）、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 全部通过。
- **人工审核**：待团队 reviewer 审核本 PR；#24 契约增补待 v1.5 冻结后跟进。
- **遗留问题**：本机当前仅配置了文本模型密钥 `DEEPSEEK_API_KEY`，多模态 Vision OCR 与 ASR 语音转写端点的真实服务验证待配置支持图像/音频的模型密钥后补记；`POST /api/capture/uploads` 与 `POST /api/capture/extract` 路由挂载与前端附件闭环待 #23/#24 冻结后推进。

### LOG-mianyoubiaoqing-20261120-02

- **时间**：2026-11-20 14:04（+08:00）
- **工具/模型**：Antigravity / Orchestrator
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-extraction` / [#30](https://github.com/Tarnishedtaffy/2026gdufai/pull/30)
- **任务**：依据 DeepSeek 官方 API 文档与实时模型列表接入 `deepseek-flash`、`/v1/tools/ocr` 与 `/v1/tools/asr`，完成文字、小票图片 OCR 与语音 ASR 三模态真实联调并更新 PR #30。
- **关键提示词**：
  - deepseek 的 api 有提供 ocr、asr 等服务，查阅相关文档，应该也可以使用
- **代理做了什么**：
  - 核对 DeepSeek 官方文档与 `GET /v1/models` 实时响应：确认当前多模态主模型 ID 为 `deepseek-flash`，并分别提供独立文档/图片 OCR 端点 `POST /v1/tools/ocr`（`purpose="text_recognition"` + `file` → `pages[].text`）与语音转写端点 `POST /v1/tools/asr`（`file`，支持 16-bit PCM WAV / Ogg Opus，≤ 8 MiB / 120s → `{ request_id, text, duration_ms }`）。
  - 更新 `backend/src/config/ai.ts` 与 `backend/src/config/index.ts`：DeepSeek 默认模型调整为 `deepseek-flash`，新增 `OcrProtocol`（`openai-vision` / `deepseek-ocr`）与 `AsrProtocol`（`openai-asr` / `deepseek-asr`），按服务商域名自动判别并支持 `OCR_PROTOCOL` / `ASR_PROTOCOL` 显式覆盖；同步更新 `.env.example`、`README.md` 与 [ADR-0002](docs/decisions/ADR-0002-m1-ai-provider-adapter.md)。
  - 新增 `backend/src/modules/capture/deepseek-tools.ts` 并在 `provider.ts` 接入双协议分派：`deepseek-ocr` 先识别票面文字（空白则直接判不可读，不再调用 LLM）再由 `deepseek-flash` 结构化为 `CaptureDraft`；`deepseek-asr` 直接调用 `/v1/tools/asr` 转写语音后进入统一文字抽取链。
  - 在 `backend/test/capture/openai-compatible-provider.test.ts` 新增 `deepseek-ocr` / `deepseek-asr` 配置与 stub `fetch` 测试；在仓外临时脚本使用 `DEEPSEEK_API_KEY` 完成全 3 模态 8 项真实联调。
- **决策**：
  - 保留 `openai-vision` 与 `openai-asr` 兼容分支，仅在 DeepSeek 域名下默认切换至 `/v1/tools/ocr` 与 `/v1/tools/asr`，确保阿里百炼、硅基流动、OpenAI 等服务商仍可直接沿用既有配置。
  - 空白小票 OCR 结果或 `deepseek-flash` 判定的无关字符噪点均通过 `UNREADABLE_RECEIPT` 结构化失败返回，不伪造草稿。
- **验证**：
  - 真实 `DEEPSEEK_API_KEY` 全模态端到端联调 8 项全部通过（含 `@gduf/capture-flow` 与真实 M2 v1.4 SQLite 落库）：
    - 文字 4 项（`deepseek-flash`）：单笔中文口语（1257ms → `confirmed`）、单句多笔拆分（2054ms → 2 条 `confirmed`）、缺金额追问补丁（1823ms + 1051ms → `confirmed` 保留商户）、v1.4 退款文本（1330ms → `MISSING_ORIGINAL_TRANSACTION` → `ORIGINAL_NOT_FOUND_RECORDED`）；
    - 小票图片 OCR 2 项（`/v1/tools/ocr` + `deepseek-flash`）：多金额 PNG 小票（`SUBTOTAL 58.00 / DISCOUNT -8.00 / PAID 50.00 RMB`，3799ms）准确抽取实付 `50` 元与受控 `sourceRef`，写入 SQLite `amount_cents=5000, source_modality='image'`；纯白空白 PNG（9077ms）判定 `UNREADABLE_RECEIPT` 不伪造草稿；
    - 语音 ASR 2 项（`/v1/tools/asr` + `deepseek-flash`）：合成中文语音 WAV（`昨天下午打车去高铁站花了三十八块五`，2271ms）准确转写并抽取 `38.5` 元与受控 `sourceRef`，写入 SQLite `amount_cents=3850, source_modality='voice'`；1 秒静音 PCM WAV（171ms）返回 `EMPTY_TRANSCRIPT`。
  - 全仓静态与单测：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend test`（27 文件 206 项）、`pnpm --filter frontend test`（12 文件 73 项）、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 全部通过。
- **人工审核**：PR [#30](https://github.com/Tarnishedtaffy/2026gdufai/pull/30) 已更新并提交，待 reviewer 审核。
- **遗留问题**：`POST /api/capture/uploads` 与 `POST /api/capture/extract` 路由挂载及前端附件闭环待 #23（v1.5）冻结后按 #24 写入 v1.6 契约推进。

### LOG-mianyoubiaoqing-20261120-03

- **时间**：2026-11-20 15:17（+08:00）
- **工具/模型**：Antigravity / Orchestrator
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-extraction` / [#30](https://github.com/Tarnishedtaffy/2026gdufai/pull/30)
- **任务**：全面修复 PR #30 复审指出的 1 项 P1、2 项 P2 与 6 项 P3 问题，补齐回归测试并更新 PR 回复。
- **关键提示词**：
  - 读一下 PR 的 comment
  - 开始吧（用户确认修复 PR #30 复审提出的 P1 + P2 + 全部 P3 问题）
- **代理做了什么**：
  - **P1 凭据防错发**：清空 `.env.example` 中的 `LLM_API_BASE_URL`、`LLM_MODEL`、`ASR_MODEL` 默认值（保留注释说明），并在 `backend/src/config/ai.ts` 为 `DEEPSEEK_API_KEY` 回退增加跨厂商拦截（回退密钥流向非 DeepSeek 地址时直接抛出配置错误）；补充基于真实 `.env.example` 解析的回归测试。
  - **P2 反馈码与超时保护**：在 `normalizers.ts` 的 `ACTIVE_CONTRACT_FEEDBACK_CODES` 补全 `#23`（v1.5 §6）已冻结的 4 个反馈码（`ORIGINAL_TRANSACTION_AGED`、`PARTIAL_REPAYMENT_RECORDED`、`AMBIGUOUS_LOAN_PAYMENT`、`ORIGINAL_ALREADY_SETTLED`）；重写 `provider.ts` 为 `runRequestWithTimeout`，用统一 `AbortController` + `Promise.race` 覆盖响应头等待及 `response.json()`/`text()` 读取全生命周期，并补充响应体卡住回归测试。
  - **全部 P3 收口**：`deepseek-tools.ts` 增加 WAV/Ogg Opus 与 ≤8 MiB 预检；`normalizers.ts` `normalizeOccurredAt` 保留输入毫秒精度；`ai.ts` 增加 `AI_TIMEOUT_MS <= 2_147_483_647` 上限；`extractor.ts` 语音路径在调用付费 ASR 前先校验 `referenceTime`；`schema.ts` 移除模型 `patch.rawText` 覆写分支、仅保留 `appendRawText` 追加；同步更新 PR #30 正文明确 `#24` 待冻结状态及内部失败码与 HTTP 错误码映射关系。
- **决策**：
  - 同时采用「模板留空 + 运行时跨厂商校验」双重防线，既满足复制 `.env.example` 后仅填 `DEEPSEEK_API_KEY` 的快捷体验，也杜绝显式改坏 URL 时把 DeepSeek Key 发往第三方。
  - `ACTIVE_CONTRACT_FEEDBACK_CODES` 在本 PR 内直接补全 22 个现行码（v1.4 18 码 + `#23` v1.5 4 码），待 `@gduf/capture-flow` 后续统一注册表后再复用，确保 v1.5 合入后不阻断追问。
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend exec vitest run`（27 文件 210 项，含 M1 #6 5 文件 25 项）、`pnpm --filter frontend exec vitest run`（12 文件 73 项）、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 与 LF/EOF 检查全部通过。
- **人工审核**：PR #30 修复已推送并回复复审人 `@Tarnishedtaffy`，待复审通过。
- **遗留问题**：`#24` 仍处于「有条件确认 / 待正文冻结」阶段，待 `#23`（v1.5）合并且 `#24` 补齐 §2.10/§2.6 确认后再挂载 `/api/capture/*` 路由并执行内部失败码到契约 HTTP 错误码的映射。

### LOG-mianyoubiaoqing-20261120-04

- **时间**：2026-11-20 16:02（+08:00）
- **工具/模型**：Antigravity / Orchestrator
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-extraction` / [#30](https://github.com/Tarnishedtaffy/2026gdufai/pull/30)
- **任务**：修复 PR #30 二轮复审及追加 P3（`@Tarnishedtaffy`、`@yukacezar569-blip`）指出的上传存储安全边界（P1/P2/P3）、DeepSeek ASR 时长预检与跨服务源密钥守卫。
- **关键提示词**：
  - 读一下 PR 的新 comment
  - 读一下新 comment，然后一起修了吧
- **代理做了什么**：
  - **P1/P3 受控存储安全边界（`backend/src/modules/capture/storage.ts`）**：读写路径均先校验 `uploadDir` 与各层子目录 `YYYY`/`MM` 非符号链接且 `realpath` 严格位于 `realpath(uploadDir)` 内；`saveCaptureUpload` 取消跟随符号链接的 `mkdir(..., { recursive: true })`，改为逐级 `mkdir` + `lstat` + `realpath` 并以 `O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW` 独占创建常规文件（Windows `O_NOFOLLOW` 为 `undefined` 时安全回退为 `0` 且保留逐级 `lstat` + `realpath` 校验）；`readCaptureUpload` 改为先逐级 `lstat`/`realpath`，再以 `O_RDONLY | O_NOFOLLOW` 打开句柄，交叉校验 `handle.stat()` 与 `realpath` 的 `dev`/`ino`、拒绝 `nlink > 1` 多硬链接，并在读取前按图片 ≤ 10 MiB / 语音 ≤ 15 MiB 校验 `size`（防 TOCTOU 与大文件读入内存）。
  - **P2 原型链继承键防护**：将 `storage.ts` 的 `MIME_SPECS`、`EXT_TO_MEDIA` 及 `deepseek-tools.ts` 的 `MIME_TO_IMAGE_EXT` 全部重构为 `Map`，彻底拒绝 `constructor`、`__proto__`、`toString` 等继承属性。
  - **P3 ASR WAV 120s 预检与跨源密钥守卫**：在 `deepseek-tools.ts` 增加 RIFF/WAVE 头解析 `estimateWavDurationSeconds`，对超 120 秒 WAV 本地拦截并返回 `UPLOAD_TOO_LARGE`（Ogg Opus 时长约束同步记入 README/ADR-0002）；将 `backend/src/config/ai.ts` 的跨主机拦截推广到全部配置——`OCR_API_BASE_URL` / `ASR_API_BASE_URL` 与 `LLM_API_BASE_URL` 不同源（origin）且未独立配置密钥时直接抛错，防止非 DeepSeek 场景跨主机透传 `LLM_API_KEY`。
  - **回归测试**：在 `backend/test/capture/multimodal-pipeline.test.ts` 与 `openai-compatible-provider.test.ts` 新增原型链 MIME 键拒绝、年/月两级父目录 symlink（Windows junction / POSIX dir）读写拒绝、多硬链接拒绝、读取超大文件拒绝、WAV > 120s 预检与非 DeepSeek 跨源 Key 拦截至 28 项 M1 #6 单元测试全部覆盖。
- **决策**：
  - `readCaptureUpload` 与 `saveCaptureUpload` 同时采用逐级 `lstat`/`realpath` 与 `fd.stat()` 节点比对，既消除 POSIX TOCTOU / hardlink / O_NOFOLLOW 风险，也保证跨平台（Windows + Linux 容器）一致生效。
  - 仅在相同 `origin`（scheme + host + port）时允许 OCR/ASR 回退复用 `LLM_API_KEY`，协议降级或不同域名一律要求显式配置独立密钥。
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend exec vitest run`、`pnpm --filter frontend exec vitest run`、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 与 LF/EOF 检查全部通过。
- **人工审核**：PR #30 修复已推送并回复 `@Tarnishedtaffy` 与 `@yukacezar569-blip`，待复审通过。
- **遗留问题**：`#24` 对外路由与完整上传识别闭环、Ogg Opus 路由层时长校验以及 `CaptureResult` 新增字段待 `#23`（v1.5）合并与后续 PR 推进。

### LOG-mianyoubiaoqing-20261121-01

- **时间**：2026-11-21 12:38（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-routes` / 本地暂存待发（关联 [#6](https://github.com/Tarnishedtaffy/2026gdufai/issues/6)、[#23](https://github.com/Tarnishedtaffy/2026gdufai/issues/23)、[#24](https://github.com/Tarnishedtaffy/2026gdufai/issues/24)）
- **任务**：对齐契约 #23（v1.5）与 #24（v1.6）讨论口径，在 PR #30 合入后的 `upstream/main` 上预备实现 M1 `/api/capture/uploads` 与 `/api/capture/extract` 路由、`storage.ts` 有界分块读与过程问题文档更新。
- **关键提示词**：
  - 还有我们的工作吗？ / 一起做了吧 / pr30 已合并，继续吧（用户选择：拉取 `upstream/main` 切新分支提前写好 `/api/capture/*` 路由、测试与 `PROBLEMS_AND_GAPS.md`，本地验证后暂留待 `#24` 勾选冻结再提正式 PR）
- **代理做了什么**：
  - **GitHub 契约协作推进**：按 `@ONFAIL` 与 `@yukacezar569-blip` 达成的约束更新 [Issue #24](https://github.com/Tarnishedtaffy/2026gdufai/issues/24) 正文与标题为 **v1.6**（写入 §2.10 `mode`/`modality` 独立、`pendingFeedback` 调用前 `422 INVALID_CAPTURE_INPUT` 整次拒绝、`sourceRef` 双校验与不写库边界、§2.6 4 个最终错误码及 `#23` 版本依赖），@ 三位负责人复核勾选；并在 [Issue #23](https://github.com/Tarnishedtaffy/2026gdufai/issues/23) 补充 M1 识别端最终知悉确认。
  - **受控上传存储再加固（`backend/src/modules/capture/storage.ts`）**：抽出共享句柄打开校验 `openVerifiedUpload` 与有界分块读 `readHandleBounded`（以 64 KiB 分块读取并在超限时立即中止，消除读取瞬间文件追加导致的瞬时超限内存分配）；新增并导出 `verifyCaptureUploadRef` 供 `followup` 抽取校验 `sourceRef` 存在且与模态一致而不读文件内容进内存。在 `normalizers.ts` 补充 `pendingFeedback[i].field` 字符串校验。
  - **M1 对外 HTTP 路由实现（零新增 npm 依赖）**：在 `backend/src/shared/errors.ts` 新增 4 个契约错误码；新增 `backend/src/modules/capture/routes.ts` 注册 `POST /api/capture/uploads`（作用域流式受限 `multipart/form-data` 解析器，上限 15 MiB + 128 KiB 封装头，转调 `saveCaptureUpload` 返回 `201`，严格区分 `400/413/415 INVALID_UPLOAD`）与 `POST /api/capture/extract`（区分 `mode` 与 `modality`，`followup` 禁止改写原有 `modality`，验证 `sourceRef` 并严禁写库，精确映射 `CaptureFailureCode` 到 `400/413/415/422/502/503`）；在 `backend/src/app.ts` 接入 `AppDeps.captureExtractor`（缺省时安全回退为 `loadAiConfig({})` + `createOpenAiCompatibleProvider`）并注册 `registerCaptureRoutes`。
  - **文档与测试**：新增 `backend/test/capture/routes.test.ts`（覆盖 401 鉴权、>1 MiB 合法语音上传、大小/魔数/缺字段错误映射、`mode`/`modality` 冲突、`pendingFeedback` 422 且 0 AI 调用、空识别 422、AI 未配置 503 与上游 502、DeepSeek ASR 超 120s 413、HTTP 上传→抽取→`capture-flow` 确认→M2 落库完整闭环）并在 `multimodal-pipeline.test.ts` 补充多分块读取与 `verifyCaptureUploadRef` 测试；在 `docs/PROBLEMS_AND_GAPS.md` 追加 `P-003`–`P-006` 与未完成项；在 `README.md` 补充 `UPLOAD_DIR` 真实目录与 Linux/Windows 符号链接防护差异说明。
- **决策**：
  - `POST /api/capture/uploads` 在不新增 `@fastify/multipart` 依赖的前提下，通过路由作用域 `addContentTypeParser('multipart/form-data', { bodyLimit })` 流式累加字节并在超限时立刻终止，再由 Node 22 原生 `Response.formData()` 解析校验单文件，保持 `backend/package.json` 与 Docker 镜像依赖面不变。
  - 遵照 `AGENTS.md` §2 与用户选择，本次仅提交在本地 `feat/m1-capture-routes` 分支，等待 `#24` 获契约维护方与前端负责人勾选冻结（并视情况同步 `docs/contracts/module2-interface-v1.md` v1.6 正文）后再发起正式 PR。
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend exec vitest run`、`pnpm --filter frontend exec vitest run`、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 与 LF/EOF 检查全部通过。
- **人工审核**：代码与测试已在本地分支完成自验，待用户确认是否先行推 Draft PR 或等 `#24` 冻结后推正式 PR。
- **遗留问题**：`docs/contracts/module2-interface-v1.md` v1.6 正文待 `#24`（并顺接 `#23` v1.5）正式冻结后由契约组或在对应 PR 中落盘；前端 `CaptureAttachmentEntry.vue` 对 `/api/capture/*` 的接入与浏览器端到端验收待后端路由与前端联调推进。

### LOG-mianyoubiaoqing-20261121-02

- **时间**：2026-11-21 16:22（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-routes` / [#35](https://github.com/Tarnishedtaffy/2026gdufai/pull/35)（Draft）
- **任务**：回应 `#24` `@yukacezar569-blip` 正文补充意见并推送 Draft PR #35；随后按 `@Tarnishedtaffy` 在 PR #35 初审的 P1 与 P3 意见完成修改、补测并回复。
- **关键提示词**：
  - 2 吧（推送并创建 Draft PR #35）
  - 方案 B 吧（P1 选择先把反馈码白名单回退对齐当前 `main` 的 v1.4 18 码，并同步完成初审全部 P3）
- **代理做了什么**：
  - **同步 `#24` 与发起 Draft PR #35**：在 `#24` 正文 §2.10.2 与 §2.6 补充明确「`draft` 校验顶层 `modality`、`followup` 校验 `currentDraft.modality` 且不要求顶层 `modality`」，回复 `@yukacezar569-blip`；推送 `feat/m1-capture-routes` 至 fork 并发起 Draft PR #35。
  - **P1（方案 B）**：按 `#24` §2.10.2 回退兜底原则与用户确认的方案 B，从 `backend/src/modules/capture/normalizers.ts` `ACTIVE_CONTRACT_FEEDBACK_CODES` 暂时移除尚未并入 `main` 的 `#23` v1.5 四个反馈码（严格对齐当前 `main` §1.5 的 18 个现行码），并将 `followup-extraction.test.ts` 与 `routes.test.ts` 改为断言这 4 个未合并码在当前 `main` 基线下被 422 拒绝、同时放行现行 v1.4 码。
  - **P3 全部收口**：在 `backend/src/modules/capture/routes.ts` 的 `multipart/form-data` 解析器补充有界缓冲（≈3 倍峰值 ≈45 MB/并发）设计注释；在 `mode: "draft"` 分支对 `pendingFeedback`、`followupText`、`currentDraft` 三个仅属 `followup` 阶段的字段严格返回 `422 INVALID_CAPTURE_INPUT`；在 `routes.test.ts` 补齐 `currentDraft.modality === 'text'` 携带非 null `sourceRef`（422）、`pendingFeedback[0].field` 非字符串（422）及 `draft` 模式拒绝追问字段的回归用例。
- **决策**：
  - P1 采用方案 B（对齐当前 `main` 18 码），使 PR #35 与 `#23`/`#32` 合入顺序解耦——一旦 `#24` 完成冻结确认即可独立合入，待 `#23`（v1.5）落地 `main` 后再单独补回 4 个新码。
  - 确认 `buildApp` 缺省 `captureExtractor` 且未配 `config.ai` 时回退 `loadAiConfig({})` 返回 `503 AI_UPSTREAM_ERROR` 属于预期隔离设计。
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend exec vitest run`、`pnpm --filter frontend exec vitest run`、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 与 LF/EOF 检查全部通过。
- **人工审核**：Draft PR #35 已更新并回复 `@Tarnishedtaffy`；等待 `#24` 全部确认框勾选冻结后转为 Ready for Review。
- **遗留问题**：`#23`（v1.5）合并至 `main` 后需在 M1 `ACTIVE_CONTRACT_FEEDBACK_CODES` 补回其 4 个贷款反馈码；`docs/contracts/module2-interface-v1.md` v1.6 与前端附件闭环待 `#24` 冻结后按计划推进。

### LOG-mianyoubiaoqing-20261123-01

- **时间**：2026-11-23 21:26（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：M1 / `feat/m1-capture-routes` / [#35](https://github.com/Tarnishedtaffy/2026gdufai/pull/35)（Draft，关联 [#40](https://github.com/Tarnishedtaffy/2026gdufai/issues/40)、[#41](https://github.com/Tarnishedtaffy/2026gdufai/issues/41)）
- **任务**：同步远端最新进展，快进合入维护者对齐 v1.5 白名单提交 `7fabf96`（#41），修复 PR #35 P1 音频魔数校验（#40）与全部 3 项 P3，并完成 `#24` 流程端勾选、PR `#53` 共享文件复核与各议题回应。
- **关键提示词**：
  - 读一下远端最新变动，并把需要我们复核或回应的项都做一下
- **代理做了什么**：
  - **快进同步 `7fabf96`**：从 fork 拉取并快进合入 `@Tarnishedtaffy` 提交的 `7fabf96`（`ACTIVE_CONTRACT_FEEDBACK_CODES` 对齐已合并的 v1.5 22 码，保留 `REPAYMENT_EXCESS_AS_EXPENSE` 历史兼容，关闭 #41）。
  - **P1 音频魔数双校验（`backend/src/modules/capture/storage.ts`，#40）**：新增 `hasValidAudioSignature`，对 `audio/webm`（`1A 45 DF A3`）、`audio/wav`（`RIFF....WAVE`）、`audio/mpeg`（`ID3` 或合法 MPEG 帧头 `FF E0` 掩码且排除保留版本/层 `00`）、`audio/mp4`/`m4a`（偏移 4 为 `ftyp`）、`audio/ogg`（`OggS`）执行魔数校验；不匹配统一返回 `UPLOAD_UNSUPPORTED_TYPE`（路由映射 `415 INVALID_UPLOAD`）。
  - **全部 P3 收口**：
    - `normalizers.ts` 将 `CONTROLLED_SOURCE_REF_PATTERN` 收紧为小写 UUID 文件名；
    - 导出 `MAX_CAPTURE_TEXT_LENGTH = 4000`，并在 `extractor.ts` 与 `routes.ts` 的 `rawText` / `followupText` 调用 AI 前强制拦截超长文本，返回 `422 INVALID_CAPTURE_INPUT`；
    - 更新 `followup-extraction.test.ts` 与 `multimodal-pipeline.test.ts` 夹具为合法 UUID 以确保符号链接/硬链接/大小边界用例直达存储层，并在 `multimodal-pipeline.test.ts`、`routes.test.ts` 补齐 5 种音频正/反魔数校验、非 UUID / 跨目录穿越 `sourceRef` 422、以及 4001 字符超限 422 测试。
  - **GitHub 复核与回应**：依 `@yukacezar569-blip` 在 `#24` 的确认留言勾选「M1 流程端负责人已确认最终正文」，并在 `#24` §2.10.2 补记 4000 字符上限，@ `@Tarnishedtaffy` 完成前端知悉确认；复核并确认 PR `#53` 对 `packages/capture-flow/src/feedback.ts` 与契约说明的修改与 M1 识别端兼容；更新 PR `#35` 说明关联 `Closes #40`、`Closes #41` 并回复评审人。
- **决策**：
  - 继续保留 `docs/contracts/module2-interface-v1.md` 不在本 PR 修改，待 `#24` 前端确认框勾选冻结后由契约维护方或按约定同步写入 §2.10 与 4 个错误码，再将 PR #35 转为 Ready。
  - MPEG 帧同步校验在 `0xFF + (b1 & 0xE0) === 0xE0` 基础上同时排除无效 MPEG 版本（`0x08`）与保留层（`0x00`），避免随机噪声 `FF FF` 被误判为 MP3。
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm --filter @gduf/backend exec vitest run`、`pnpm --filter frontend exec vitest run`、`VITE_USE_MOCK=false pnpm --filter frontend build`、`git diff --check` 与 LF/EOF 检查全部通过。
- **人工审核**：PR #35 修复已推送并回复 `@Tarnishedtaffy` 与 `@ONFAIL`；PR #53 已复核确认；等待 `@Tarnishedtaffy` 在 `#24` 勾选前端确认及契约正文落地后转 Ready。
- **遗留问题**：契约文档 §2.10 与 §2.6 4 个错误码待 `#24` 冻结后写入 `docs/contracts/module2-interface-v1.md`；`#6` 前端附件联调与端到端验收待后端路由合入后继续推进。

### LOG-mianyoubiaoqing-20261203-01

- **时间**：2026-12-03 21:24（+08:00）
- **工具/模型**：Antigravity / Gemini 4 Neon
- **模块 / 分支 / PR**：M2 / M3 / 前端 / 契约 / `feat/m2-transactions-keyword` / 待建（关联 `#96`、`#79`、`#97`、`#100`）
- **任务**：按 `#96`（`v1.10`）三方冻结口径（M2 `@ONFAIL`、M3 `@yukacezar569-blip`、前端/reviewer `@Tarnishedtaffy`）基于最新 `upstream/main`（`70770a2`）完成 `GET /api/transactions` `keyword` 筛选、`items[].rawText` / `rawTextTruncated` 回显及 M3 双轨查账闭环实现。
- **关键提示词**：
  - 确认，立刻实现96号pr
- **代理做了什么**：
  - **契约与术语**：更新 `docs/contracts/module2-interface-v1.md`（仅改头部至 `v1.10`、§2.3 与 §5，保持 §2.6 不变）与 `docs/GLOSSARY.md`（`rawText` 补充持久化列 `transactions.note` 与入库快照语义）。
  - **M2 后端（`backend/src/modules/ledger/transactions.ts`、`routes.ts`）**：新增可选 `keyword` 参数（先 `trim`、空归一 `null`、50 code point 上限报 `422 INVALID_QUERY_PARAM` `field: 'keyword'`、重复/非字符串走 `firstValue`）、按先 `\` 再 `%`/`_` 转义的参数化 `(t.merchant LIKE ? ESCAPE '\' OR t.note LIKE ? ESCAPE '\')` 匹配完整 `transactions.note`、`items[].rawText` 先 `trim` 再按 200 code point 截断及 `rawTextTruncated` 回显，并在 `backend/test/m2/transactions-keyword.test.ts` 补齐 8 组覆盖全部验收用例的测试。
  - **前端与 M3（`types/contract.ts`、`api/index.ts`、`mock/db.ts`、`mock/data.ts`、`mock/import.ts`、`mock/refund.ts`、`query.ts`、`utils/query-time.ts`、`utils/query-answer.ts`、`QueryPanel.vue`、`useAssistantChat.ts`）**：补齐 `filter.keyword` 与 `rawText`/`rawTextTruncated` 类型、序列化与 mock；在 `query.ts` 移除 `#94` 遗留的全部 11 个商品/商户过渡别名，新增 `planLedgerQuery` / `answerKeywordQuery`（商品词走 `keyword` + `entryType=all`、仅明确方向传 `direction`、零命中不回退类别、仅中性命中答「有相关记录，但不计入收支」、截断标注前 200 字提示），并拆出 `query-time.ts` / `query-answer.ts` 满足单文件 `<= 200` 行静态扫描，同步更新 `app-query.test.ts`、`app-assistant.test.ts`、`bugtest.test.ts`。
- **决策**：
  - 将 `query.ts` 的时间解析与回答组装分别拆入 `frontend/src/utils/query-time.ts` 与 `frontend/src/utils/query-answer.ts`，使每个前端源文件严格满足 `bugtest.test.ts` `<= 200` 行硬约束。
  - 因提交时 PR `#100` 尚未合并，基于当前 `upstream/main` 一并移除全部 11 个过渡商品/商户别名，避免同一问句双口径冲突。
- **验证**：`pnpm -r typecheck`（`capture-flow` / `backend` / `frontend`）、`pnpm -r lint`、`pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`（38 文件 385 项全过；注：Windows 下默认并发 `pnpm -r test` 曾因磁盘 IO 争抢触发未改动的 `multimodal-pipeline.test.ts` 10MB 用例 5000ms 超时，降并发 `--maxWorkers=2` 后全绿）、`pnpm --filter frontend test`（28 文件 153 项全过）、`VITE_USE_MOCK=false pnpm --filter frontend build`（151 modules）与 `git diff --check` 全部通过。
- **人工审核**：待提交 PR 后请 `@ONFAIL`、`@Z_Wen`、`@yukacezar569-blip` 与 `@Tarnishedtaffy` 复核。
- **遗留问题**：合入前确认与 PR `#100` 的合并顺序（如 `#100` 先合入可简单 rebase `query.ts`）。

### LOG-mianyoubiaoqing-20261203-02

- **时间**：2026-12-03 22:15（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：M3 & 前端 / `fix/m3-assistant-responses-agent` / [#103](https://github.com/Tarnishedtaffy/2026gdufai/pull/103)（关联 [#102](https://github.com/Tarnishedtaffy/2026gdufai/issues/102)）
- **任务**：汇报并修复「问问其喵」AI 对话仅支持前端固定正则匹配的问题，基于 OpenAI / DeepSeek Responses 协议（`POST /v1/responses`，不使用 `/chat/completions`）实现服务端多轮 Tool-Calling Agent 并接入前端。
- **关键提示词**：
  - 汇报该缺陷并提 PR 修复，协议使用 Responses API，不用 Chat Completions。
- **代理做了什么**：
  - 提交缺陷 Issue [#102](https://github.com/Tarnishedtaffy/2026gdufai/issues/102) 记录现状与复现步骤。
  - 新增后端模块 `backend/src/modules/assistant/`（`types.ts`、`responses-client.ts`、`prompts/system-prompt.ts`、`tools.ts`、`service.ts`、`routes.ts`、`index.ts`），并在 `backend/src/app.ts` 注册 `POST /api/assistant/chat` 与可选测试注入 `assistantClient`。
  - 新增前端接口封装 `frontend/src/api/assistant.ts`（`sendAssistantChat`），修改 `useAssistantChat.ts`、`AssistantView.vue`、`AssistantFloatWindow.vue`：真实模式（`VITE_USE_MOCK=false`）下默认发送多轮对话历史到 `/api/assistant/chat` 并支持返回待核对草稿卡片；离线演示模式（`isMock`）保留本地 `query.ts` 规则查账兜底。
  - 新增 `backend/test/assistant/assistant-chat.test.ts`（9 项用例），并在 `frontend/app-assistant.test.ts` 补充真实模式多轮对话、草稿卡片及 401 鉴权用例。
- **决策**：
  - 严格采用无状态 `POST {baseUrl}/responses` 协议实现工具调用闭环：服务端按轮次透传上游返回的 `reasoning` 与 `function_call` 条目，并回传 `function_call_output`；响应文本优先拼接 `output[type=message].content[type=output_text].text` 以兼容 DeepSeek `/v1/responses` 实际返回格式。
  - 将 M2 统计（`query_stats`）、账单明细（`list_transactions`）、类别字典（`get_categories`）、记账成长进度（`get_recording_progress`）、M4 预算（`get_budgets`）与 M1 草稿抽取（`create_capture_draft`）封装为 6 个受控工具，确保金额/统计以 M2 为唯一事实来源且不直接写库。
  - 保留离线演示模式继续使用前端 `query.ts`，确保现有演示与单测不受影响。
- **验证**：
  - `pnpm -r typecheck`（`capture-flow` / `backend` / `frontend`）通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：38 个文件 386 项测试全部通过；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：28 个文件 151 项测试全部通过；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：150 modules 构建通过；
  - 真实 DeepSeek `/v1/responses` 端到端冒烟（`app.inject` + `:memory:` SQLite）：自由提问触发 `query_stats`/`get_budgets`/`list_transactions` 返回 200，对话记账触发 `create_capture_draft` 返回 200 及待核对草稿。
- **人工审核**：PR #103 已按 `@Tarnishedtaffy` 与 `@ONFAIL` 复核意见进入修复流程（详见下一条日志）。
- **遗留问题**：见下一条日志 `LOG-mianyoubiaoqing-20261203-03`。

### LOG-mianyoubiaoqing-20261203-03

- **时间**：2026-12-03 22:34（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：M3 / 前端 / 契约 / `fix/m3-assistant-responses-agent` / [#103](https://github.com/Tarnishedtaffy/2026gdufai/pull/103)（关联 [#102](https://github.com/Tarnishedtaffy/2026gdufai/issues/102)、[#104](https://github.com/Tarnishedtaffy/2026gdufai/issues/104)）
- **任务**：落实 PR `#103` 中 `@Tarnishedtaffy`（REQUEST_CHANGES）与 `@ONFAIL` 的全部阻塞项与非阻塞建议。
- **关键提示词**：
  - 读reply并修复
- **代理做了什么**：
  - **补齐契约变更流程（#104，v1.11）**：开具 `contract-change` Issue [#104](https://github.com/Tarnishedtaffy/2026gdufai/issues/104)，更新 `docs/contracts/module2-interface-v1.md`（头部升级至 `v1.11`、§2.6 新增 `INVALID_ASSISTANT_INPUT`、新增 §2.13 `POST /api/assistant/chat` 与数据外发边界说明、§5.1 补记 `v1.11`），并在 `backend/src/shared/errors.ts`、`frontend/src/types/contract.ts`、`routes.ts` 接入 `INVALID_ASSISTANT_INPUT`（含非法 JSON/MediaType 错误映射）。
  - **Rebase 与 `keyword` 工具闭环**：将分支 rebase 至最新 `upstream/main`（`71ec58b`，已合入 `#101`）；保留离线模式 `planLedgerQuery` + `answerKeywordQuery` 兜底；在 `backend/src/modules/assistant/tools.ts` 为 `list_transactions` 补齐 `keyword` 入参及 `filter`、`rawText` / `rawTextTruncated` 回显；在 `prompts/system-prompt.ts` 区分统计 `meta.isEmpty=true`（「还没有记录」）、`keyword` 零命中（「未找到与该关键词相关的账单」）与中性命中，并引导特定商品/商户问句优先使用 `keyword` + `entryType="all"`。
  - **隐私与文档加固**：在 `responses-client.ts` 请求体显式传 `store: false`（已在 DeepSeek `/v1/responses` 实测返回 `store: false`）；502 客户端仅返回通用脱敏文案，上游片段通过 `app.log.warn` 留存服务端日志；同步更新 `docs/ARCHITECTURE.md` 与 `README.md`。
  - **测试扩充**：在 `backend/test/assistant/assistant-chat.test.ts` 新增 `store: false`、502 脱敏与服务端 warn 日志、HTTP 200 空 `output` 拦截、80ms 稳定超时、`INVALID_ASSISTANT_INPUT`（含坏 JSON）、`list_transactions` `keyword` 汇总及多用户 `u_other` 隔离测试（共 10 项）。
- **决策**：
  - 新增专用错误码 `INVALID_ASSISTANT_INPUT`（422）替代原复用的 `INVALID_QUERY_PARAM`，避免把 POST JSON 请求体校验语义混同于 URL 查询参数。
  - 在 `responses-client.ts` 显式写入 `store: false` 并通过可选 logger 接收 Fastify `app.log`，既阻止支持该字段的上游留存对话，又杜绝上游报错片段泄漏到浏览器。
- **验证**：
  - `pnpm -r typecheck`（`capture-flow` / `backend` / `frontend`）通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：39 个文件 395 项全部通过（含 `assistant-chat.test.ts` 10 项）；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：28 个文件 154 项全部通过；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：152 modules 构建通过；
  - 真实 DeepSeek `/v1/responses` + `store: false` + `keyword` 端到端冒烟（「昨天喝奶茶花了多少？」）返回 200，精准触发 `list_transactions` 并准确回答 `¥18.00`。
- **人工审核**：待推送并在 PR `#103` 逐项回复 `@Tarnishedtaffy` 与 `@ONFAIL`，并请契约维护方在 `#104` 确认。
- **遗留问题**：`#104` 待契约维护方与受影响模块在 Issue 勾选确认后随 PR `#103` 冻结；`E:\2026gdufai-full-test` 如需实机体验本 PR 需待合入后拉取重建。

### LOG-mianyoubiaoqing-20261205-01

- **时间**：2026-12-05 11:54（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：M1 / M2 / `fix/m1-upload-ownership` / 待建（关联 [#112](https://github.com/Tarnishedtaffy/2026gdufai/issues/112) P0-1）
- **任务**：在全局审计（`#112`）后，修复 M1/M2 受控上传文件 `sourceRef` 缺少用户归属隔离的问题，阻断跨用户抽取、追问、挂账导入与小票读取越权。
- **关键提示词**：
  - 进行一次全局审计，我希望知道现有功能实现是否正常，是否还有未完全实现的功能？如仍有问题，提交一份issue
  - 修掉吧
- **代理做了什么**：
  - **新增数据库迁移 `backend/src/db/migrations/005_capture_uploads.sql`**：创建 `capture_uploads`（`source_ref` 主键绑定 `user_id`、`modality`、`mime_type`、`byte_length`、`created_at`），并对从 v4 升级的既有账单中的受控 `uploads/%` 记录按最早入账时间自动回填归属。
  - **M1 上传归属仓储与路由校验**：新增 `backend/src/modules/capture/uploads-repository.ts`（并在 `capture/index.ts` 导出）；在 `storage.ts` 新增 `deleteControlledUpload` 供归属入库失败时安全回滚盘面文件；在 `capture/routes.ts` 的 `POST /api/capture/uploads` 写入 `request.authUserId` 归属，在 `POST /api/capture/extract`（`draft` 与 `followup`）调用 AI 前强制校验 `isCaptureUploadOwnedByUser`。
  - **M2 入库校验与小票读取纵深防御（`backend/src/modules/ledger/routes.ts`）**：在 `POST /api/transactions/import` 对受控格式 `sourceRef` 强制校验归属当前登录用户（未归属返 `400 INVALID_BATCH`）；在 `GET /api/transactions/:id/receipt` 增加归属核对，即使脏库存在他人 `source_ref` 仍返 `404 RECEIPT_NOT_FOUND`。
  - **测试同步与专项回归**：更新 `db.test.ts`、`migration-loan-interest.test.ts`、`auth-multi-user.test.ts` 迁移版本断言至 5 及 `m1-m2-handoff.test.ts` 显式登记上传归属；新增 `backend/test/capture/upload-ownership.test.ts` 覆盖双用户 Cookie 跨账号盗用抽取/追问/导入/小票读取拦截与 v4→v5 历史账单自动回填。
- **决策**：
  - 严格保持契约 §2.10.1 规定的 `sourceRef` 线格式 `uploads/YYYY/MM/<uuid>.<ext>` 不变，通过数据库 `capture_uploads` 映射实现强归属与历史账单无缝兼容，无需修改前端或契约破坏性变更。
  - M2 `import` 仅拦截符合受控格式（`isControlledSourceRef`）且不归属当前用户的 `sourceRef`，避免破坏使用非 UUID 占位路径的旧单元测试。
- **验证**：
  - `pnpm -r typecheck` 通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：42 文件 419 项通过（含 `upload-ownership.test.ts` 2 项）；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：32 文件 173 项通过；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：189 modules 构建通过；
  - `git diff --check` 无告警。
- **人工审核**：待推送并提交 PR，已单列共享迁移与 M2 路由改动 `@Tarnishedtaffy`、`@Z_Wen`、`@ONFAIL` 复核（若与 PR #109 存在迁移编号 `005` 碰撞则按合并顺序协调）。
- **遗留问题**：Issue `#112` 中其余 P0-2（前端登出/切号状态清理）与 P1/P2 事项待各模块负责人认领推进。

### LOG-mianyoubiaoqing-20261205-02

- **时间**：2026-12-05 12:08（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：M3 / `fix/m3-assistant-413-mapping` / 待建（关联 [#112](https://github.com/Tarnishedtaffy/2026gdufai/issues/112)）
- **任务**：修复全局审计 `#112` 中确认的高优问题——`POST /api/assistant/chat` 超大请求体（`FST_ERR_CTP_BODY_TOO_LARGE`）未映射而返回 `500 INTERNAL_ERROR`，并补充相应与非 JSON 媒体类型测试。
- **关键提示词**：
  - 修掉吧
- **代理做了什么**：
  - **413 错误映射（`backend/src/modules/assistant/routes.ts`）**：在 `registerAssistantRoutes` 的 `setErrorHandler` 中新增 `FST_ERR_CTP_BODY_TOO_LARGE` 分支，返回 `413` + `{ error: { code: 'INVALID_ASSISTANT_INPUT', message: '对话请求体过大。', field: 'body' } }`，防止落入 500 兜底。
  - **测试补充（`backend/test/assistant/assistant-chat.test.ts`）**：新增 `text/plain` → `422 INVALID_ASSISTANT_INPUT` 与 >1 MiB 超大 JSON 请求体 → `413 INVALID_ASSISTANT_INPUT`（`field: 'body'`）两条回归用例。
- **决策**：
  - 复用既有契约错误码 `INVALID_ASSISTANT_INPUT` 搭配标准 HTTP `413` 状态码，与 `capture/routes.ts` 路由级 `FST_ERR_CTP_BODY_TOO_LARGE` 返回 `413` 的做法一致，无需变更契约或前端类型。
- **验证**：
  - `pnpm -r typecheck` 通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：41 文件 417 项通过（含 `assistant-chat.test.ts` 10 项）；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：32 文件 173 项通过；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：189 modules 构建通过；
  - `git diff --check` 无告警。
- **人工审核**：待推送并发起 PR，已单列 `backend/src/modules/assistant/routes.ts` 改动并 `@yukacezar569-blip`、`@Tarnishedtaffy`、`@ONFAIL` 复核。
- **遗留问题**：无。

### LOG-mianyoubiaoqing-20261205-03

- **时间**：2026-12-05 17:55（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：前端 / M2 / `fix/e2e-audit-p0-p1` / 待建（关联 [#134](https://github.com/Tarnishedtaffy/2026gdufai/issues/134)、[#112](https://github.com/Tarnishedtaffy/2026gdufai/issues/112)）
- **任务**：同步上游 `5bd22e2` 并完成第二轮全量静态 + 隔离全栈真实浏览器（桌面端与 `390x844` 移动端）审计，提交 Issue [#134](https://github.com/Tarnishedtaffy/2026gdufai/issues/134)，并修复其中可本轮闭环的全部 P0/P1/P2 缺陷与单测/真机回归验证。
- **关键提示词**：
  - 同步最新提交，并再做一次全量含真机前端操作的审计
  - 写进issue再开始修复吧
- **代理做了什么**：
  - **提交审计 Issue [#134](https://github.com/Tarnishedtaffy/2026gdufai/issues/134)**：汇总结清 `main@7f5acfe` 至 `5bd22e2` 的增量静态检查与桌面/移动端真机浏览器 8 场景 E2E 审计结果，剔除 PR `#125`/`#128`/`#129`/`#130`/`#131` 已覆盖项，并单列需产品/契约确认的后续跟踪项。
  - **前端 P0 弹窗 Top Layer 修复**：修复 `frontend/src/components/transactions/TransactionEditDialog.vue` 与 `frontend/src/components/capture/CaptureConfirmDialogs.vue` 因模板绑定 `:open` 抢先写入原生 `open` 属性导致 `el.showModal()` 失效的问题，统一使用 `showModal()`/`close()` 并在不支持环境安全回退属性，增加 `margin: auto` 与有界滚动样式，解决桌面端被侧边栏/M31 浮层遮挡及 `390x844` 移动端上移出屏（`y=-328`）的问题。
  - **前端 P1 单笔异常展示、筛选校验与响应式修复**：
    - 新增 `frontend/src/components/transactions/tx-anomaly.ts` 并在 `TransactionsView.vue` 渲染 `单笔异常` 徽章与 `异常原因` 说明，同步更新 `frontend/src/mock/{data,history,import,refund,db}.ts`、`capture-form.ts`、`inline-draft-state.ts` 补齐 `anomalyFlag: false` 与 `anomalyReason`（对齐 v1.16）；
    - 修复 `TransactionsView.vue` 有 `keyword` 且含中性记录或启用 `quickScope` 时 `matchedCount` 失真，以及按无结果 `entryType` 筛选时误展示全局空态的问题；
    - 在 `StatsAuditCard.vue` `onMonthChange` 增加客户端当月拦截（`value > previousMonth` 不发出必然 422 请求），调整 `StatsView.vue` `.kpi-grid` 与 `.kpi-val` 防止 `¥2888.00` 折行；
    - 修复 `HomeView.vue` `.stage-top` 窄屏换行、`App.vue` 移动端底部防悬浮球遮挡留白、`AuthHarnessModal.vue` 矮屏弹框顶部防裁切、以及 `useCategories.ts` `resetCategories()` 与切换令牌强刷类别缓存。
  - **后端 & 术语 P2 修复**：在 `backend/src/modules/ledger/routes.ts` 导入结算后将 `matchedTransactionId` 纳入 `refreshTransactionAnomaly` 重算部分退款原账单；在 `backend/src/modules/audit/transaction-anomaly.ts` 先用未舍入 `rawPercent` 比较阈值再保留 1 位小数写入 `deltaPercent`；将 `BudgetView.vue`、`BudgetForm.vue`、`backend/src/modules/budget/email.ts` 禁用词「提醒阈值」统一改为「告警阈值」。
  - **回归测试**：在 `backend/test/m2/transaction-anomaly.test.ts` 新增 2 项测试；新增 `frontend/app-audit-e2e-fixes.test.ts`（3 项回归用例），确保前端全量文件继续满足 `bugtest.test.ts` `<= 200` 行静态约束。
- **决策**：
  - 将 PR `#109` 多用户邮箱 UI 扩展、`/stats` 新增「按周」维度、编辑框新增「备注」字段、AI 气泡 Markdown 富文本渲染等涉产品范围或契约变更项留置 Issue `#134` 第三节跟踪，不越界改动契约。
- **验证**：
  - `pnpm -r typecheck` 通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：45 文件 456 项通过；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：34 文件 186 项通过（含 `bugtest.test.ts`）；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：191 modules 构建通过；
  - 隔离本地全栈服务（端口 `3099`）真机浏览器 E2E 回归复测（桌面端与 `390x844` 移动端）：两个 `<dialog>` 均进入 Top Layer 居中且编辑/作废/返回核对可正常点击、移动端编辑弹窗位于视口内（`y=185.33`）、底部安全留白充足（间距 > 28px）、`/stats` KPI 不折行、审计切当月客户端拦截（0 次 422）、`/budget` 展示「告警阈值」、首页窄屏顶栏自适应无横向溢出、全程 0 console error 与 0 非预期 4xx/5xx。
- **人工审核**：待推送并创建 PR，已单列跨模块改动说明并 `@Tarnishedtaffy` 复核。
- **遗留问题**：Issue `#134` 第三节所列产品/契约确认项待团队评审后跟进；另因真机复测写入了 2026-08/09/10 三条基线（未覆盖 2026-11 月份，距 2026-12 近 3 个自然月内仅 2 笔未满 3 笔），`星河盛宴` 单笔异常展示主要由单元测试覆盖（真机端后续可补充 11 月基线或更多历史月样本复验）。

### LOG-mianyoubiaoqing-20261205-04

- **时间**：2026-12-05 20:42（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：前端 / M2 异常审计 / `fix/audit-r3-races-and-boundaries` / 待建（关联 [#134](https://github.com/Tarnishedtaffy/2026gdufai/issues/134)）
- **任务**：同步 `main@c24eb3a`（PR `#135`–`#142`）完成第三轮全量静态 + 真机浏览器审计，向 Issue `#134` 追加进度与新发现汇总评论，并修复全部可本轮闭环的 P1/P2 状态竞态、审计口径与边界缺陷。
- **关键提示词**：
  - 再审一遍
  - 更新issue并尝试修复
- **代理做了什么**：
  - **更新 Issue [#134](https://github.com/Tarnishedtaffy/2026gdufai/issues/134#issuecomment-7438067951)**：记录第三轮真机全链路实测结果（含 3 个连续自然月基线真实触发 `单笔异常` 徽章与 `2026-11` `ok` 态月度审计卡片、以及 `#136`–`#142` 验证情况），并区分本轮自修项、契约/外围文档滞后项与产品决策项。
  - **P1 状态竞态与审计口径修复**：
    - `frontend/src/composables/useCategories.ts`：引入 `generation` 代数校验与 `force` 重发支持，解决切号/切令牌时在途旧请求回写缓存或破坏 `inflight` 锁问题；
    - `frontend/src/composables/useCaptureFlow.ts` + `frontend/src/views/CaptureView.vue` + `frontend/src/App.vue`：引入 `confirmedPatches` 投影、`voidedIds` 共享状态与 `sessionGeneration`，解决同批追问 `update()`/`confirm()` 回滚已修改的已入库行、`submitting` 阶段切号带出旧回执、切路由丢失作废态、作废不刷新 `RecordingTree` 及 `acceptDrafts` 未清空 `formError` 等问题，同时保留同用户匿名 `anon` → `auth:token` 令牌修复重试流程；
    - `frontend/src/components/chat/ChatInlineDraftCard.vue`：将全局 `duplicateCheck`/`duplicateNotice` 拆分为按 `row.recordId` 独立维护，修改字段或点击「设为此刻」自动清除旧重复提醒并隐藏重复态下的主「确认入库」按钮，阻断多行并发竞态与改字段绕过查重；
    - `backend/src/modules/audit/repository.ts` + `frontend/src/mock/audit.ts`：`listMonthsWithData` 与 `countMonthTransactions` 补齐 `JOIN categories` + `t.direction = c.kind`，`mockMonthlyAudit` 先校验 `CATEGORY_KIND` 再计入 `totals`，严格对齐契约 §2.15.5 #1。
  - **P2 边界修复**：
    - `frontend/src/utils/attachment.ts`、`ChatComposer.vue`、`CaptureAttachmentEntry.vue`：补 0 字节文件前置拦截、录音校验失败清理旧 `selectedFile`、演示上传重置 `fileInput.value`；
    - `frontend/src/mock/refund.ts` & `import.ts`：共享 `nextMockTransactionId()`，消除同毫秒退款/超额衍生记录碰撞；
    - `frontend/src/composables/useAssistantChat.ts`：`mergeCaptionIntoDrafts` 增加重复说明幂等判断；
    - `frontend/src/composables/useAuthSession.ts`：引入 `authSeq` 防 `bootstrap()`/`loadSessions()` 过期回写，清理 `loginWithToken` 失败与 `connectWithoutToken` 的旧 Cookie 用户残留；
    - `frontend/src/views/BudgetView.vue`：`usagePercent()` 增加 `amountCents <= 0` 除零保护。
  - **回归测试**：`backend/test/m2/audit-monthly.test.ts` 新增错位方向过滤用例；`frontend/app-attachment-validation.test.ts` 新增 0 字节拦截用例；新增 `frontend/app-audit-r3-fixes.test.ts`（4 组回归用例）。
- **决策**：
  - `docs/contracts/module2-interface-v1.md`（§2.15.5 #10 收入归零豁免、§2.3 游标 `occurred_at|id` 等）及 `README.md`/`FRONTEND_GUIDE.md` 文档滞后与禁用词按分工留待 Issue `#134` 由契约与文档维护方确认同步，本 PR 不跨越契约修改。
- **验证**：
  - `pnpm -r typecheck` 通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：45 文件 456 项通过；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：37 文件 203 项通过（含 `bugtest.test.ts` 单文件 `<= 200` 行静态扫描）；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：192 modules 构建通过。
- **人工审核**：待推送并创建 PR，已单列跨模块改动说明并 `@Tarnishedtaffy` 复核。
- **遗留问题**：Issue `#134` 第二条 B/C 节所列文档同步与产品/契约确认项待团队评审推进。

### LOG-mianyoubiaoqing-20261205-05

- **时间**：2026-12-05 22:07（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：前端 / M2 异常审计 / `fix/pr144-p3-cleanup` / 待建（关联 [#134](https://github.com/Tarnishedtaffy/2026gdufai/issues/134)、PR [#144](https://github.com/Tarnishedtaffy/2026gdufai/pull/144)）
- **任务**：落实 `@ONFAIL` 在 PR `#144` 评审中的 3 条非阻塞 P3 建议、补充单元测试，并同步收口 Issue `#134` 已闭环勾选状态（确认 Issue `#112` 已由上游关闭）。
- **关键提示词**：
  - 再看看有没有待处理事项
  - 一起做了吧
- **代理做了什么**：
  - **PR `#144` P3 建议收口**：
    - `frontend/src/composables/useAuthSession.ts`：`loginWithToken()` 调用 `logoutSessionApi()` 时补上 `.catch(() => {})`，防止旧 Cookie 会话刚好失效返回 401 时把合法令牌登录误判为失败；
    - `frontend/src/components/chat/ChatInlineDraftCard.vue`：在 `watch(() => [props.states, props.drafts, props.messageId])` 清理已不再激活的 `duplicateNotices` 与 `duplicateChecks`（同时保持源码严格 `<= 185` 行门禁）；
    - `backend/src/modules/audit/repository.ts`：在 `listMonthsWithData` 与 `countMonthTransactions` JSDoc 中明确「未分类账单（`category_id IS NULL`）与方向同类别不一致的账单不参与审计与月份计数」。
  - **回归测试**：在 `frontend/app-audit-r3-fixes.test.ts` 新增 2 项测试覆盖 401 注销容错切换令牌及切换消息草稿清理旧 `duplicateNotices`。
  - **Issue 状态收口**：核实 `#112` 已关闭；更新 Issue `#134` 正文复选框将 PR `#135`/`#144`/`#145` 已闭环的 P0/P1/P2 项标记为 `[x]`，保留第三节待团队产品决策项并追加进展备注。
- **决策**：
  - 仅更新 Issue `#134` 中已有明确合入 PR 闭环的检查项，保留第三节产品/契约扩展项待团队后续决议，不擅自关闭 `#134`。
- **验证**：
  - `pnpm -r typecheck` 通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：45 文件 457 项通过；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：37 文件 205 项通过（含 `app-assistant-window.test.ts` `<= 185` 行门禁与 `bugtest.test.ts` `<= 200` 行门禁）；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：192 modules 构建通过。
- **人工审核**：待推送并创建 PR，已单列跨模块文件并 `@Tarnishedtaffy`、`@ONFAIL` 复核。
- **遗留问题**：无（除 `#134` 第三节保留的产品扩展讨论项与 `#79` 团队总里程碑）。

### LOG-mianyoubiaoqing-20261205-06

- **时间**：2026-12-05 22:36（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：前端 / 契约澄清 / `fix/pr148-p3-cleanup` / 待建（关联 PR [#148](https://github.com/Tarnishedtaffy/2026gdufai/pull/148)、PR [#149](https://github.com/Tarnishedtaffy/2026gdufai/pull/149)）
- **任务**：补充 PR `#149` 合并后独立复审备注，并落实 PR `#148` 中 `@ONFAIL` 与 `@Tarnishedtaffy` 提出的 3 条非阻塞 P3 建议及对应回归测试。
- **关键提示词**：
  - 再审一下需要我审核的东西
  - 都干
- **代理做了什么**：
  - **PR `#149` 独立复审**：通读 `rate-limit.ts` / `routes.ts` / `service.ts` / `auth-multi-user.test.ts` 与契约 §2.14.11，在 PR `#149` 追加合并后独立复审备注（无 P0/P1/P2 问题，印证 `@ONFAIL` 3 条 P3 并补充 `beginForKeys` 未调用 `cleanup(now)` 的 P3 观察）。
  - **PR `#148` 3 条 P3 收口**：
    - `frontend/src/composables/useAuthSession.ts`：新增 `clearCookieBeforeSwitch()` 与 `switchToTokenMode()`，`loginWithToken()` / `connectWithoutToken()` 仅忽略 `code === 'UNAUTHORIZED'` 的注销失败，遇到网络异常或 5xx 时直接返回错误并保留原已登录 Cookie 会话（保持源码 `<= 200` 行门禁）；
    - `docs/contracts/module2-interface-v1.md`（§2.15.5）：明文澄清 `category_id` 为 `NULL` 的未分类账单不参与月度审计与基线月份计数（无字段增删、不改语义）；
    - `frontend/app-audit-r3-fixes.test.ts`：新增 2 项回归测试，分别覆盖 Cookie 注销非 401（500 / 网络故障）拒绝切换模式，以及 `ChatInlineDraftCard` 切换草稿列表时触发在途重复检查 `AbortSignal.aborted === true`。
- **决策**：
  - 因为 PR `#148` 与 `#149` 在执行前已合入 `upstream/main`，改用 PR `#149` `gh pr comment` 归档复审结论，并基于最新 `upstream/main` 新建 `fix/pr148-p3-cleanup` 提交增量收口 PR。
- **验证**：
  - `pnpm -r typecheck` 通过；
  - `pnpm -r lint` 通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：45 文件 460 项通过；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：37 文件 207 项通过（含 `useAuthSession.ts` 195 行 `<= 200` 行静态扫描与新增 2 项回归用例）；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：192 modules 构建通过。
- **人工审核**：待推送并创建 PR，已单列共享契约文件并 `@Tarnishedtaffy`、`@ONFAIL` 复核。
- **遗留问题**：无（`#79` 团队级手机真机/答辩收口里程碑待团队确认）。

### LOG-mianyoubiaoqing-20261205-07

- **时间**：2026-12-05 23:56（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：交付收口文档 / `docs/update-problems-and-gaps` / 待建（关联 [#6](https://github.com/Tarnishedtaffy/2026gdufai/issues/6)、[#79](https://github.com/Tarnishedtaffy/2026gdufai/issues/79)、[#151](https://github.com/Tarnishedtaffy/2026gdufai/issues/151)）
- **任务**：在 `#79` 回填本轮全栈复测与 `#6` 真实 AI 留证同步信息，并校准补强交付文档 `docs/PROBLEMS_AND_GAPS.md`。
- **代理做了什么**：
  - 在 Issue `#79` 回填桌面端（`1280×800`）与移动视口（`390×844`）全栈回归实测结论，同步 `#6` 已于 `2026-12-03` 关闭并留存本地 DeepSeek 真实语音/3 轮追问 API 实证，附上 5 步局域网真机走查清单；
  - 更新 `docs/PROBLEMS_AND_GAPS.md`：新增 `P-007`（`<dialog>` Top Layer 遮挡）、`P-008`（多账号/401 解锁与内联草稿查重异步竞态）、`P-009`（部分退款异常重算与审计方向/未分类隔离），同步 `#6` 已留证状态与 `main@2165749` 基线（含 `#151` 未冻结说明）。
- **决策**：
  - 仅做文档对齐与 Issue 回填，不触碰尚未冻结契约的 `#151` 代码，也不修改待合并 PR `#150` 所在分支。
- **验证**：
  - `git diff --check` 无空白或格式告警；`pnpm -r typecheck`、`pnpm -r lint` 均通过（纯文档与日志变更，未改动前后端代码与契约字段）。
- **人工审核**：待推送并创建文档 PR，已单列共享文档 `docs/PROBLEMS_AND_GAPS.md` 并 `@Tarnishedtaffy`、`@ONFAIL` 复核。
- **遗留问题**：`#79` 局域网手机真机复测与答辩 PPT 仍待 2026-12-06 23:59 前团队联合收口。

### LOG-mianyoubiaoqing-20261206-01

- **时间**：2026-12-06 00:25（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：前端移动端适配 / `fix/mobile-review-153` / 待建（`Closes #153`）
- **任务**：修复 `@Tarnishedtaffy` 真机复审（384×693）提出的 Issue `#153` 全部 5 项移动端问题（2 项 P2 + 3 项 P3）并补齐回归测试。
- **代理做了什么**：
  - **P2-1（统计页遮挡）**：`frontend/src/App.vue` 的 `hideFloatWindow` 在 `/stats` 一并隐藏全局 AI 悬浮球（统计页自带 `QueryPanel` 与「前往首页 AI 对话」入口），彻底消除右下角按钮重叠；
  - **P2-2（占位文案换行截断）**：`frontend/src/components/chat/ChatComposer.vue` 默认 `placeholder` 改为「给其喵发消息…」并对 `::placeholder` 增加单行省略，同时缩短 `AssistantFloatWindow.vue` 悬浮窗占位文案；
  - **P3-1（移动端折叠按钮无反馈）**：`frontend/src/components/chat/ChatSidebar.vue` 新增 `onCollapseClick()`，在 `mobileOpen` 为 `true` 时点击触发 `closeMobile` 并切换为「关闭侧边栏」标签；
  - **P3-2（移动端 44×44 触控热区）**：在 `767px` 以下断点将 `ChatComposer`（`.icon-btn` / `.send-circle` / `textarea`）、`AssistantFloatWindow`（`.win-btn` / `.win-seg` / `.win-chip`）、`ChatSidebar`（`.side-icon-btn`）与 `HomeView`（`.top-btn`）统一提升至 `var(--size-touch)`（44px），并严格遵守 `<= 185` / `<= 200` 行源码门禁；
  - **P3-3（favicon 404）**：`frontend/index.html` 补充内联 SVG `data:image/svg+xml` 图标，消除 `/favicon.ico` 404 请求；
  - **回归测试**：新增 `frontend/app-mobile-153.test.ts`（4 项用例）覆盖 5 项修复；并同步更新 `frontend/app-bugfix-regression.test.ts` 验证 `/stats` 隐藏悬浮球且二级页 `/budget` 保留「AI 对话」悬浮按钮。
- **决策**：
  - 按 `#153` 首选低风险方案在 `/stats` 隐藏重复悬浮球；使用内联 `data:image/svg+xml` favicon 以免引入额外静态资源与 CSP/缓存复杂度。
- **验证**：
  - `git diff --check` 无空白或格式告警；
  - `pnpm -r typecheck`、`pnpm -r lint` 均通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：45 文件 / 460 项通过；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：38 文件 / 211 项通过（含 `app-assistant-window.test.ts` `<= 185` 行门禁、`bugtest.test.ts` `<= 200` 行门禁与 `app-mobile-153.test.ts` 新增 4 项）；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：192 modules 生产构建通过，且 `dist/index.html` 已包含内联 `rel="icon"`。
- **人工审核**：待推送并创建 PR（关联 `Closes #153`），已单列前端共享/框架组件文件并 `@Tarnishedtaffy`、`@ONFAIL` 复核。
- **遗留问题**：合入后需按 `#153` 要求在局域网手机端做一次复测确认。

### LOG-mianyoubiaoqing-20261206-02

- **时间**：2026-12-06 16:48（+08:00）
- **工具/模型**：Antigravity / Gemini
- **模块 / 分支 / PR**：前端对话渲染 & M1 智能记账 & 预算弹窗 / `fix/markdown-render-and-capture-p2` / 待建
- **任务**：修复第 4 轮全量审计与真机视口实测发现的 AI 对话（含内联入库草稿上方）Markdown 原码直出（P1）、M1 抽取文本 Markdown 漏出防御，以及 `/capture` 与 `/budget` 3 项前端 P2/P3 问题。
- **代理做了什么**：
  - **零 `v-html` Markdown 渲染（P1）**：新增 `frontend/src/utils/markdown.ts`（支持标题、列表、引用、表格、围栏代码块、加粗/斜体/行内代码/链接，并在 `sanitizeHref` 放行站内 `/` 与 `http/https`、拦截 `javascript:`/`data:`）与 `frontend/src/components/chat/MarkdownText.vue`、`MarkdownInlines.vue`；`AssistantCard.vue` 对 `assistant` 非 error 消息（含 `kind === 'drafts'` 入库草稿上方提示）启用渲染，用户与错误消息保留纯文本；
  - **M1 纯文本约束与清洗**：更新 `backend/src/modules/capture/prompts/{extract-receipt,extract-text}.ts` 要求 `rawText`/`merchant` 输出纯文本，在 `normalizers.ts` 新增 `stripInlineMarkdown()` 并接入 `normalizeMerchant()` 与 `schema.ts`；
  - **`/capture` P2 + `step="1"` 修复**：`CaptureView.vue` 的 `watch(snapshot.phase)` 在非 `empty` 时自动关闭录入表单，使页内悬浮窗跳入草稿可即时显示；移除 `hasManual` 误触发跳过解析的问题，新增 `applyManualCaptureOverrides()` 让金额留空但填了商户/方向/时间时仍先解析再覆盖辅助字段；`#cap-time` 补齐 `step="1"`；
  - **`/budget` 弹窗修复**：`BudgetView.vue` 移除 `:open="dialogOpen"` 与 `showModal()` 混用并增加 `.budget-dialog` `max-height` 与 `overflow-y: auto` 滚动保护，同步调整 `frontend/app-budget.test.ts` 初始断言；
  - **回归测试**：新增 `frontend/app-markdown-render.test.ts` 4 项用例，并在 `backend/test/capture/text-extraction.test.ts` 新增 1 项剥离标记测试。
- **决策**：
  - 全程采用 AST/Token 驱动 + Vue 纯文本插值，严守 `bugtest.test.ts` 全站零 `v-html`/`innerHTML` 与单文件 `<= 200` 行、`app-assistant-window.test.ts` `<= 185` 行门禁。
- **验证**：
  - `git diff --check` 无空白或格式告警；所有新增/修改前端文件严格 `<= 200` 行（`CaptureView.vue` 197 行、`BudgetView.vue` 194 行、`markdown.ts` 143 行、`MarkdownText.vue` 50 行、`MarkdownInlines.vue` 21 行、`AssistantCard.vue` 62 行）；
  - `pnpm -r typecheck`、`pnpm -r lint` 均通过；
  - `pnpm --filter @gduf/backend exec vitest run --maxWorkers=2`：48 文件 / 476 项通过（含 `text-extraction.test.ts` 新增 Markdown 剥离用例）；
  - `pnpm --filter frontend exec vitest run --maxWorkers=2`：41 文件 / 222 项通过（含 `bugtest.test.ts`、`app-budget.test.ts` 与 `app-markdown-render.test.ts` 新增 4 项）；
  - `VITE_USE_MOCK=false pnpm --filter frontend build`：203 modules 生产构建通过。
- **人工审核**：待推送并创建 PR，已单列前端共享组件/视图与 M1 提示词/清洗文件并 `@Tarnishedtaffy`、`@ONFAIL` 复核。
- **遗留问题**：无。
