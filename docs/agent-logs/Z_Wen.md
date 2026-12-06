# Agent 日志 · `Z_Wen`

> 写入者：`Z_Wen` 本人的代理，只追加到文件末尾。格式见 [README.md](README.md#条目模板)。
> 负责模块：见 [README 团队分工](../../README.md#团队分工)。

<!-- 在此线以下按时间顺序追加条目 -->

### LOG-Z_Wen-20261116-01

- **时间**：2026-11-16 21:43（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `docs/m2-remove-duplicate-docs` / 待建
- **任务**：删除模块 2 的两份重复/过时文档，只保留契约正本，避免多处维护产生分歧
- **关键提示词**：「删掉两份旧文档」；确认目标为 `docs/module2-interface-handover.md` 与 `docs/module2-4-overview.md`
- **代理做了什么**：
  - 删除 `docs/module2-interface-handover.md`（与 `docs/contracts/module2-interface-v1.md` 内容重复，两份 336 行文档会改一漏一）
  - 删除 `docs/module2-4-overview.md`（技术栈写着零依赖 / node:sqlite / 纯 HTML，已被 ADR-0001 取代）
- **决策**：契约以 `docs/contracts/` 为唯一来源；项目概览由 README 与 `docs/ARCHITECTURE.md` 承担，模块 2 不再单独维护概览文档
- **验证**：`git status` 显示两个 `D`；全仓库检索 `module2-interface-handover`、`module2-4-overview` 均 0 命中，无悬空引用；删除已在 `e22173b` 提交
- **人工审核**：采纳
- **遗留问题**：后端骨架尚未落盘；`better-sqlite3` 在 Node 26 上的安装问题待解决（pnpm 构建脚本拦截或缺少预编译二进制）

### LOG-Z_Wen-20261116-02

- **时间**：2026-11-16 23:40（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-backend-skeleton` / 待建
- **任务**：按 ADR-0001 建立后端工程骨架：pnpm workspace、Fastify 工厂、SQLite 迁移与 11 个预设类别种子
- **关键提示词**：「按建议的执行顺序来」（先依赖冒烟，再补全骨架）；技术栈按 ADR-0001（Fastify + better-sqlite3 + Vitest）
- **代理做了什么**：
  - 新增根 `package.json`、`pnpm-workspace.yaml`（含 `onlyBuiltDependencies: esbuild`）、`pnpm-lock.yaml`
  - 新增 `backend/package.json`、`tsconfig.json`、`eslint.config.js`
  - 新增 `backend/src/config/index.ts`、`shared/{money,time,errors}.ts`、`db/client.ts`、`db/migrations/001_init.sql`、`db/seed/categories.ts`、`app.ts`、`server.ts`
  - 新增测试 `test/shared/{money,time}.test.ts`、`test/m2/db.test.ts`、`test/smoke.test.ts`
- **决策**：
  - workspace 同时包含 `backend` 与 `frontend`，`pnpm -r` 三条检查可统一执行
  - `esbuild` 加入 `onlyBuiltDependencies`，否则 pnpm 10+ 拦截安装脚本导致 Vite 无法启动
  - 骨架**不注册 HTTP 路由**：`/api/health` 不在契约 v1 内，留待契约变更后再加
  - `nowIsoShanghai` 固定输出不带毫秒的 `+08:00` 时间，避免统计字符串比较出错
- **验证**：`pnpm install` 成功（241 包）；`pnpm -r typecheck`、`pnpm -r lint`、`pnpm -r test` 全绿（backend 13 例、frontend 31 例）
- **人工审核**：采纳
- **遗留问题**：契约 v1 缺类别 CRUD、预算写入、账单作废与 `INTERNAL_ERROR`，需走 contract-change；导入链路与统计接口尚未实现

### LOG-Z_Wen-20261117-02

- **时间**：2026-11-17 00:25（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `fix/m2-skeleton-p0p1` / 待建
- **任务**：按独立审议意见修正 PR #3 的 1 个 P0 + 2 个 P1，属定点修订
- **关键提示词**：只改 `pnpm-workspace.yaml`、`app.ts`、`errors.ts`（另加契约 §2.6），禁止重写或重构其它已核对的代码
- **代理做了什么**：
  - `pnpm-workspace.yaml`：删除未填写的 `allowBuilds` 占位符，改为 `allowBuilds: { esbuild: true }`，保留 `onlyBuiltDependencies` 兼容旧版 pnpm
  - `backend/src/app.ts`：错误处理器透传 `error.details`
  - `backend/src/shared/errors.ts`：从 `ErrorCode` 移除 `DUPLICATE_RECORD`（它是反馈码，不是 HTTP 错误码）
  - `docs/contracts/module2-interface-v1.md`：§2.6 登记 `INTERNAL_ERROR`（500），补充 `details` 字段说明，版本升 v1.1
  - 新增 `test/m2/error-handler.test.ts`：2 例，覆盖 counts 透传与 500 兜底
- **决策**：`INTERNAL_ERROR` 走契约变更（方案 a），不在代码里用契约外错误码；`details` 仅在存在时输出，避免响应体出现 `details: undefined`
- **排查记录**：只删占位符后全新目录安装仍报 `ERR_PNPM_IGNORED_BUILDS`，确认 pnpm 12 依据 `allowBuilds` 授权构建脚本，`onlyBuiltDependencies` 在 v12 已不生效
- **验证**：复制仓库到全新目录 `D:\m2-fix-verify`（排除 node_modules/.git），`pnpm install --frozen-lockfile` 首次 exit 0，esbuild 两个版本 postinstall 均执行；该目录内 `pnpm -r typecheck/lint/test` 全绿（backend 15 例、frontend 31 例）
- **人工审核**：采纳
- **遗留问题**：契约变更 issue 待开；CI workflow（用户提供 `ci.yml`）建议单独 PR 提交

### LOG-Z_Wen-20261117-03

- **时间**：2026-11-17 20:30（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-import-pipeline` / 待建
- **任务**：实现导入链路：批次校验、规则分类、追问状态机、入库与 `POST /api/transactions/import`
- **关键提示词**：「完成 M2 剩下的部分」；按契约 §1 与 §4 联调清单实现
- **代理做了什么**：
  - `modules/ledger/{types,validation,classifier,repository,intent,intake,routes}.ts`
  - `app.ts` 注册 ledger 路由
  - 测试：validation 13、classifier 7、intent 2、import 10（契约 §4 八条联调用例全覆盖）
- **决策**：
  - 分类先按全类别匹配再判冲突，避免「方向过滤」让冲突永远检测不到
  - 追问上限按「第 3 次提交转 rejected」实现（前端 mock 同口径），rejected 后不再复活
  - 时间回退取 `chatAt ?? batch.sentAt`，并写 `time_source=chat_time`
  - 用户表按入站 `userId` 自动补建，保证 `transactions.user_id` 外键成立
- **验证**：`pnpm --filter @gduf/backend typecheck / lint / test` 全绿，47 个用例通过
- **排查记录**：`intake.ts` 的 `existing.codes.map` 触发 `TS2345`（string 不能赋给 FeedbackCode），加类型断言修复
- **人工审核**：采纳
- **遗留问题**：统计、账单一览、类别字典接口未实现；预算提醒属 M4

### LOG-Z_Wen-20261117-05

- **时间**：2026-11-17 21:15（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17
- **任务**：退款/还款改为「保留记录但不计入收支」，仅当模块 1 带回原账单 id 且 30 天内才匹配
- **关键提示词**：「有原账单就引导作废，保留该账单但不计入收支；没有原账单也保留且不计收支」
- **代理做了什么**：
  - 迁移 `002_refund_neutral.sql`：`entry_type`（normal/refund/repayment）、`matched_transaction_id`
  - 契约 v1.3：新增 `originalTransactionId`、`matchedTransactionId`、4 个反馈码、统计排除中性记录、账单一览 `entryType` 参数
  - `intent.ts`：退款/还款关键词识别
  - `intake.ts`：匹配成功→中性入库+引导作废；未匹配→首轮追问 `MISSING_ORIGINAL_TRANSACTION`，次轮归入「其他/其他收入」并记 `ORIGINAL_NOT_FOUND_RECORDED`
  - `stats.ts` / `transactions.ts`：统计只算 `entry_type='normal'`；列表默认 normal，`entryType=all` 可见中性记录
  - 测试：import 12、intent 3、transactions 6，共 63 例
- **决策**：中性记录仍写 `status=confirmed`（保留可查），用 `entry_type` 区分是否计入统计；匹配窗口 30 天由服务端计算
- **验证**：`pnpm --filter @gduf/backend typecheck / lint / test` 全绿，63 例通过
- **人工审核**：采纳
- **遗留问题**：契约变更需开 issue；前端 `contract.ts` 的反馈码需同步（移除了 `REFUND_NOT_SUPPORTED`）；导入 PR 与查询 PR 尚未合并到 main，本分支为堆叠分支

### LOG-Z_Wen-20261117-06

- **时间**：2026-11-17 21:55（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `docs/contract-v1.2` / #11
- **任务**：按团队要求更新模块 2 契约到 v1.2（用户与鉴权、类别管理、预算写入、账单纠错），并按 reviewer 的 8 条意见修复 P2/P3
- **关键提示词**：「团队目前要我更新一下接口协议，有关于受契约阻塞项与用户信息存储方案」；reviewer 结论 Request changes，要求先修 P2 契约与交付缺项
- **代理做了什么**：
  - 契约 v1.2：新增 §0.1 用户与鉴权（`DEMO_USER_ID` + 可选 Bearer）；§2.7 类别管理；§2.8 预算写入；§2.9 账单纠错；§2.6 增 `INVALID_QUERY_PARAM`；§3 增贷款类别 ID 12
  - Review 修复：预算响应补 `id`（F1）；预算迁移冲突显式 `409 BUDGET_CONFLICT`（F2）；类别删除/迁移处理 `user_category_rules`（F3）；§2.6 登记 `CATEGORY_KIND_MISMATCH` 与预算错误码（F4）；自定义类别示例改 ID 13（F5）
  - 同步 `docs/ARCHITECTURE.md`（类别 1–12、鉴权已定）、`docs/GLOSSARY.md`（12 个预设类别、贷款术语）、`.env.example`（`DEMO_USER_ID`）
  - 本日志条目（S4）
- **决策**：用户方案采用 A（单用户演示，固定 `DEMO_USER_ID`，入站 userId 必须一致）；预算迁移冲突不静默合并，返回 409 并给出双方预算 id；类别删除先清学习规则再删类别
- **验证**：`git diff --check` 通过；契约内错误码引用与 §2.6 表逐项核对；本 PR 仅文档，无运行时代码变更
- **人工审核**：Request changes → 已按意见修改，待复审
- **遗留问题**：契约变更 issue 已创建（#12），编号已补入契约头部；实现代码在后续 PR 跟进

### LOG-Z_Wen-20261117-07

- **时间**：2026-11-17 22:25（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `docs/contract-v1.2` / #11（第二轮 review 修复）
- **任务**：按第二轮 Request changes 修复 3 个部分修复项与 2 个新增 P2
- **关键提示词**：reviewer 要求「解决剩余 P2，并同步配置文档与示例」，保持文档先行边界
- **代理做了什么**：
  - S3：README 增加「用户与鉴权变量」表，写明 `DEMO_USER_ID` / `APP_AUTH_TOKEN` 的默认值、用途与实现状态
  - N1：GLOSSARY 贷款术语删除超出契约口径的「还款不计入收支」半句
  - F2：§2.7 明确 reassign 的三类更新在同一事务内执行，任一失败整体回滚
  - N2：§2.6 将 `CATEGORY_KIND_MISMATCH` 限定为 reassign，与 §2.9 的 direction 翻转约定区分
  - 非阻塞：§2.6 的 `counts` 示例补 `rules`
- **决策**：保持「文档先行、实现后补」；issue #12 的模块范围与知悉确认属仓库操作，需有权限的协作者补勾 M1/M3
- **验证**：`git diff --check` 通过；契约错误码表与 §2.7/§2.9 约定逐条核对一致
- **人工审核**：Request changes → 已修改，待第三轮复审
- **遗留问题**：issue #12 需补选 M1/M3 受影响模块并勾选「受影响负责人已知悉」；实现 PR 待契约合并后开始

### LOG-Z_Wen-20261118-01

- **时间**：2026-11-18 16:00（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `docs/contract-v1.2` / #11（第三轮 review 修复 + 日志编号说明）
- **任务**：按第三轮 review 修复 4 个 P1 缺口，并说明代理日志编号跳号原因
- **关键提示词**：reviewer 第三轮 Request changes，要求合并前解决 4 个 P1 与若干 P2
- **代理做了什么**：
  - P1-1：§0.1 鉴权改为「为空或等于 `change-me` 视为未配置、开发模式放行」，与 `.env.example`、`config/index.ts` 的哨兵语义对齐，并注明生产必须设置非占位 token
  - P1-2：§2.7 删除守卫写明 `counts.transactions` 含 `status='void'` 的作废账单，仅当三类计数全为 0 才允许删除；`reassign` 一并迁移作废账单
  - P1-3：§2.8 规定 `alertThresholds` 为 1–200 整数、去重升序、最多 5 个、缺省 `[80,100]`，与 `budget_alerts.threshold` 的 CHECK 对齐
  - P1-4：补齐 PATCH/DELETE/reassign 与 DELETE budgets 的请求体、响应体与成功码（204/200）
  - P2：新增 `CATEGORY_NAME_TAKEN`(409)、`CATEGORY_PRESET_PROTECTED`(403)；`amountCents` 正整数校验；停用类别退出自动分类、reassign 目标须启用；`kind` 创建后不可变；§2.6 说明 `CATEGORY_KIND_MISMATCH` 两层语义独立
  - N9：新增本条目说明编号跳号
- **决策**：编号跳号原因——`LOG-Z_Wen-20261117-01` 写于已删除的 `feat/m2-import-validation` 分支（未进入任何合并分支）；`-05` 写于未合并的退款分支 `feat/m2-refund-neutral3`。按规范不改写历史，仅追加说明
- **验证**：`git diff --check` 通过；契约错误码表、§2.7 计数规则、§2.8 阈值约束逐条核对；本 PR 仍为文档变更
- **人工审核**：第三轮 Request changes → 已修改，待复审
- **遗留问题**：`ErrorCode` 的 4 个新码（`INVALID_QUERY_PARAM` / `CATEGORY_NAME_TAKEN` / `CATEGORY_KIND_MISMATCH` / `BUDGET_CONFLICT`）与 `demoUserId` 配置由实现 PR 补齐；预设类别 11→12 的 7 项改动见 review C2 清单

### LOG-Z_Wen-20261118-02

- **时间**：2026-11-18 16:10（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `docs/contract-v1.2` / #11（补齐 reviewer 第 3 节契约决议）
- **任务**：把 reviewer 在 issue #12 指出的 5 条未决契约决议写进 v1.2，避免合并后立刻出 v1.3
- **关键提示词**：reviewer 列出「本 issue 仍需定稿的契约决议」，要求 #11 覆盖或明确处理
- **代理做了什么**：
  - §1.3：`occurredAt` 必须是真实日历日期，越界整批 `INVALID_BATCH`（对应 A1）
  - §1.5：`FUTURE_TIME` 定义容差为「超过当前时间 5 分钟」；`DUPLICATE_RECORD` 严重度由 blocking 改为 warning，与 §1.4「按成功处理」一致
  - §1.5：`feedback[]` 增加可选 `candidates`（最多 3 个，仅 `LOW_CONFIDENCE_CATEGORY`）
  - §1.6：幂等重发时 `feedback` 原样返回，`intake_log` 保存完整 feedback 对象而非仅 code
- **决策**：容差取 5 分钟（覆盖时钟偏差，避免把「刚发生」误判为未来）；candidates 上限 3，控制响应体大小
- **验证**：`git diff --check` 通过；契约内引用与反馈码表逐条核对
- **人工审核**：待第四轮复审
- **遗留问题**：实现侧需同步——`intake.ts` 的未来判断由 24h 改为 5 分钟、`last_codes` 改存完整 feedback、`classify()` 返回候选、`validation.ts` 增加真实日期校验


### LOG-Z_Wen-20261118-03

- **时间**：2026-11-18 16:45（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-import-pipeline` / #9（按 review 修复）
- **任务**：修复 #9 的 2 个 P0、2 个同批问题与 2 个加固项（严格按契约 v1.1）
- **关键提示词**：reviewer 要求 A1/FIX-1 必修，FIX-3/FIX-4 同批，OPT-1/OPT-2 强烈建议；不新增错误码、不改契约
- **代理做了什么**：
  - A1：`validation.ts` 的 `isIsoTime` 改为按字面量校验年/月/日与时分秒、偏移范围，`Date.UTC` 回读比对，拦截 2 月 31 日与 24:00
  - FIX-1：`isFuture` 容差由 24 小时改为 60 秒
  - FIX-3：`intake_log.last_codes` 改存完整 feedback（field/code/severity）；`findIntake` 兼容旧字符串数据；rejected 回放原样返回
  - FIX-4：新增 `directionSource` 变量，冲突强制分支记 `category`（审计记实际来源）
  - OPT-1：`ensureUser.created_at`、`intake_log` 时间戳改用 `nowIsoShanghai()`
  - OPT-2：账单与入站日志包在同一事务；捕获 `SQLITE_CONSTRAINT_UNIQUE` 时按幂等键回查并补写入站日志，返回 `duplicate`
  - 测试：validation 15、import 14，backend 共 56 例（10 文件）
- **决策**：容差取 60 秒只吸收时钟抖动；唯一冲突只处理 `SQLITE_CONSTRAINT_UNIQUE`，其他异常原样抛出；旧版 `last_codes`（仅 code）读取时按 `blocking/null` 兜底
- **验证**：`pnpm --filter @gduf/backend typecheck / lint / test` 全绿，56 例；`git diff --check` 无输出
- **人工审核**：Request changes → 已修改，待复审
- **遗留问题**：FIX-2（`DUPLICATE_RECORD` severity）等 #12 定稿未动；reviewer 列出的「记录即可」项未修；`DEMO_USER_ID` 校验等 #11 合并后补

### LOG-Z_Wen-20261118-05

- **时间**：2026-11-18 18:30（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `docs/contract-v1.2` / #11（复审收口）
- **任务**：更正 `-01` 条目中「4 个新码」的口径，并修正 §2.7 删除规则的自相矛盾（本条按 review 要求移至 `-02` 之后）
- **关键提示词**：reviewer 要求日志「4 个新码」改为 6 个；§2.7「删除时先删规则」与「rules 计数必须为 0」矛盾
- **代理做了什么**：
  - 更正：`ErrorCode` 实际新增 **6 个**码——`INVALID_QUERY_PARAM`、`CATEGORY_NAME_TAKEN`、`CATEGORY_PRESET_PROTECTED`、`CATEGORY_KIND_MISMATCH`、`BUDGET_NOT_FOUND`、`BUDGET_CONFLICT`；以契约 §2.6 为准
  - 契约 §2.7：删除「删除时先删除 `user_category_rules`」一句，改为「`rules > 0` 同样 409；只有 `reassign` 迁移规则」
  - `FUTURE_TIME` 容差保持 5 分钟不变（#9 已对齐）
- **决策**：按日志规范不改写已提交的 `-01`，以本条目追加更正
- **验证**：`git diff --check` 通过；§2.7 三条计数规则与删除/迁移语义逐条核对
- **人工审核**：reviewer 要求收口，待复审
- **遗留问题**：无

### LOG-Z_Wen-20261118-06

- **时间**：2026-11-18 18:45（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-import-pipeline` / #9（与契约 v1.2 对齐）
- **任务**：把 `FUTURE_TIME` 容差从 60 秒对齐到契约的 5 分钟，并补边界用例
- **关键提示词**：reviewer 指出契约 5 分钟与 #9 代码 60 秒不一致，合并前必须统一
- **代理做了什么**：
  - `intake.ts`：`FUTURE_TOLERANCE_MS` 由 `60_000` 改为 `5 * 60_000`
  - `import.test.ts`：新增「5 分钟容差内（+1 分钟）不判未来，超过容差（+6 分钟）判未来」
- **决策**：以契约 §1.5 的 5 分钟为准，代码向契约对齐
- **验证**：`typecheck` / `test` 通过，backend 10 文件 **57 例**
- **人工审核**：待复审
- **遗留问题**：`DEMO_USER_ID` 校验等 #11 合并后再补

### LOG-Z_Wen-20261118-07

- **时间**：2026-11-18 19:35（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-import-pipeline` / #9（对齐契约 v1.2）
- **任务**：#11 合并后，按契约 v1.2 补单用户与鉴权、6 个错误码、贷款类别 12
- **关键提示词**：issue #12 实现清单第 1–6 项；reviewer 要求 #9 对齐 v1.2 后再合并
- **代理做了什么**：
  - `config`：新增 `demoUserId`（`DEMO_USER_ID`，默认 `u_001`）；`app` 装饰 `config`
  - `app`：新增 `onRequest` 鉴权钩子，`APP_AUTH_TOKEN` 已配置时校验 Bearer，失败返回 `UNAUTHORIZED`
  - `routes`：导入前校验每条 `userId === DEMO_USER_ID`，否则整批 `INVALID_BATCH`（`field: records[i].userId`）
  - `intake`：移除 `ensureUser`，不再按入站 userId 自动建用户；改由 `seedDemoUser` 在启动时预置
  - `server.ts`：启动时 `seedDemoUser(db, config.demoUserId)`
  - `errors`：补齐契约 §2.6 的 6 个码（`INVALID_QUERY_PARAM`、`CATEGORY_NAME_TAKEN`、`CATEGORY_PRESET_PROTECTED`、`CATEGORY_KIND_MISMATCH`、`BUDGET_NOT_FOUND`、`BUDGET_CONFLICT`）
  - `categories` seed：新增 ID 12「贷款」（income）
  - 测试：`db.test` 12/4/12；`classifier.test` 自定义类别 ID 改 13；新增 `auth.test` 3 例与 userId 不一致用例
- **决策**：用户由服务端预置而非入站自动创建；鉴权只在配置了非占位 token 时生效
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 11 文件 **61 例**
- **人工审核**：待复审
- **遗留问题**：前端 mock/verify2 的贷款 12 属前端模块，需 @ 前端负责人同步；#10 待 rebase

### LOG-Z_Wen-20261117-04

- **时间**：2026-11-17 20:50（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-query-api` / 待建
- **任务**：实现统计、账单一览与类别字典三个读取接口（契约 §2.2 / §2.3 / §2.4）
- **关键提示词**：继续完成 M2 剩余部分；统计口径严格按契约 2.2
- **代理做了什么**：
  - `modules/ledger/stats.ts`：day/month/year/recent7、类别拆分、收支净额、topCategory、维度参数校验
  - `modules/ledger/transactions.ts`：游标分页（base64url `date|id`）、筛选、整集 summary、`meta.isEmpty`
  - `repository.ts` 追加 `listCategoryItems`
  - `routes.ts` 注册三个 GET 接口
  - 测试：stats 6、transactions 5、categories 1
- **决策**：
  - 统计桶包含 `netCents`（契约字段），即使前端类型暂未声明
  - 参数错误统一用 `INVALID_DIMENSION_PARAM`(422) 返回，因为契约 §2.6 没有专门的查询参数错误码（已知缺口，后续可走契约变更）
  - 类别字典返回全部类别（含停用），由前端按 `isActive` 过滤，保证历史账单可展示
- **验证**：`pnpm --filter @gduf/backend typecheck / lint / test` 全绿，59 个用例通过（新增 12 例）
- **人工审核**：采纳
- **遗留问题**：契约缺类别 CRUD、预算写入、账单作废；M4 预算提醒未开始

### LOG-Z_Wen-20261118-04

- **时间**：2026-11-18 17:00（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-query-api` / #10（按 review 修复并 rebase）
- **任务**：修复查询接口的 P1/P2；在 #9 合入 main 后 rebase，丢弃重复的导入提交
- **关键提示词**：reviewer 指出 `userId` 可越权读他人数据、merge-base 过时、`topCategory` 语义待定、契约 §4 用例缺失
- **代理做了什么**：
  - `git rebase --onto main b008046`：丢弃与 #9 重复的导入提交 `b008046`；冲突 `app.ts`、`config/index.ts`、`Z_Wen.md` 均保留 #9 的 Bearer 鉴权与 `demoUserId` 实现
  - `routes.ts`：读接口统一取 `app.config.demoUserId`，不接受 `userId` 查询参数；入站 `userId` 不一致整批 `INVALID_BATCH`
  - `stats.ts`：`dimension=day` 用真实日历校验（`2026-02-31` → 422）；`topCategory` 按当前方向取最高，`direction=all` 时取支出侧，ratio 用同方向分母
  - 错误码分层：分页 / 筛选 / 游标非法改用 `INVALID_QUERY_PARAM`；dimension 与参数不匹配保留 `INVALID_DIMENSION_PARAM`
  - `categories.test`：预设类别断言更新为 12 个（income 4 个）
  - 新增 `query-extra.test.ts`（9 例）：混合收支 ratio、income topCategory、空月份 isEmpty、userId 参数不改变结果、非法日期、同日游标翻页、非法 cursor、limit 越界
- **决策**：`topCategory` 语义定为「当前方向最高类别，all 时支出侧」；查询参数类错误统一 `INVALID_QUERY_PARAM`，维度与参数不匹配才用 `INVALID_DIMENSION_PARAM`
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 15 文件 **82 例**；frontend 31 例；`git diff --check` 无输出
- **人工审核**：Request changes → 已修改，待 rebase 后复审
- **遗留问题**：PR 描述与标题需同步；前端 `StatsView` 切 day/month/year 时未传对应参数，需前端配套

### LOG-Z_Wen-20261118-10

- **时间**：2026-11-18 20:20（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-query-api` / #10（采用 reviewer 的 rebase 结果）
- **任务**：按 reviewer 提供的 `fix/pr10-rebase` 更新分支，并补回该版本缺少的清理与断言
- **关键提示词**：reviewer 已完成 rebase，要求 `git push --force-with-lease origin FETCH_HEAD:feat/m2-query-api`
- **代理做了什么**：
  - 采纳 `upstream/fix/pr10-rebase`（`f3ae641`）作为分支基线，强制推送到复刻
  - 补回 `repository.ensureUser` 删除（该版本仍保留死代码）
  - 补回 `categories.test` 的 ID 12「贷款」断言
  - 补回 `query-extra.test` 对 `error.code === INVALID_QUERY_PARAM` 的断言
- **决策**：以 reviewer 的 rebase 结果为准，差异以单个追加提交补齐，不重写其提交
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 15 文件 **82 例**；`git diff --check` 无输出
- **人工审核**：待复审
- **遗留问题**：PR 描述与标题需同步为 82 例、10 文件（实现文件）

### LOG-Z_Wen-20261118-11

- **时间**：2026-11-18 20:45（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / 退款中性记录
- **任务**：#10 合并后把退款分支 rebase 到最新基线，契约升 v1.3 并解决冲突
- **关键提示词**：用户确认 #10 已合并；reviewer 要求退款分支最后处理
- **代理做了什么**：
  - rebase 到本地 `feat/m2-query-api`（`21df5c0`，内容等于 main + #10），丢弃旧的导入/查询提交
  - 契约升 **v1.3**：保留 main 的 v1.2 内容，叠加退款中性记录；删除 `REFUND_NOT_SUPPORTED`，新增 4 个反馈码；§3 与 §4 口径同步
  - `intake.ts`：中性记录写入包进事务；`saveIntake` 改存完整 feedback；duplicate 返回补 `matchedTransactionId`
  - `repository.ts`：同时保留 `findTransactionByIdempotencyKey` 与 `getTransactionById`
  - 日志冲突按时间排序，双方条目全留
  - GLOSSARY：退款/中性记录口径更新
- **决策**：中性记录保留 `status=confirmed`，用 `entry_type` 排除统计；契约版本 v1.3
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 15 文件 **86 例**；`git diff --check` 无输出
- **人工审核**：待开 PR 复审
- **遗留问题**：前端 `contract.ts` 的反馈码需同步（移除 `REFUND_NOT_SUPPORTED`、新增 4 码）；前端无 `entryType` 显示

### LOG-Z_Wen-20261118-12

- **时间**：2026-11-18 20:55（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / 退款中性记录
- **任务**：把契约 v1.3 的冻结依据指向新建的 contract-change issue #16
- **关键提示词**：用户创建了 issue #16，要求补进契约
- **代理做了什么**：
  - 契约头部 `冻结依据` 由 `#12` 改为 `#16`
  - 本日志条目
- **决策**：v1.3 单独引用 #16，不复用 v1.2 的 #12
- **验证**：`git diff --check` 无输出；仅文档变更
- **人工审核**：待开 PR 复审
- **遗留问题**：无

### LOG-Z_Wen-20261118-13

- **时间**：2026-11-18 21:50（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17（复审修复）
- **任务**：修复退款 PR 的 2 个 P1 与若干 P2 口径问题
- **关键提示词**：reviewer 指出日志残留冲突标记、未匹配仍写 `matchedTransactionId`、summary 口径、entryType 取值、退款默认方向与追问码等
- **代理做了什么**：
  - 删除 `Z_Wen.md` 残留 `### LOG-Z_Wen-20261118-14

- **时间**：2026-11-18 23:15（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17（第三轮复审修复）
- **任务**：修复匹配方向、time_source、追问轮次共享与 isEmpty 口径
- **关键提示词**：reviewer 指出还款匹配后被打成 income、未来时间兜底仍写 explicit、退款可能从未被问原单、只有中性记录的月份 isEmpty=true
- **代理做了什么**：
  - 中性记录方向统一由 kind 决定（退款 income / 还款 expense），不再取原账单方向；directionSource 记 category
  - 	imeSource/chatAt 从 processRecord 传入 insertNeutral，未来时间兜底也写 chat_time
  - 追问改为按「是否问过原账单」判断（读 existing.feedback），不再按轮次
  - stats.isEmpty 改为依据区间内是否有任何记录（含中性），summary.count 仍只算 normal
  - summary 增加 entryType 交集条件：entryType=refund 时 count=0
  - 契约 §2.2 补 isEmpty 口径、§2.3 措辞放宽、§5.1 升 v1.3 并补退款语义
  - 删除过期文档 docs/handover-m2-contract-and-user.md
  - 测试：新增还款端到端、entryType=refund、entryType 非法值、中性记录 duplicate 回放
- **决策**：中性记录方向只看类型；isEmpty 看「有无记录」而非「有无收支」
- **验证**：	ypecheck / lint / 	est 全绿，backend 15 文件 **91 例**；git diff --check 无输出
- **人工审核**：待复审
- **遗留问题**：前端同步由 #18 跟踪；退款金额超过原单的告警与中性记录唯一冲突自愈未做（P3）

### LOG-Z_Wen-20261119-01

- **时间**：2026-11-19 12:05（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17（第四轮复审修复）
- **任务**：修复 isEmpty 忽略筛选的回归，并订正契约与清理死代码
- **关键提示词**：reviewer 指出 hasAnyRecord 未带 direction/categoryIds 筛选；契约反馈码数量写错；isRefund 无调用方
- **代理做了什么**：
  - stats.ts：hasAnyRecord 带上 direction / categoryIds 条件（仍不含 entry_type），补「只有中性记录」与「direction 筛选无匹配」两条用例
  - 契约 §5.1 反馈码数量改为 5 并列出；§1.5 补中性记录方向与 direction_source 口径
  - 删除 intent.ts 中无生产调用的 isRefund 及测试引用
  - 新增「中性记录未来时间次轮回退聊天时间」用例，断言 	ime_source / chat_at
- **决策**：isEmpty 跟随筛选条件，但中性记录仍算「有记录」
- **验证**：	ypecheck / lint / 	est 全绿，backend 15 文件 **94 例**；git diff --check 无输出
- **人工审核**：待复审
- **遗留问题**：退款金额超原单告警、中性记录唯一冲突自愈未实现，需另开 issue

### LOG-Z_Wen-20261119-02

- **时间**：2026-11-19 12:15（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17
- **任务**：按用户决定实现「只支持全额退款」的金额口径
- **关键提示词**：「只支持全额退款；退款大于原账单提示请核对退款金额；退款小于原账单计入收入」
- **代理做了什么**：
  - 退款金额等于原单 → 中性记录（不变）
  - 退款金额小于原单 → 按收入入账（entry_type='normal'、direction=income、类别「其他收入」），带 PARTIAL_REFUND_AS_INCOME warning
  - 退款金额大于原单 → 仍记中性，带 REFUND_EXCEEDS_ORIGINAL warning
  - insertNeutral 增加 entryType 参数，支持部分退款走 normal
  - 契约：§1.5 增 2 个反馈码、§3 口径、§4 用例、§5.1 数量改 7
  - 测试：部分退款计入收入、超额退款中性并提示
- **决策**：部分退款不再引导作废原单，直接以收入与原支出相抵，统计结果正确
- **验证**：	ypecheck / lint / 	est 全绿，backend 15 文件 **96 例**；git diff --check 无输出
- **人工审核**：待复审
- **遗留问题**：新增 2 个反馈码需在 contract-change issue 登记（#16 或新开）

### LOG-Z_Wen-20261119-03

- **时间**：2026-11-19 12:25（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17
- **任务**：按用户决定把「退款大于原账单」改为不入库
- **关键提示词**：「退款>原账单，不能入库」
- **代理做了什么**：
  - handleSpecialEntry：退款/还款金额大于原账单时返回 pending_followup + blocking REFUND_EXCEEDS_ORIGINAL，不写账单；
  - 重发仍超则按轮次转 
ejected；
  - 契约 §1.5 严重度改 blocking、§3 口径与 §4 用例同步；
  - 测试改为「首轮 pending、次轮 pending、第三次 rejected，账单数不变」。
- **决策**：超额退款一律不入库，避免污染收支
- **验证**：	ypecheck / lint / 	est 全绿，backend 15 文件 **96 例**；git diff --check 无输出
- **人工审核**：待复审
- **遗留问题**：7 个反馈码需在 contract-change issue 登记

### LOG-Z_Wen-20261119-04

- **时间**：2026-11-19 15:55（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17
- **任务**：按用户新政策重做退款/还款金额口径（契约 v1.4）
- **关键提示词**：「无论金额是否相同，匹配原账单后均可入库；大于原账单作废原单并把多余部分定为收入/支出；小于原账单修改原账单金额并入库」
- **代理做了什么**：
  - 匹配成功后统一入库中性记录；
  - 金额相等：作废原单；
  - 金额小于原单：把原单金额改为剩余金额（ORIGINAL_AMOUNT_ADJUSTED）；
  - 金额大于原单：作废原单，超出部分按收入（退款）/支出（还款）入账（REFUND_EXCESS_AS_INCOME / REPAYMENT_EXCESS_AS_EXPENSE）；
  - 原单作废/改额与两条记录同事务；
  - 契约升 **v1.4**，移除 REFUND_EXCEEDS_ORIGINAL、PARTIAL_REFUND_AS_INCOME，新增 3 个码；
  - 测试：等额退款/部分退款/超额退款/等额还款/超额还款/部分退款重发
- **决策**：不再拒绝超额退款；用「作废 + 超出部分入账」保证统计净额正确
- **验证**：	ypecheck / lint / 	est 全绿，backend 15 文件 **98 例**；git diff --check 无输出
- **人工审核**：待复审
- **遗留问题**：v1.4 属语义变更，需新开 contract-change issue 或更新 #16

### LOG-Z_Wen-20261119-05

- **时间**：2026-11-19 16:05（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17
- **任务**：契约 v1.4 的冻结依据改为新开的 contract-change issue #21
- **关键提示词**：用户创建 #21，要求补进契约
- **代理做了什么**：
  - 契约头部 冻结依据 改为 #21，并注明 #16 为 v1.3 基线
  - 本日志条目
- **决策**：v1.3 与 v1.4 分别引用 #16 / #21
- **验证**：git diff --check 无输出；仅文档变更
- **人工审核**：待复审
- **遗留问题**：无

### LOG-Z_Wen-20261119-06

- **时间**：2026-11-19 16:40（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-categories-crud` / 待建
- **任务**：实现契约 §2.7 类别管理（创建 / 修改 / 删除 / 迁移）
- **关键提示词**：用户要求开始 M2 剩余部分，等 #17 合并后再 rebase
- **代理做了什么**：
  - 新增 `modules/ledger/categories.ts`：创建、更新、删除、引用计数、reassign 事务
  - `routes.ts` 注册 4 个路由；错误码复用 §2.6 已登记项
  - 规则：同 kind 重名 409；预设删除 403；删除有引用 409 + counts（含 void 账单）；reassign 校验目标存在/启用/方向/预算冲突，单事务迁移账单、预算、规则
  - 新增 `categories-crud.test.ts` 11 例
- **决策**：reassign 规则冲突保留目标并合并 hit_count；预算冲突显式 409 不静默合并
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 16 文件 **93 例**
- **人工审核**：待开 PR
- **遗留问题**：等 #17 合并后 rebase；账单纠错（§2.9）未开始

### LOG-Z_Wen-20261119-07

- **时间**：2026-11-19 17:05（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-refund-neutral3` / #17
- **任务**：按第五轮复审修契约文案与 P3 项
- **关键提示词**：reviewer 指出 `REFUND_RECORDED_NEUTRAL` / `REPAYMENT_RECORDED_NEUTRAL` 话术与「已自动作废」不一致；P3 提到日志转义缺字
- **代理做了什么**：
  - 契约：两个反馈码话术改为「原账单已自动作废」；§2.3 明确 isEmpty 跟随筛选、filter 示例补 entryType；§3 说明超额产生两条记录；GLOSSARY 改为「自动作废或调整金额」
  - 代码：删除 `matched.direction` 未使用字段；修正 `repository.ts` 注释与函数同行
  - 测试：补部分还款、作废原单不可匹配、跨用户不可匹配、entryType=repayment，共 102 例
  - 日志：本条更正历史条目中因终端转义丢失的字母（实际命令为 `typecheck` / `test`，字段为 `timeSource`），并补文件末尾换行
- **决策**：不改写已提交日志条目，以本条目说明
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 15 文件 **102 例**
- **人工审核**：待复审
- **遗留问题**：PR 描述 diff 数字需按实际更新；#18 需补 v1.4 清单；#21 需勾选受影响方
### LOG-Z_Wen-20261119-08

- **时间**：2026-11-19 21:00（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-transaction-edit` / 待建
- **任务**：实现契约 §2.9 账单纠错（PATCH / void）
- **关键提示词**：用户要求 B+C 并行：C 先做账单纠错
- **代理做了什么**：
  - 新增 `transaction-edit.ts`：修改金额/类别/商户/时间、写学习规则、软作废
  - `routes.ts` 注册 PATCH / void 两个路由
  - 新增错误码 `TRANSACTION_NOT_FOUND` 并登记契约 §2.6
  - 规则：作废账单不可改；金额正整数；类别不存在 404；改类别翻转 direction；void 幂等
  - 新增 `transaction-edit.test.ts` 10 例
- **决策**：`void` 用 `status='void'` 软删除，统计与预算靠 `status='confirmed'` 排除
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 16 文件 **92 例**
- **人工审核**：待开 PR
- **遗留问题**：等 #17 合并后开 PR；契约新增 `TRANSACTION_NOT_FOUND` 需在 issue 登记

### LOG-Z_Wen-20261119-09

- **时间**：2026-11-19 21:10（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-loan-interest-a` / 待建
- **任务**：v1.5 PR-A——迁移 003、预设类别 13、契约 v1.5
- **关键提示词**：用户要求 B+C 并行；PR-A 基于 #17 head `64e58c9` 堆叠
- **代理做了什么**：
  - `003_loan_interest.sql`：`transactions.settled_at`；自定义 13 整体迁到 `MAX(id)+1`，`defer_foreign_keys` 保证子表引用可更新；插入预设 13
  - `seed/categories.ts`：新增 ID 13「贷款利息」，自定义从 14 起
  - 契约：升 v1.5（引用 #23），补 `repaymentPart`、3 个新反馈码、类别 13、`settledAt`、v1.5 变更说明
  - GLOSSARY：贷款利息、已结清
  - 测试：db/categories 计数改 13/9，classifier 自定义类别改 14，新增「旧库自定义 13 迁移」用例
- **决策**：不用 `status='settled'`，用 `settled_at`，避免破坏 `status='confirmed'` 查询
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 16 文件 **103 例**
- **人工审核**：待开 PR
- **遗留问题**：PR-B（纯利息旁路）与 PR-C（1D/2C）未做；等 #17 合并后 rebase

### LOG-Z_Wen-20261119-10

- **时间**：2026-11-19 22:50（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-loan-interest-a` / 待建
- **任务**：按 #22/#23 定稿更新 PR-A
- **关键提示词**：reviewer 要求补 principal_cents、同名迁移、关键词、契约 v1.5 定稿
- **代理做了什么**：
  - 迁移 003 增加 `principal_cents`；同名自定义「贷款利息」先重命名再迁 ID
  - seed 类别 13 关键词补 `还利息 / 付利息 / 还息`
  - 契约：补 `principalCents` / `interestCents`、`interestTransactionId`、`ORIGINAL_ALREADY_SETTLED`；§3 写死 diff 公式、利息不参与结算、本金超额拒收、现金流口径；§5.1 更新
  - 迁移测试：补同名自定义用例与 legacy `principal_cents` 断言
- **决策**：本金超额直接 `INVALID_BATCH`，不做截断；利息不参与 outstanding
- **验证**：`typecheck` / `lint` / `test` 全绿，backend 16 文件 **104 例**
- **人工审核**：待开 PR
- **遗留问题**：PR-B / PR-C 未做；等 #17 合并后 rebase

### LOG-Z_Wen-20261120-01

- **时间**：2026-11-20 00:20（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-loan-interest-a` / #27
- **任务**：修复 PR #27 的 CI 失败（前端反馈码未同步 v1.5）
- **关键提示词**：PR #27 verify job 失败，本地复现为 frontend `verify2` / `bugtest` 反馈码集合不一致
- **代理做了什么**：
  - `packages/capture-flow/src/feedback.ts` 补 v1.5 的 4 个码：`ORIGINAL_TRANSACTION_AGED`、`PARTIAL_REPAYMENT_RECORDED`、`AMBIGUOUS_LOAN_PAYMENT`、`ORIGINAL_ALREADY_SETTLED`
  - 新增话术条目，供前端与确认流程复用
- **决策**：这是契约 v1.5 的最小跨模块同步，归入 #18 的剩余前端工作；已在 PR 描述中 @ 前端负责人
- **验证**：`pnpm -r typecheck` / `lint` / `test` / `build` 全绿（frontend 73 例、backend 187 例）
- **人工审核**：待 CI 重跑
- **遗留问题**：前端类别 13 / mock / `settledAt` 等仍在 #18

### LOG-Z_Wen-20261120-02

- **时间**：2026-11-20 14:00（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-loan-interest-a` / #27
- **任务**：按 #24 代码级 Review 补齐 PR-A
- **关键提示词**：reviewer 要求迁移补 CHECK/索引、类别 13 颜色与 seed 一致、前端类别 13 同步、开上游 PR
- **代理做了什么**：
  - 迁移 003 增加 `principal_cents CHECK`、`idx_tx_matched_entry` 索引；
  - 类别 13 颜色统一为 `#14B8A6`（seed、契约、前端 mock）；
  - 前端 `verify2` 色值数组与类别数量改为 13；
  - 契约 §2.2 补 `netCents` 口径说明；
  - 已 rebase 到 main `76bcf40`，并修复 v1.5 反馈码前端测试
- **决策**：沿用现有迁移实现（defer_foreign_keys + 改 id），只补约束与索引，不改成复制行方案
- **验证**：`pnpm -r typecheck / lint / test / build` 全绿（frontend 73 例、backend 187 例）
- **人工审核**：待开 PR 并重跑 CI
- **遗留问题**：PR-B / PR-C 未做

### LOG-Z_Wen-20261120-03

- **时间**：2026-11-20 14:30（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-loan-interest-a` / PR-A（新 fork）
- **任务**：按 #27 Review 修复迁移与契约
- **关键提示词**：reviewer 指出迁移类别 13 关键词少 3 个、同名自定义在任意 id 仍会阻塞预设 13、契约多处仍是 v1.4 口径
- **代理做了什么**：
  - 迁移 003 关键词改为 9 个；同名自定义重命名改为与 id 无关（所有 is_preset=0 expense 同名行）
  - 迁移测试：断言类别 13 关键词含 `还利息/付利息/还息`；新增「同名自定义 id=20 + 交易/预算/规则引用」用例
  - 契约：`ORIGINAL_NOT_FOUND` 去掉 30 天；`ORIGINAL_AMOUNT_ADJUSTED` 限定退款；`REPAYMENT_EXCESS_AS_EXPENSE` 标 deprecated；补 §1.3 拆分校验、§2.9 void 规则、判断顺序；删除 v1.5 预告
- **决策**：迁移继续用 `defer_foreign_keys` + 改 id，不改成复制行；同名重命名覆盖任意 id
- **验证**：backend 23 文件 **187 例**通过；`git diff --check` 无输出
- **人工审核**：待新 PR 复审
- **遗留问题**：PR-B / PR-C 未做

### LOG-Z_Wen-20261120-04

- **时间**：2026-11-20 14:35（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-categories-crud` / #25
- **任务**：按 #25 Review 收紧预设类别权限
- **关键提示词**：reviewer 指出预设类别可被 PATCH 改名/颜色/关键词，违反契约「只能停用」
- **代理做了什么**：
  - `updateCategory`：预设类别仅允许 `isActive`，其他字段传入返回 `403 CATEGORY_PRESET_PROTECTED`
  - `icon` 改为类型校验，非字符串返回 422
  - 测试：预设改名/改色 403、停用 200、icon 对象 422
- **决策**：按契约收紧，不允许编辑预设
- **验证**：backend 23 文件 **198 例**通过
- **人工审核**：待新 PR 复审
- **遗留问题**：等 #27 合并后把自定义 ID 断言改为 14

### LOG-Z_Wen-20261120-05

- **时间**：2026-11-20 14:45（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-transaction-edit` / #26
- **任务**：按 #26 Review 收口中性记录与字段重置
- **关键提示词**：reviewer 指出中性退款/还款可被 PATCH/void、无条件重置 time_source、金额缺安全整数上界
- **代理做了什么**：
  - `findTransaction` 读取 `entry_type`；PATCH / void 对 `entry_type != 'normal'` 返回 422（`field: entryType`）
  - UPDATE 改为按传入字段动态拼 SET：只改金额/商户不再重置 `time_source` / `chat_at` / `direction_source`
  - 改类别时 `category_source='manual'`
  - `amountCents` 改用 `Number.isSafeInteger`
  - 新增 4 个测试：中性记录拒改/拒作废、只改金额保留 chat_time、1e20 拒绝、category_source manual
- **决策**：中性记录的撤销留给 PR-C 的专门接口；本 PR 只做「禁止直接编辑」
- **验证**：backend 23 文件 **199 例**通过，lint / diff check 通过
- **人工审核**：待新 PR 复审
- **遗留问题**：`TRANSACTION_NOT_FOUND` 的 contract-change issue 需补；void 重算 `settled_at` / `#interest` 在 PR-C

### LOG-Z_Wen-20261122-01

- **时间**：2026-11-22 16:45（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-loan-interest-a` / #32
- **任务**：补齐 #32 的 §2.9 过渡口径与迁移后缀边界，消除与 #33 的合并阻塞
- **关键提示词**：用户「把#32补完整」；reviewer 指出 §2.9 要求「作废中性 repayment 必须重算」与 #33「PR-C 承载」冲突，且迁移只覆盖到 `(旧4)`
- **代理做了什么**：
  - 契约 §2.9 改为：中性记录 PATCH 返回 `422 INVALID_QUERY_PARAM`（`field: entryType`）；中性 `repayment` 的 void 在 PR-C 前同样返回 `422`（`field: entryType`），PR-C 后重算 `settled_at` 并作废 `${idempotencyKey}#interest`
  - 补「先判 `entry_type`、再判 `status`，同时命中返回 `entryType`」的校验顺序
  - 迁移 003 用递归 CTE + 临时表动态选择 `(旧)`、`(旧2)`……首个空闲后缀，替换四段固定 `UPDATE`；候选上限 1000
  - 迁移测试新增「`(旧)` 到 `(旧4)` 全被占用 → 自动改用 `(旧5)`」
- **决策**：采用「PR-C 前 422、PR-C 后重算」的过渡口径，既保留 PR-A 已定的最终行为，又不与 #33 当前实现互斥；动态后缀避免固定数量上限导致迁移回滚；未改动 #31/#33 分支
- **验证**：backend `typecheck` / `lint` 通过；`test` 23 文件 **193 例**通过（迁移 8 例）；`git diff --check` 无输出
- **人工审核**：待 #32 复审
- **遗留问题**：#33 rebase 时需同步 §2.9 与 PATCH 顺序并补测试；#31 等 #32 合并后改测试标题/PR 描述并补 P3 用例

### LOG-Z_Wen-20261122-02

- **时间**：2026-11-22 16:45（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 / `feat/m2-transaction-edit` / #33
- **任务**：先补 #33 的 P3 校验顺序与回归用例，暂不 rebase
- **关键提示词**：用户问「#33要不要先补完」；结论是代码级 P3 可以先补，等 #32 合并后再统一 rebase
- **代理做了什么**：
  - `patchTransaction` 改为先判 `entry_type`、再判 `status`，中性且已作废的 PATCH 返回 `field: entryType`
  - 新增用例「中性且已作废的记录 PATCH 仍优先返回 entryType」
  - 未改契约 §2.9，未 rebase，未处理 `routes.ts` 冲突
- **决策**：只补与分支基线无关的代码顺序和测试；契约同步、`routes.ts` 冲突留到 #32 合并后的 rebase，避免重复解决冲突
- **验证**：backend `typecheck` / `lint` 通过；`test` 23 文件 **205 例**通过（transaction-edit 20 例）
- **人工审核**：待 #33 复审
- **遗留问题**：#32 合并后 rebase #33，同步 §2.9 过渡口径，修正 #34 章节与 PR 描述，再补契约相关测试

### LOG-Z_Wen-20261123-01

- **时间**：2026-11-23 16:55（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M4 / `feat/m4-budgets` / #49（关联 #50）
- **任务**：实现 M4 预算读写、level 计算与超支告警，并接入前端预算 CRUD
- **关键提示词**：reviewer hf.md 明确「按本文件直接开工」；M4 后端 + 前端三路径归本组，预算动态聚合、不新增 spent 列、预算 API 不用 409
- **代理做了什么**：
  - `backend/src/modules/budget/{types,repository,service,routes,index}.ts`：GET/PUT/DELETE、月/scope/category/金额/阈值校验、动态 spent、level、告警写入与重算函数
  - `backend/src/app.ts` 注册预算路由
  - 契约 §2.5/§2.8 补 `alertThresholds`、category 形状、只算 expense+normal+confirmed、无 409
  - 前端 `BudgetView.vue`/`BudgetForm.vue`/`api/index.ts`/`types/contract.ts`/`mock/{data,db,budget,store}.ts` 支持预算 CRUD 与动态 mock
  - 测试 `backend/test/m4/{budgets,alerts}.test.ts` 32 例；更新 `frontend/bugtest.test.ts` 预算字段断言
- **决策**：按 reviewer hf.md 的 B 方案；新模块独立，不改 `ledger/`；动态聚合、不新增迁移；空阈值允许、缺省 [80,100]；告警只增不回收，删除预算级联；#38 跨模块重算留独立 PR
- **验证**：`pnpm -r typecheck` 全绿；`pnpm -r test` backend 33 文件 339 例、frontend 13 文件 75 例全通过；`pnpm lint` 通过；`git diff --check` 无输出
- **人工审核**：待 PR #49 复审
- **遗留问题**：`frontend/src/types/contract.ts` 257 行（按测试统计）仍超 200 行技术债；#38 待 #36/#37/#39/#42 关闭后接入 `recalcBudgetForTransaction`；M4 前端仅改授权三路径

### LOG-Z_Wen-20261123-02

- **时间**：2026-11-23 17:30（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M4 / `feat/m4-budgets` / #51
- **任务**：按 reviewer 第二次回复 `REPLY_Z_Wen_20261123_02.md` 处理 P1（空阈值契约口径）与 P2（日志/PR 描述文件范围）
- **关键提示词**：P1 空数组二选一；P2 日志与 PR 描述列全实际改动文件
- **代理做了什么**：
  - 契约 §2.5 / §2.8 明确「空数组表示关闭该预算的提醒」
  - `backend/test/m4/alerts.test.ts` 增加「空阈值不写告警」用例
  - 追加本条日志，更正 `LOG-Z_Wen-20261123-01` 中「前端仅改授权三路径」的不准确表述
  - 更新 PR #51 描述，列全前端实际改动并写明阶段限制
- **决策**：采纳 P1 方案 A，允许空数组，语义为关闭提醒；前端实际还改 `frontend/src/components/BudgetForm.vue`、`frontend/src/types/contract.ts`、`frontend/bugtest.test.ts`，均属预算功能必要改动
- **验证**：backend `typecheck` / `lint` 通过；`pnpm -r test` backend 33 文件 **340 例**、frontend 13 文件 75 例全通过；PR #51 CI 以 GitHub 为准
- **人工审核**：待 Tarnishedtaffy 复审
- **遗留问题**：#50 在 #51 合并后关闭；#38 等 #36/#37/#39/#42 关闭后单独开 `fix/m2-budget-recalc`

### LOG-Z_Wen-20261123-03

- **时间**：2026-11-23 21:50（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 + M4 / `fix/m2-budget-recalc` / #38
- **任务**：补齐预算告警在 M2 全部写路径上的重算，完成 #38
- **关键提示词**：用户「完成#38」；#38 要求覆盖导入、PATCH、void、类别 reassign
- **代理做了什么**：
  - `backend/src/modules/budget/service.ts` 新增 `recalcBudgetsForMonthAll`（整月全部预算）与 `recalcBudgetsForCategory`（按目标类别涉及月份）
  - `backend/src/modules/ledger/routes.ts`：导入成功后按 confirmed 记录的 `occurredAt` 月份逐月调用整月重算；类别 reassign 成功后调用类别重算
  - `backend/src/modules/ledger/transaction-edit.ts`：PATCH 按旧/新日期与旧/新类别调用 `recalcBudgetForTransaction`；void 在作废事务内重算
  - 新增 `backend/test/m4/budget-recalc.test.ts` 7 例：导入跨 80/100、PATCH 金额、PATCH 类别、跨 kind、改月份、void、reassign
- **决策**：导入按整月全部预算重算，避免只按 `RecordResult` 类别漏掉退款/还款中性记录或利息记录；PATCH 同时照顾旧、新月份与类别；reassign 在事务提交后按目标类别重算；不改表、不改契约
- **验证**：`pnpm -r typecheck` 全绿；`pnpm -r test` backend 34 文件 **352 例**、frontend 14 文件 **78 例**全通过；`pnpm -r lint` 通过；`git diff --check` 无输出
- **人工审核**：待 PR 复审
- **遗留问题**：无

### LOG-Z_Wen-20261124-01

- **时间**：2026-11-24 18:55（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2 + M4 / `fix/m2-budget-recalc` / #54
- **任务**：处理 PR #54 的新 review：补还款+利息导入用例；确认 PR 模板与 `Closes #38` 已填写
- **关键提示词**：reviewer 结论「代码正确，合并前请补 PR 模板」；可选建议补还款+利息导入用例
- **代理做了什么**：
  - `backend/test/m4/budget-recalc.test.ts` 新增「导入还款与利息后只把利息计入支出预算」用例，验证混合还款的本金中性记录不计支出、利息类别 13 计入预算并触发 80/100 告警
  - 复核 PR #54 正文已含「改动说明 / 模块与影响范围 / 验证 / AI 辅助记录 / 安全自查」五节和 `Closes #38`，重新 PUT 正文以排除页面缓存
  - 在 PR #54 回复 reviewer，说明分支实际为 `fix/m2-budget-recalc`、正文已填写，并说明 README 账号名与 GitHub 账号不一致属团队命名问题，未擅自改共享 README/日志文件名
- **决策**：采纳可选测试建议；模板与 `Closes #38` 已在正文，不重复改代码；账号命名不在本 PR 范围
- **验证**：`pnpm -r typecheck` 全绿；`pnpm -r test` backend 34 文件 **353 例**、frontend 14 文件 **78 例**全通过；`pnpm -r lint` 通过；`git diff --check` 无输出
- **人工审核**：待 Tarnishedtaffy 复审
- **遗留问题**：PR #54 合并后 #38 自动关闭

### LOG-Z_Wen-20261204-01

- **时间**：2026-12-04 23:20（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2（月度收支异常审计）/ `feat/m2-audit-monthly` / 待开（Closes #108，契约 v1.13 §2.15）
- **任务**：按 issue #108 与 mianyoubiaoqing 确认的规则，实现类别级月度收支异常审计后端接口与统计页卡片
- **关键提示词**：用户发 #108 链接；#108 待确认三项（newIncomeCategories、阈值默认、路径）由 reviewer 与异常规则负责人确认后进入实现
- **代理做了什么**：
  - 新增 `backend/src/config/audit.ts`（7 个 `AUDIT_*` 环境变量、范围校验、默认值、`loadAuditConfig`）并接入 `config/index.ts` 与 `app.ts`
  - 新增 `backend/src/modules/audit/{types,repository,service,routes,index}.ts`：`GET /api/audit/monthly?month=YYYY-MM`；基线取审计月前最近 N 个有账目的完整自然月；类别 × 方向比较中位数，支出看突增、收入看缺口，新增类别单独标记；非 ok 状态不返回中位数/差额/百分比
  - 新增 `backend/test/m2/audit-monthly.test.ts` 11 例：正常月份（11 条断言）、insufficient_history、empty_month、非法/未来月份 422、默认上个月、阈值覆盖回显、401、用户隔离、偶数月中位数四舍五入
  - 契约升 v1.13：新增 §2.15.1–2.15.8（端点、请求、响应示例、字段语义、计算口径、环境变量、错误、兼容性），§5 记录 v1.13；`.env.example` 与 README 同步 7 个 `AUDIT_*` 变量；GLOSSARY 新增「9. 异常审计」术语
  - 前端新增 `api/audit.ts`、`mock/audit.ts`（与后端同口径的 mock 计算）、`mock/history.ts`（2026-08/09/10 基线历史，仅审计内部合并，不污染共享 store）、`components/StatsAuditCard.vue`（月份切换、insufficient_history/empty_month 空态、支出两列与新增收入、401 唤起登录），`StatsView.vue` 接入；`test-support/app-renderer.ts` 补 mock 分支
  - 新增 `frontend/app-audit.test.ts` 3 例（mock 计算、边界状态、卡片渲染与切月重取）
- **决策**：审计月必须是已结束的完整自然月；基线月只取「有有效账目」的月份；中位数缺月按 0；百分比 = 差额 / 中位数（保留 1 位小数，新类别返回 null）；阈值全部走环境变量并在响应 `thresholds` 回显；本功能只读聚合，不写 `transactions.anomaly_flag`（单笔异常另起变更）
- **验证**：`pnpm -r typecheck` 全绿；`pnpm -r lint` exit 0；`pnpm -r test` backend 41 文件 **414 例**、frontend 32 文件 **172 例**全通过；`VITE_USE_MOCK=false pnpm --filter frontend build` 通过（189 modules，js 307.48 kB / css 93.13 kB）；`git diff --check` 无输出
- **人工审核**：待 Tarnishedtaffy 复审（PR 待开）
- **遗留问题**：单笔异常与 `anomaly_flag` 写入不在本 PR；M3 对话工具接入待后续；真实 QQ/微信群通知不涉及

### LOG-Z_Wen-20261205-01

- **时间**：2026-12-05 11:10（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2（月度收支异常审计）/ `feat/m2-audit-monthly` / #111
- **任务**：处理 PR #111 review 6200035885：2 项 P2、3 项 P3 与日志/账号流程确认
- **关键提示词**：reviewer 结论「实现与契约基本一致，CI 通过；有 2 项 P2 建议修复」
- **代理做了什么**：
  - `backend/src/config/audit.ts`：`readInt` 由 `Number.parseInt` 改为「`/^\d+$/` 纯十进制 + `Number` + 范围校验」，`3abc`/`3.5`/`0x10` 等非法值在启动期报错，与 README/§2.15.6 承诺一致
  - `backend/src/modules/audit/routes.ts`：`firstValue` 换成 `readMonth`，`month` 为重复参数、空串或非字符串时返回 `422 INVALID_QUERY_PARAM`（field=month），不再静默回落默认月；契约 §2.15.2 同步写明
  - `frontend/src/components/StatsAuditCard.vue`：汇总行新增 `summaryPercent`，`deltaPercent=null` 显示「—」，仅类别 finding 保留「新增类别」；标题由「上月收支异常」改为「月度收支异常」
  - 测试：后端 `audit-monthly.test.ts` 由 11 例增至 **14 例**（新增配置非法值启动报错、合法值首尾空格、month 重复/空串 422）；前端 `app-audit.test.ts` 由 3 例增至 **4 例**（新增汇报基线为 0 显示「—」、标题断言更新）
- **决策**：拒绝十六进制/小数/带后缀的环境变量，比 `Number.isInteger` 更严格；`month` 出现即必须合法（契约写明 422 而非回落）；汇总与 finding 的「新增类别」语义分开；P3 的 `substr(occurred_date,1,7)` 索引问题记录为遗留（当前单用户演示数据量小），不改查询形状
- **流程确认**：PR #111 的推送账号 `ONFAIL` 是 Z_Wen 的代理 GitHub 账号，日志继续按分工写 `docs/agent-logs/Z_Wen.md`（与历史条目一致）；上一条日志中「PR 待开」已由本条目更正为 PR #111
- **验证**：`pnpm -r typecheck` 全绿；`pnpm -r lint` exit 0；`pnpm -r test` backend 41 文件 **417 例**、frontend 32 文件 **173 例**全通过；`VITE_USE_MOCK=false pnpm --filter frontend build` 通过（js 307.52 kB / css 93.13 kB）；`git diff --check` 无输出
- **人工审核**：请 Tarnishedtaffy 复审
- **遗留问题**：P3 索引优化、单笔异常与 `anomaly_flag` 写入、M3 对话工具接入

### LOG-Z_Wen-20261206-03

- **时间**：2026-12-06 15:20（+08:00）
- **工具/模型**：DeepSeek Harness / deepseek-flash
- **模块 / 分支 / PR**：M2（负债类别 v1.17）/ `feat/m2-liability` / #167
- **任务**：处理 PR #167 静态评审的 1 个 P0、3 个 P1、1 个 P2
- **关键提示词**：reviewer「当前不能合并：迁移链路有 1 个 P0 和 1 个 P1，类别/分类有 2 个 P1，另有 1 个 P2 文档问题」
- **代理做了什么**：
  - P0：`008_liability.sql` 的历史还款归类由类别 15 改为 **17**（本金还款），并修正 14/15 旧注释为 16/17；新增旧库升级测试（含未匹配 repayment）断言还款落到 17、外键检查为空、版本推进到 8
  - P1：`backend/src/db/client.ts` 的外键检查移到 `COMMIT` 之前，违规时 `ROLLBACK`，不再出现「已写版本号但外键悬挂」
  - P1：`categories.ts` 新增 `assertLiabilityCombination`（`loan/borrowing` 仅允许 `direction=income`），并把 `direction/liabilityType` 纳入预设保护（403 `CATEGORY_PRESET_PROTECTED`）；同步把错误组合用例从 201 改为 422
  - P1：类别 12「贷款」关键词移除「借款/借到/借钱」，交由类别 16 命中；新增「借款」→ 类别 16 的导入测试
  - P2：契约 §2.7 PATCH 字段补 `direction/liabilityType` 与约束规则、自定义类别 `kind` 允许 `liability`、示例 ID 改 18 起、§3 补回丢失的类别 13 行并删除重复行、关键词表与种子对齐
- **决策**：`liabilityType` 与 `direction` 做组合校验而不是仅校验枚举；预设保护覆盖所有会改变负债语义的字段；迁移测试以「真实旧库 + 未匹配还款」为最小复现
- **验证**：`pnpm --filter @gduf/backend typecheck` 0；backend **48 文件/471 例**全过（新增迁移/借款分类/预设保护用例）；`git diff --check` 干净
- **人工审核**：请 Tarnishedtaffy 复审 #167
- **遗留问题**：契约 v1.17 仍需在 issue #158 冻结；前端 mock 与 `liability-balance` 的借款/贷款拆分依赖 mock 数据中的类别 16
