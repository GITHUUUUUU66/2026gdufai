# Agent 日志 · `Tarnishedtaffy`

> 写入者：`Tarnishedtaffy` 本人的代理，只追加到文件末尾。格式见 [README.md](README.md#条目模板)。
> 负责模块：见 [README 团队分工](../../README.md#团队分工)。本文件只记录本人开发会话；PR 汇总写入 [SUMMARY.md](SUMMARY.md)。

<!-- 在此线以下按时间顺序追加条目 -->

## LOG-Tarnishedtaffy-20261118-01

- 时间：2026-11-18 19:51 +08:00
- 工具 / 模型：Trae / DeepSeek-V4.1-Flash
- 模块：前端
- 任务：把契约 v1.2 新增的贷款类别同步到前端 mock，并消除「色值只打日志不断言」的隐性漂移
- 关键提示词 / 上下文：复审 #9 时发现后端 seed 已到 12 类，但 `frontend/src/mock/data.ts` 仍是 1–11；`frontend/verify2.test.ts` 的 B4 只 `console.log`、没有断言，CI 不会报错
- 做了什么：
  - `frontend/src/mock/data.ts` 补 `id: 12 贷款（income，#0EA5E9，icon: bank）`
  - `frontend/verify2.test.ts` 的 B4 改为 12 个色值，并加 `toHaveLength(12)`、`toEqual` 与 `isPreset/isActive` 断言
- 决策：
  - 图标字符串用 `bank`，与前端现有命名风格一致；当前视图不渲染 icon 字段，不影响 UI
  - B4 从日志核对改为硬断言，避免下次契约扩类时再次静默漂移
- 验证：`pnpm -r typecheck` / `lint` / `test` 通过；frontend 31 例、backend 18 例（main 基线，未含 #9）
- 人工审核：待审核
- 遗留问题：无

## LOG-Tarnishedtaffy-20261118-02

- 时间：2026-11-18 20:20 +08:00
- 工具 / 模型：Trae / DeepSeek-V4.1-Flash
- 模块：前端
- 任务：修复真实模式下前端 `userId` 与后端 `DEMO_USER_ID` 不一致导致整批 `INVALID_BATCH`
- 关键提示词 / 上下文：审查 #13 时发现 `CaptureView.vue` 硬编码 `userId: 'demo-user'`，而 #9 合入后服务端要求入站 `userId` 等于 `DEMO_USER_ID`（默认 `u_001`），真实模式提交必失败
- 做了什么：
  - `frontend/src/api/request.ts` 新增 `getDemoUserId()`，读 `VITE_DEMO_USER_ID`，未配置时回退 `u_001`
  - `CaptureView.vue` 改用 `getDemoUserId()`，删除硬编码 `demo-user`
  - `frontend/env.d.ts`、`.env.example`、`README.md` 同步 `VITE_DEMO_USER_ID` 与实现状态
  - `frontend/bugtest.test.ts` 增加默认值与覆盖值两条用例
- 决策：前端身份走构建期变量并默认对齐服务端默认值，不引入运行时接口；部署若改 `DEMO_USER_ID`，需同时传 `VITE_DEMO_USER_ID`
- 验证：`pnpm -r typecheck` / `lint` / `test` 通过；frontend 33 例、backend 82 例；`VITE_USE_MOCK=false pnpm --filter frontend build` 成功
- 人工审核：待审核
- 遗留问题：#13 的真实模式会话 provider 仍需补齐

### LOG-Tarnishedtaffy-20261121-01

- **时间**：2026-11-21 14:30（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 / `feat/m2-loan-interest-a` / #32
- **任务**：处理 PR #32 的变更请求，修复迁移重名回滚风险并补齐契约 v1.5 缺口
- **关键提示词**：「先帮我修复 PR #32 和 #33 的变更请求」「都先不合并」
- **代理做了什么**：
  - `backend/src/db/migrations/003_loan_interest.sql`：同名自定义类别改为「唯一后缀」重命名（`(旧)` → `(旧2)`…`(旧4)`），避免撞 `UNIQUE(kind,name)` 导致整个迁移回滚；预设 13 改用普通 `INSERT`，让意外冲突显式失败
  - `backend/test/m2/migration-loan-interest.test.ts`：新增旧库已占用 `贷款利息(旧)`、自定义 13 与同名 14 并存、种子后类别 13 关键词逐项相等、`principal_cents` 拒绝负数、`idx_tx_matched_entry` 存在等 5 条用例
  - `docs/contracts/module2-interface-v1.md`：修正 `MISSING_ORIGINAL_TRANSACTION` / `REPAYMENT_RECORDED_NEUTRAL` 话术；§1.3 补拆分校验与 `effectivePrincipalCents` 落库规则；新增 §1.8 原账单匹配（1D）；§1.6 补 `#interest` 幂等键；§2.9 补作废原贷款口径；统一 `netCents` 措辞
  - `docs/GLOSSARY.md`、`docs/ARCHITECTURE.md`、`frontend/verify2.test.ts`：预设类别 12 → 13
- **决策**：唯一后缀用多段 `UPDATE ... NOT EXISTS` 覆盖 4 级，保持 SQL 可读；超过 4 级仍冲突则让 `INSERT` 显式失败，不再静默跳过
- **验证**：`npx -y pnpm@12.21.0 -r typecheck/lint/test` 全绿；backend 192 项、frontend 73 项
- **人工审核**：待审核
- **遗留问题**：PR 仍为 CHANGES_REQUESTED，等作者确认；不合并、不删分支

### LOG-Tarnishedtaffy-20261121-02

- **时间**：2026-11-21 14:30（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 / `feat/m2-transaction-edit` / #33
- **任务**：处理 PR #33 的变更请求，收紧账单纠错边界并补齐契约说明
- **关键提示词**：「先帮我修复 PR #32 和 #33 的变更请求」「都先不合并」
- **代理做了什么**：
  - `backend/src/modules/ledger/transaction-edit.ts`：PATCH 增加 body 校验（非普通对象或缺全部可编辑字段 → `422 INVALID_QUERY_PARAM`，`field: body`）；`voidTransactionById` 先判 `entry_type` 再判 `status`，中性记录即使已 void 也返回 422；`changedCategory` 仅在类别实际变化时为真；`merchant` 长度按 Unicode 码点计算
  - `backend/src/modules/ledger/repository.ts`：为 `voidTransaction` 补 JSDoc，明确仅供 intake 内部使用，外部走 `transaction-edit.ts`
  - `backend/test/m2/transaction-edit.test.ts`：新增空对象 / 数组 body、同类别不写学习规则、中性且已 void 仍 422、emoji 长度边界 4 组用例
  - `docs/contracts/module2-interface-v1.md` §2.9：写明 body 校验、中性记录禁止 PATCH / void（`field: entryType`）、PR-C 承接撤销、`occurredAt` 允许未来时间
  - 新建 contract-change issue #34（新增 `TRANSACTION_NOT_FOUND` 错误码）并关联本 PR
- **决策**：body 校验放在 `patchTransaction` 入口，路由层保持薄；`TRANSACTION_NOT_FOUND` 虽然是新错误码，但只增不删，按流程单独开 issue 而不直接改契约基线
- **验证**：`npx -y pnpm@12.21.0 -r typecheck/lint/test` 全绿；backend 204 项、frontend 73 项
- **人工审核**：待审核
- **遗留问题**：PR 仍为 CHANGES_REQUESTED，等作者确认；中性还款撤销需 PR-C 实现；不合并、不删分支

### LOG-Tarnishedtaffy-20261122-01

- **时间**：2026-11-22 18:35（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 + 前端 / `feat/m2-v1.5-repayment-refund` / 待建
- **任务**：实现契约 v1.5 的退款与贷款还款口径，并修复全量审查发现的问题
- **关键提示词**：「把全部代码都审查一遍，找一下有没有 bug」「直接修复吧」「再审查一遍 汇报仓库当前状态 如果可以就放GitHub上去」
- **代理做了什么**：
  - `backend/src/modules/ledger/intake.ts`：退款改为显式原单匹配（取消 30 天窗口）；还款保留原单并写 `settled_at`，支持本金/利息拆分、`PARTIAL_REPAYMENT_RECORDED`、`AMBIGUOUS_LOAN_PAYMENT`、`ORIGINAL_ALREADY_SETTLED`、`ORIGINAL_TRANSACTION_AGED`；利息写入 `${idempotencyKey}#interest` 的类别 13 普通支出
  - `backend/src/modules/ledger/{types,validation,repository}.ts`：新增 `repaymentPart` / `principalCents` / `interestCents` 与契约 §1.3 校验；落库 `principal_cents`、`settled_at`；累计已还本金与结清标记
  - `backend/src/{app,shared/money}.ts`：4xx 错误不再泄漏 Fastify 内部码；金额换算增加安全整数边界
  - `backend/src/modules/ledger/{categories,transaction-edit,transactions}.ts`：PATCH 空对象/未知字段 422、删除类别计数与删除同事务、真实日历日期校验、`meta.isEmpty` 计入中性记录
  - 前端：`stats` 支出/净收支拆分请求、`entryType`/`settledAt`/`summary` 字段对齐、204 空响应、空类别安全展示、预算月份改用当前月
  - 测试：`import.test.ts` 重写/新增 v1.5 还款、混息、纯利息、已结清、超 365 天、显式本金超额用例；`validation.test.ts` 补拆分子段校验；同步更新既有回归用例
- **决策**：退款保持 v1.4 三态；还款改为保留原贷款 + `settled_at`；本金/利息拆分按契约严格校验，普通记录或退款携带拆分子段整批 `INVALID_BATCH`；利息记录不参与剩余本金与结清；已结清与不存在/已作废必须区分
- **验证**：`backend` typecheck / eslint 通过，Vitest 307 项全绿；`frontend` vue-tsc 通过，Vitest 75 项全绿；`packages/capture-flow` typecheck / eslint 通过
- **人工审核**：待审核
- **遗留问题**：M1 尚无回传 `originalTransactionId` 的通道；前端类别 CRUD 与账单 PATCH/void 无 UI；#35 仍为 Draft（等 #24 冻结、音频魔数、反馈码对齐）；中性还款作废与利息撤销留给 PR-C

### LOG-Tarnishedtaffy-20261123-01

- **时间**：2026-11-23 18:32（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M4 + 前端 / `fix/m4-budget-review` / 待建
- **任务**：复审 PR #51（M4 预算读写），修复发现的 bug 与不足，并补前端测试
- **关键提示词**：「检查一下新的pr」「再检查一遍 如果有bug或者不足的地方就给review」「把现在几个issue修一下」「直接推送」「创建 PR 合并到 main」
- **代理做了什么**：
  - `frontend/src/views/BudgetView.vue`：切换月份时清空编辑态与删除确认，避免把旧预算保存到新月份；删除改为二次确认并在请求期间禁用按钮
  - `frontend/src/components/BudgetForm.vue`：编辑态禁用类型/类别选择，避免 PUT 幂等键变化后新建预算；补控件 `id` 供测试定位
  - `frontend/app-budget.test.ts`：新增 3 例（切月清编辑态回归、金额/阈值校验与按分提交、mock 预算幂等覆盖与删除）
  - `frontend/test-support/app-renderer.ts`：测试节点补 `getRootNode()`，让 `v-model` 更新可在自研 renderer 下测试
  - `backend/src/modules/budget/service.ts`：`scope=total` 时严格拒绝非 `null` 的 `categoryId`
  - `backend/src/modules/budget/repository.ts`：移除未使用的 `is_active` 查询字段
  - `docs/GLOSSARY.md`：新增术语行「告警阈值 / `alertThresholds`」
  - `docs/contracts/module2-interface-v1.md` §2.8：告警触发文案改为「M2 接入（#38）后由 recalc 函数触发」，与当前实现一致
- **决策**：在 #51 最新 head 上追加修复并单独向 `main` 提 PR，合并后由作者关闭 #51，避免重复评审；契约只改文案、不增删字段，仍在 #50 契约变更范围内；共享测试基建改动需在 PR 中 @ 前端框架负责人
- **验证**：`pnpm -r typecheck` / `lint` / `test` 与 `frontend build` 全绿；backend 340 项、frontend 78 项；`git diff --check` 无输出
- **人工审核**：待审核
- **遗留问题**：合并后需关闭 #51；M2 写路径接入预算告警仍在 #38；PR #48 的测试交叉场景与空行问题未处理

### LOG-Tarnishedtaffy-20261123-02

- **时间**：2026-11-23 21:05（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 + docs / `fix/m2-open-issues` / #53
- **任务**：清理仓库开放 issue 中可在本人模块内直接修复的项
- **关键提示词**：「把上面能修的issue都修复了吧 先做一下难度分析 如果太难的issue就交给Gemini和glm修复 其他简单的交给你修」
- **代理做了什么**：
  - #36 `backend/src/modules/ledger/transaction-edit.ts`：类别实际变化时同时把 `category_confidence` 置 `NULL`；补「同类别不改来源/置信度」「改类别清空置信度」「跨 kind 置 direction_source=category」断言
  - #37 `backend/src/modules/ledger/categories.ts`：`reassignCategory` 增加预设源 `403 CATEGORY_PRESET_PROTECTED`；把目标校验、kind/预算冲突校验与三类更新收进同一个 `db.transaction`；补预设源用例
  - #39 `docs/contracts/module2-interface-v1.md`：reassign 示例 13→14、`TRANSACTION_NOT_FOUND` 补 `field: id`；`packages/capture-flow/src/feedback.ts` 给 `REPAYMENT_EXCESS_AS_EXPENSE` 补 deprecated 注释
  - #42 `docs/contracts/module2-interface-v1.md`：v1.5 变更记录写明迁移会把任意 id 的同名自定义「贷款利息」重命名为「贷款利息(旧N)」并迁移引用
  - #20 `backend/test/m2/validation.test.ts`：补 `1e20`、安全整数分边界、Infinity/NaN、多位小数用例（`isAmount` 已在 `feat/m2-v1.5-repayment-refund` 修复）
  - 契约 §2.7 规则同步「预设类别不能作为 reassign 源」，错误表文案同步删除或迁移
- **决策**：#38（所有 M2 写路径接入预算告警重算）与 #18（前端 v1.4/v1.5 全量同步）范围大、跨模块，留给 Gemini/GLM；#40/#41 属于 M1 的 #35 分支，不代改；#19 中性记录唯一冲突自愈涉及退款/还款多调用点，列为中等，暂不处理
- **验证**：`node .../pnpm.cjs -r typecheck/lint/test` 全绿；backend 312 项（新增 6 项）、frontend 75 项
- **人工审核**：待审核
- **遗留问题**：#38、#18、#19 待分配；#40/#41 由 M1 负责人在 #35 处理

### LOG-Tarnishedtaffy-20261124-01

- **时间**：2026-11-24 10:51（+08:00）
- **工具/模型**：Trae / GLM-5.3-Flash
- **模块 / 分支 / PR**：M2 审阅 / 无代码改动 / #54（评论）
- **任务**：审议仓库开放的 PR 与 issue 修复，对 PR #54 出评审意见
- **关键提示词**：「读一遍仓库的协议 然后开始审议新的pr或者是issue的修复 如果看到bug就提issue 如果pr有问题就给他review或者comment」「你直接登录我的号就行了 我帮你验证」
- **代理做了什么**：
  - 梳理仓库状态：3 个开放 PR（#54 非 Draft，#48/#35 为 Draft）、11 个开放 issue，确定先审 #54
  - 在 GitHub Codespace（仓库 `gh pr checkout 54`）对照 origin/main 逐路径审阅预算告警重算：导入按 confirmed 结果的（月，类）整月重算、PATCH 同事务重算旧/新（月，类）、void 同事务、reassign 按目标类别月份、`scope=total` 经 `listBudgetsForRecalcMany` 的 `OR scope='total'` 覆盖
  - 核对「只筛 confirmed」的正确性：`transactions` 仅 `confirmed/void` 两态，pending 留在 `batch_records`，duplicate 不写库；退款/还款副产物不引入漏算月份
  - 本地验证：`pnpm -r typecheck` / `lint` 全绿，352 项测试通过（含新增 `budget-recalc.test.ts` 7 例）
  - 通过 gh CLI（设备码授权，以 `Tarnishedtaffy` 身份）在 #54 发布评审评论：代码正确可合并，但 PR 描述为空违反模板、缺 `Closes #38`，合并前需补正；可选建议补还款+利息导入用例；提醒 README 分工表 `Z_Wen` 与实际账号 `ONFAIL` 不一致
- **决策**：#54 代码实质通过、流程项未齐，采取「comment 待补正后再 approve 合并」而非直接 approve；Draft 的 #48/#35 等转正后再审，本轮不动；新发现的「README 账号不一致」属资料核对，未单开 issue
- **验证**：typecheck / lint / test 全绿；评审评论已发布（`#54#issuecomment-7120531041`）
- **人工审核**：待审核
- **遗留问题**：等 ONFAIL 补 PR 模板与 `Closes #38` 后 approve 并合并；#48、#35 转正后待审；#40、#41 仍开放（M1）

### LOG-Tarnishedtaffy-20261124-02

- **时间**：2026-11-24 11:10（+08:00）
- **工具/模型**：Trae / GLM-5.3-Flash
- **模块 / 分支 / PR**：M2 / `fix/m2-neutral-duplicate-heal` / #56
- **任务**：从开放 issue 中挑本人模块内可修的项，实现 #19 需求 2 并审计 #18 剩余状态
- **关键提示词**：「看一下有没有issue可以修复」
- **代理做了什么**：
  - 盘点 11 个开放 issue：#38/#40/#41/#6/#7 已有负责人，#24/#21/#16/#12 为纯契约变更，可修的是 #19（M2）与 #18（frontend）
  - #19 需求 2：`backend/src/modules/ledger/intake.ts` 新增 `persistNeutralWithHeal`——事务撞 `SQLITE_CONSTRAINT_UNIQUE` 时整体回滚（原单作废/调整、利息等副作用一并撤销），按幂等键回查已有账单、补写 `intake_log` 并返回 `duplicate`，与正常记账路径一致；接入三条中性路径（`persistUnmatchedSpecial`、`handleRefund` 匹配分支、`handleRepayment` 匹配分支）
  - `backend/test/m2/import.test.ts` 补用例：手工插入中性退款但不写 `intake_log`，同 key 重提返回 `duplicate`、账单数不增、原单未被二次作废、自愈后二次提交走早退分支
  - #18 审计：反馈码已集中在 `packages/capture-flow/src/feedback.ts`（v1.4 八码 + v1.5 四码齐全），未知码回退文案已在 `feedbackMessages` 实现，`entryType` 过滤已在 `frontend/src/types/contract.ts`；**剩余**：`frontend/src/mock/import.ts:73` 仍返回 `REFUND_NOT_SUPPORTED`、无「不计收支」UI 标识、列表响应缺 `matchedTransactionId`（契约新增字段，需走 contract-change 并同步 backend）
  - PR #56 正文写明 #19 需求 1（`REFUND_EXCEEDS_ORIGINAL` warning）建议作废：v1.4 已改为超额显式处理语义（`REFUND_EXCESS_AS_INCOME` / `ORIGINAL_AMOUNT_ADJUSTED`），不存在「退款超额无提示」场景
- **决策**：#19 需求 2 不新增反馈码，无契约变更，直接实现；需求 1 随 PR 建议作废而非实现；纯利息路径（派生键 `${key}#interest`）撞键场景不同，不纳入本 PR；#18 剩余项工作量独立（含契约变更），留待下一会话单独处理
- **验证**：`pnpm -r typecheck` / `lint` 全绿；backend 346 项（新增 1 项）、frontend 78 项全绿
- **人工审核**：待审核
- **遗留问题**：#19 待 PR #56 合并后整体关闭（若需求 1 作废无异议）；#18 剩余三项（mock 清理、不计收支标识、`matchedTransactionId` 契约字段）待新分支处理

### LOG-Tarnishedtaffy-20261124-03

- **时间**：2026-11-24 11:40（+08:00）
- **工具/模型**：Trae / GLM-5.3-Flash
- **模块 / 分支 / PR**：前端 + M2 + docs / `feat/frontend-neutral-sync` / 待建
- **任务**：完成 issue #18 剩余三项（mock 退款语义、账单一览中性标识、matchedTransactionId 契约新增）
- **关键提示词**：「开始处理 #18 剩余的三项工作」
- **代理做了什么**：
  - contract-change：开 #57（账单一览响应新增 `matchedTransactionId`），契约文档升 v1.6，§2.3 schema 增字段并补语义说明（只增不删）
  - `backend/src/modules/ledger/transactions.ts`：账单一览 SELECT/`ListRow`/映射补 `matched_transaction_id`；`test/m2/transactions.test.ts` 补 null 断言
  - `frontend/src/mock/import.ts` + 新文件 `frontend/src/mock/refund.ts`：退款不再返回 `REFUND_NOT_SUPPORTED`，对齐后端 §1.8 三态——首轮缺原单追问 `MISSING_ORIGINAL_TRANSACTION`/`ORIGINAL_NOT_FOUND`，次轮兜底中性 `ORIGINAL_NOT_FOUND_RECORDED`，匹配成功按差额 `REFUND_RECORDED_NEUTRAL`/`ORIGINAL_AMOUNT_ADJUSTED`/`REFUND_EXCESS_AS_INCOME`（原单作废/调额、超额入账）；负数金额回归 `MISSING_AMOUNT`
  - `frontend/src/mock/db.ts`：列表默认 `normal`、支持 `entryType=all/refund/repayment`、`summary` 恒只统计 confirmed normal、排除 void、输出归一化 `entryType`/`matchedTransactionId`
  - `frontend/src/mock/stats.ts`：统计只聚合 confirmed normal，中性记录不计收支
  - `frontend/src/mock/data.ts`：补退款/还款中性样例与已结清贷款原单样例（虚构数据）
  - `frontend/src/views/TransactionsView.vue`：新增「记录类型」筛选（默认全部），中性记录显示「不计收支」（已结清加后缀）`neutral-badge`；`frontend/src/api/index.ts` 透传 `entryType`
  - `frontend/src/types/contract.ts`：`ImportRecord.originalTransactionId?`、`ImportResultItem.matchedTransactionId?`、`TransactionItem.matchedTransactionId?`
  - 测试：`bugtest.test.ts` 重写退款用例（追问/兜底/全额/部分/负数）+ `entryType=all` summary 口径 + 「不计收支」模板断言；`verify2.test.ts` N5 退款断言同步
- **决策**：拆出 `mock/refund.ts` 以满足单文件 ≤200 行硬约束；mock 退款「首轮追问、次轮兜底」与后端 intake 语义一致；`matchedTransactionId` 语义与 §1.4 入站回执对齐，normal/未匹配为 `null`
- **验证**：`pnpm -r typecheck` / `lint` / `test` 全绿；backend 345 项、frontend 84 项
- **人工审核**：待审核
- **遗留问题**：采集页「退款/还款原账单选择入口」（#18 第 4 项可选项）未实现，依赖 M1 的 `originalTransactionId` 交接；#18 其余项（反馈码集中、entryType 类型）已在前序会话完成

### LOG-Tarnishedtaffy-20261130-01

- **时间**：2026-11-30 20:35（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：CI + docs / `fix/remaining-issues` / 待建
- **任务**：修复 #73（stacked PR 不触发 CI），同步 M1 已完成能力在 README / PROBLEMS 中的过期描述，并核对 #6 / #7 的关闭条件
- **关键提示词**：「先帮我 review 一下 issue #73」「现在看一遍目前剩下的三个issue能不能修完 修前先读一遍协议和仓库大致内容 然后开始修剩下三个issue」
- **代理做了什么**：
  - `.github/workflows/ci.yml`：删除 `pull_request.branches: [main]`，PR 事件不再按 base 分支过滤，base 为功能分支的 stacked PR 也会运行 `verify` 与 `container`；`push main`、`workflow_dispatch` 与 `publish` 条件不变
  - `README.md`：MVP-1 状态改为已实现；验证方式改为 stub + 路由级虚构素材，注明真实 AI 语音与完整追问链路待补；Docker 段改为采集页已接入文字/图片/语音上传、识别、追问与确认；CI 段改为所有 PR 触发，并注明 required checks 只覆盖目标 `main` 的 PR
  - `docs/PROBLEMS_AND_GAPS.md`：第 2 节 M1 行由「路由待合入」更新为「代码已合入，真实语音/追问验收待补」
- **决策**：#73 采用删除 base 过滤的最小改法，不使用 `pull_request_target`；#6 / #7 不在缺少真实 AI 密钥与语音素材时勾选或关闭，避免把 stub 或路由级测试冒充真实 OCR/ASR 验收；文档只写已有证据（图片 OCR 已有一次真实入库，语音 ASR 未验证）
- **验证**：`pnpm -r typecheck`、`pnpm -r lint` 全绿；backend 364 项、frontend 116 项测试通过；workflow YAML 解析结果为 `pull_request: null`
- **人工审核**：待审核
- **遗留问题**：#73 需合入后用 base 为功能分支的测试 PR 确认检查出现再关闭；#6 / #7 需 M1 负责人在有效密钥环境完成语音与追问的端到端验收

### LOG-Tarnishedtaffy-20261201-01

- **时间**：2026-12-01 20:05（+08:00）
- **工具/模型**：Antigravity / Gemini 4 Neon (High)
- **模块 / 分支 / PR**：前端 UI 响应式改造 / `main` 工作区待建总 PR / 待建
- **任务**：按前端 UI 响应式改造任务书与多轮审议定稿，完成品牌统一（「其喵理财助手」）、首页时钟导航、AI 助手对话子页、四大功能页响应式渐进披露与全套 5 视口截图归档
- **关键提示词**：先完成 G0′ 实证回执（Q2/Q5 授权边界、Q3/Q4/Q6 书面自决、Z-1/Z-2/Z-3 定稿），再按 R1′→R6 逐轮改造并保留各轮测试日志与 320/390/768/1280/844×390 截图，不执行 git 写操作
- **代理做了什么**：
  - `frontend/src/styles/tokens.css`、`frontend/index.html`、`frontend/src/router/index.ts`、`frontend/src/App.vue`、`frontend/src/components/AppNav.vue`、`frontend/src/components/ApiAccessPanel.vue`：扩展响应式与无障碍 tokens、同源路由工厂 `createAppRouter`（6 路由）、单 DOM 响应式顶栏/底栏、单源 `v-model:open` + `existingProvider` 守卫的默认折叠 401 自动展开鉴权面板
  - `frontend/src/views/HomeView.vue`、`frontend/src/components/HomeClockNav.vue`：新增纯 CSS 极光毛玻璃首页与 4 格时钟导航（`<600px` 2×2 等高网格，唯一主 CTA「开始记账」）
  - `frontend/src/components/EmptyState.vue`、`LoadingSkeleton.vue`、`AmountText.vue`、`LevelBadge.vue`：升级通用组件与预算四态标签
  - `frontend/src/views/TransactionsView.vue`、`BudgetView.vue` + `BudgetForm.vue`、`StatsView.vue` + `StatsCategoryPanel.vue` + `QueryPanel.vue`、`CaptureView.vue` + `capture/*`：完成账单明细折叠筛选、预算总览置顶与 `<dialog>` 表单、统计 KPI + 分类/趋势切换与 7 桶防溢出、记账单模态聚焦与 `CaptureConfirmDialogs.vue`
  - `frontend/src/views/AssistantView.vue` + `frontend/src/components/AssistantCard.vue`：新增 AI 助手对话子页与流内查账/草稿卡
  - 测试与交付：`frontend/test-support/app-renderer.ts` 升级、`app-runtime.test.ts` 与 `app-draft-reset.test.ts` 同步 `/capture`、新增 `app-nav.test.ts` / `app-home.test.ts` / `app-assistant.test.ts` 并扩展 `app-transactions-pagination.test.ts` / `app-budget.test.ts` / `app-stats-period.test.ts`；`README.md` 同步标题与路由；`screenshots/` 归档 6 页 × 5 视口截图、各轮实跑日志 `screenshots/{g0,r1,r2,r3,r4-1,r4-2,r4-3,r4-4,r5,r6}/run-log.txt`、30 组 CDP 视口溢出指标 `screenshots/metrics.txt`、UTF-8 终验原始输出 `screenshots/r6/final-verify-utf8.txt` 及品牌扫描说明 `screenshots/brand-audit.txt`
- **决策**：Q3 确认撤回外部设计网站参考与视觉堆叠（严格遵守 `brief.md §4`）；Q4 确认严格遵守 `brief.md §5.3`（首页除顶栏外仅 1 主 CTA + 4 格时钟导航）；Q6 确定代 `Tarnishedtaffy` 写日志并在总 PR 中 `@mianyoubiaoqing` `@yukacezar569-blip` `@Z_Wen` `@huangsiting546`；P-3 保留已归档 `frontend-static/` 零触碰并在品牌扫描报告及总 PR 需求变更节书面声明
- **验证**：`pnpm -r typecheck` 通过、`pnpm -r lint` 通过（覆盖 backend 与 packages/capture-flow，frontend 无 lint script 由 typecheck + `bugtest.test.ts` 覆盖）、`pnpm -r test` 全绿（backend 35 文件 364 项、frontend 25 文件 130 项）、`pnpm --filter frontend build` 通过；30 组视口实测 `overflow=false` 且 320px `/capture` 底部按钮与记账树均在底栏上方无遮挡
- **人工审核**：待审核（所有改动保留在工作区，待人审核后统一提交总 PR）
- **遗留问题**：无

### LOG-Tarnishedtaffy-20261202-01

- **时间**：2026-12-02 00:55（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：前端 / `feat/fe-cosmos-ui-redesign` / 待建
- **任务**：按 hy4 阶段门审议补齐 B1/B3 测试门禁，并把 U0–P3 视觉改造、README 路由说明与个人日志纳入总 PR
- **关键提示词**：「这个是含有日志的zip 你审议一下看一下怎么改然后就pr 到窗口里面」「只补测试门禁，后端部分交给 reviewer」
- **代理做了什么**：
  - `frontend/app-home.test.ts`：新增 Canvas 白名单静态门禁，递归扫描 `src/**/*.vue`，仅允许 `HomeCosmos.vue`、`TransactionsGalaxyStage.vue`、`RecordingStarCanvas.vue` 含 `<canvas>`，并断言三者均守卫 `typeof window === 'undefined'` 与 `.getContext`、且用 `onBeforeUnmount` 释放引擎
  - `frontend/app-transactions-galaxy.test.ts`：新增账单星图测试，覆盖 `filterAndSortTransactions`、`stepTxId`、`buildCategorySegments`，以及检索/空检索/快捷范围/排序/类别重载与星图宿主事件
  - `README.md`：同步品牌标题与 6 条前端路由；`docs/agent-logs/Tarnishedtaffy.md`：保留 20261201-01 会话记录，本条目补充门禁补齐与提交说明
- **决策**：B1/B3 按审议要求补齐；B4（窄屏粒子数上限）属实现优化，留作后续；后端生产路由回退 `/capture`、`/assistant` 已知缺失，按约定不在本 PR 修改，交由 reviewer 处理；`screenshots/`、审议包文件不纳入版本库
- **验证**：`pnpm -r typecheck`、`pnpm -r lint`、`pnpm -r test`（backend 35 文件 364 项、frontend 26 文件 136 项）、`pnpm --filter frontend build` 全部通过
- **人工审核**：待审核
- **遗留问题**：后端 SPA 回退缺 `/capture` 与 `/assistant`，生产深链会 404，需 reviewer 补 `backend/src/frontend.ts` 与 `tools/container-smoke.mjs`；B4 窄屏粒子数上限未做

### LOG-Tarnishedtaffy-20261202-02

- **时间**：2026-12-02 10:59（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：infra / `fix/infra-spa-fallback` / #85（PR 待建）
- **任务**：补齐 `/capture`、`/assistant` 的生产 SPA 回退，并按 #79 锁定的顺序先于 #84 合入
- **关键提示词**：「#85 #84 是让你写代码，你负责搞完」「先分析任务实现进程，然后就开始实现」
- **代理做了什么**：
  - `backend/src/frontend.ts`：SPA 回退数组加入 `/capture`、`/assistant`，与 #84 新增的 Vue Router 路径对齐
  - `backend/test/infra/frontend.test.ts`：路由级测试增加两条路径的 200、`text/html` 与 `no-cache` 断言
  - `tools/container-smoke.mjs`：容器 smoke 路由清单加入 `/capture`、`/assistant`
- **决策**：#85 保持独立小 PR，不并入 #84，也不触碰 `components/cosmos/*`、`TransactionsGalaxyView`、`HomeCosmos`、`RecordingStarCanvas` 或 Canvas 渲染代码；只改后端回退与 smoke 覆盖
- **验证**：`pnpm -r typecheck`、`pnpm -r lint` 全绿；`pnpm -r test` 通过（backend 364 项）；`VITE_USE_MOCK=false pnpm --filter frontend build` 成功
- **人工审核**：待审核
- **遗留问题**：容器 smoke 需在 CI 的 Docker 环境确认；#84 需在 #85 合入后按 #79 顺序合并，星图/Canvas 不动

### LOG-Tarnishedtaffy-20261202-03

- **时间**：2026-12-02 11:16（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：docs / `docs/summary-backfill` / 待建
- **任务**：补写 `docs/agent-logs/SUMMARY.md` 缺失的合并汇总，并更新进度看板
- **关键提示词**：「确认补写」「现在给我分析一下目前仓库的情况和任务进程」
- **代理做了什么**：
  - `docs/agent-logs/SUMMARY.md`：按合并时间补写 #35、#47、#48、#51–#56、#58、#64–#69、#74–#77、#80、#84、#86 共 23 条汇总，每条含合并时间、作者/模块、关联日志、改动摘要、契约/术语影响、评审意见与后续事项
  - `docs/agent-logs/SUMMARY.md`：进度看板同步 MVP-1～MVP-4、前端框架、可视化报表与 Docker 复现的实际状态
- **决策**：只回填已合并 PR；#29/#31/#32/#33 已被 #43–#46 以替代方式合并，不单列；#48 由 #75 替代，两条都保留并互相注明
- **验证**：`grep '^### #'` 共 30 条汇总，覆盖 #47–#86 的已合并 PR；本次仅改 docs，无代码与依赖变化
- **人工审核**：待审核
- **遗留问题**：无

### LOG-Tarnishedtaffy-20261202-04

- **时间**：2026-12-02 11:26（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：docs / `docs/takeover-huangsiting546` / 待建
- **任务**：接手 huangsiting546 退出后的 M2 / M4 确认职责，更新团队分工与相关 issue / PR 状态
- **关键提示词**：「目前@huangsiting546已退出项目 需要你来接手负责需要他确认的部分 先写方案确定进程」
- **代理做了什么**：
  - `README.md`：huangsiting546 标注为已退出（2026-12-02），M2 / M4 改为 Z_Wen 与 reviewer 临时承接，代行结论需在 issue / PR 留痕
  - #81：按契约 v1.8 §2.11、`findConfirmedReceipt` 查询约束、404 映射与测试证据核对后，代行勾选「契约维护模块负责人已确认」「受影响模块负责人已知悉」
  - #83：核对 `request.ts` DELETE 修复、中文逗号/百分号阈值、切月竞态、预算文案与 44px 后，代行留下 M4 功能认可（以 rebase 后保留为准）
  - #82 / #79：通知作者 rebase 到 `a5af371`，并记录代行与合并顺序
- **决策**：代行确认只依据仓库内契约、代码、测试与 CI 证据；#82/#83 作者先自行 rebase，reviewer 仅在其无法完成时兜底；#6/#7 的真实密钥验收不纳入本次接手
- **验证**：`gh issue view 81` 确认两项已勾选；#82/#83 的代码与测试断言逐项核对；本次 README 改动仅 docs
- **人工审核**：待审核
- **遗留问题**：#82、#83 待作者 rebase 到 `a5af371` 并复跑 CI；#6/#7 待有效密钥环境验收

### LOG-Tarnishedtaffy-20261202-05

- **时间**：2026-12-02 15:05（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：前端 / `feat/fe-frontend-final` / 待建
- **任务**：用作者提供的最终前端包替换当前前端，落地 P4 AI 悬浮窗与深空视觉收口
- **关键提示词**：「这个是最终版本的前端 要取代之前的前端」「是这个」
- **代理做了什么**：
  - 从 `origin/main`（`759cb9c`）新建 `feat/fe-frontend-final`，只覆盖 `frontend/**`，不删除主分支已有文件
  - 覆盖 6 个文件：`app-home.test.ts`、`app-transactions-galaxy.test.ts`、`src/App.vue`、`src/components/cosmos/{andromeda-tx-render,home-starfield-render}.ts`、`src/views/AssistantView.vue`
  - 新增 3 个文件：`src/components/AssistantFloatWindow.vue`、`src/composables/useAssistantChat.ts`、`app-assistant-window.test.ts`
  - 压缩包内的 `FRONTEND_TRACKED.patch`、`PR_HANDOFF.md` 属交接材料，不入库
- **决策**：已合并的 #84 不改写历史，最终版以新分支 + 新 PR 覆盖；`package.json`/锁文件/后端/契约未在包内，保持不变；Canvas 改动仅为窄屏粒子数上限，不动视觉主体
- **验证**：`pnpm -r typecheck`、`pnpm -r lint` 全绿；`pnpm -r test` 通过（backend 35 文件 364 项、frontend 27 文件 139 项）；`VITE_USE_MOCK=false pnpm --filter frontend build` 成功；本地 Vite 截图 6 个桌面路由 + 3 个移动端 + 悬浮窗，控制台 0 错误
- **人工审核**：待审核
- **遗留问题**：待推送并创建 PR；#82/#83 本轮不动，等用户确认后处理

### LOG-Tarnishedtaffy-20261202-06

- **时间**：2026-12-02 15:35（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 + 前端 / `fix/m2-receipt-preview-fe` / 待建（替代 #82）
- **任务**：让 #82（原始小票回看）与 #83（预算交互）兼容最终版前端，并按顺序合入
- **关键提示词**：「#83 #82 要兼容这个前端怎么实现」「按顺序执行（推荐）」
- **代理做了什么**：
  - 先合并 #89（`a5dd3b3`）与 #83（`d30dd7d`）；#83 与最终版前端无文件重叠，无需改代码
  - 发现 #89 的实际 PR head 被本地自动提交为 `bc20481`，将 `preview-final/` 10 张截图（约 12MB）带进 `main`；新建 #90 删除并已合并（`650e00f`）
  - #82 与 main 的冲突只在 `TransactionsView.vue`：旧列表页已被星云版重写。本分支把 #82 的小票能力移植到新版：
    - 新增 `openReceipts` 状态，列表重置时清空
    - `onRowToggle` 改为接收 `TransactionItem`，展开图片账单时记录、折叠时移除
    - 详情 `</dl>` 后渲染 `TransactionReceipt`
    - 补 `watch(getAccessToken)` 重载分类与列表，恢复 #82「重新保存令牌后自动加载」的行为
  - `request.ts` 中 #83 的「有 body 才加 JSON 头」与 #82 的 `responseType: 'blob'` 重载共存；两份日志条目按时间顺序合并
- **决策**：不改写 #82 作者分支（无推送权限），在主仓库以替代分支提 PR 并在 #82 留言说明；合入后由 `Closes #82` 关闭原 PR；截图验收产物不入库
- **验证**：typecheck / lint 全绿；frontend 28 文件 146 项、backend 36 文件 375 项测试通过；`VITE_USE_MOCK=false` 构建成功
- **人工审核**：待审核
- **遗留问题**：替代 PR 待推送、等 CI；#82 作者分支保留不删

### LOG-Tarnishedtaffy-20261202-07

- **时间**：2026-12-02 15:20（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：前端 / `fix/fe-assistant-abort` / 待建
- **任务**：审查最终版前端与近期合并代码，修复取消请求与 AI 对话清空的竞态问题
- **关键提示词**：「看一下代码有没有bug可以修复或者提出issue」
- **代理做了什么**：
  - `frontend/src/api/request.ts`：`fetch` 因 `signal` 取消时保留原始 `AbortError`，不再包装成 `NETWORK`「网络连接失败」
  - `frontend/src/composables/useAssistantChat.ts`：引入轮次 `runId`；`reset()` / `abort()` 递增轮次并静默在途请求，清空或离开 `/assistant` 后不再把过期查账结果、识别结果或错误追加到新对话；`finally` 仅由当前轮次复位 `busy`
  - 识别记账时检查 `prepare` 返回值，草稿准备失败改为提示错误，不再误报「已生成 N 条草稿」
  - `frontend/request-errors.test.ts`、`frontend/app-assistant-window.test.ts`：各补 1 条回归用例
- **决策**：取消是正常控制流，不应产生用户可见错误；过期响应按轮次丢弃而不是按消息数组引用判断，覆盖「清空后立刻再提问」的场景
- **验证**：`pnpm -r typecheck` / `lint` 全绿；`pnpm -r test` 通过（frontend 28 文件 148 项、backend 36 文件 375 项）；`VITE_USE_MOCK=false pnpm --filter frontend build` 成功
- **人工审核**：待审核
- **遗留问题**：小票回看在令牌失效时只显示「原始小票不可用」，未引导重新输入令牌，暂记为后续优化

### LOG-Tarnishedtaffy-20261202-08

- **时间**：2026-12-02 16:05（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 + M3 + 前端 / `feat/m2-recording-progress` / 待建
- **任务**：落实 #79 的口语查账最低成本方案与游戏化成长，补齐契约、后端接口、前端展示和测试
- **关键提示词**：「好的，按这个方案开始改代码」「提交pr但别合并」
- **代理做了什么**：
  - 查账：`frontend/src/query.ts` 扩充奶茶/咖啡/外卖/打车等消费词别名，去掉“买/吃/喝”等动词后回落类别；命中别名时回答类别合计并明确暂不支持按商品/商户单独统计；未知词返回可用问法
  - 游戏化：契约升 v1.9 新增 §2.12 `GET /api/stats/recording-progress`；后端新增累计记账天数、阶段、下一阶段与近七天明细；前端 `RecordingTree` 展示阶段、进度条、累计天数和距下一阶段天数
  - 文档：GLOSSARY 新增“记账成长阶段”，README 与 `PROBLEMS_AND_GAPS.md` 更新游戏化状态
- **决策**：口语查账只做类别级归并，不扩契约、不做商户/商品维度统计；成长天数按正常已确认账单的去重发生日计算，void 与中性退款/还款不计；阶段阈值由 M2 统一维护，前端只展示回执
- **验证**：`pnpm -r typecheck`、`pnpm -r lint` 通过；`pnpm -r test` 通过 525 项（backend 377、frontend 148）；新增 `recording-progress.test.ts` 与查账/记账树前端用例
- **人工审核**：待审核
- **遗留问题**：GitHub contract-change issue 尚未创建留痕；本次未做手机真机与真实 AI 端到端验收；PR 只提交不合并

### LOG-Tarnishedtaffy-20261203-01

- **时间**：2026-12-03 09:00（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 + M3 + 前端 / `feat/m2-recording-progress` / #94
- **任务**：按最新结论把 #94 的口语类别别名明确为 #96 keyword 查账上线前的辅助兜底，避免与 #96 主契约争夺“买奶茶”口径
- **关键提示词**：「#94 只作为参考用 以 #96 为主」「弄清楚 #94 的作用再反馈」「按你的做」
- **代理做了什么**：
  - `frontend/src/query.ts`：把 `ALIASES` 拆成“通用类别词 / 商品商户品牌词”两组注释；明确商品别名仅在 #96 keyword 上线前兜底，#96 落地后移除或降级
  - `frontend/app-query.test.ts`：把“买奶茶 → 餐饮”用例改名为“辅助兜底”，并注明 #96 落地后商品/商户词应优先走 keyword；断言仍保留 caveat“暂不支持按商品单独统计”
  - PR #94 描述：调整为“记账成长进度为正式功能，口语别名仅为辅助兜底；主方案见 #96”
- **决策**：#94 保留 v1.9 §2.12 记账成长进度；口语别名不改契约、不作为 #96 验收基线；#96 仍为主契约，keyword 上线后商品/商户词优先走 keyword
- **验证**：`npx -y pnpm@12.21.0 install --frozen-lockfile` 成功；`npx -y pnpm@12.21.0 --filter frontend typecheck` 通过；`npx -y pnpm@12.21.0 --filter frontend exec vitest run app-query.test.ts` 通过 12 项。改动仅注释、测试名与 PR 描述，未改行为
- **人工审核**：待审核
- **遗留问题**：#96 冻结后需在 #94 或后续 PR 移除/降级商品/商户别名；#97 继续跟踪 #96 的实现风险

### LOG-Tarnishedtaffy-20261203-02

- **时间**：2026-12-03 08:55（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 + 前端 / `feat/m2-recording-progress` / #94
- **任务**：修复 review 发现的 `totalRecordedDays` 未来日期口径不一致——mock 已排除未来日期，后端与契约 §2.12 未排除
- **关键提示词**：「先修 #94 未来日期口径再合」
- **代理做了什么**：
  - `backend/src/modules/ledger/stats.ts`：`buildRecordingProgress` 的累计天数查询增加 `occurred_date <= today`（`todayShanghai()`），未来日期不计
  - `docs/contracts/module2-interface-v1.md` §2.12：明确统计上界为 `Asia/Shanghai` 的今天，PATCH 补录的未来账单不计入成长天数
  - `backend/test/m2/recording-progress.test.ts`：新增一条未来日期正常账单，断言累计天数仍为 2
  - `frontend/src/mock/stats.ts`：注释明确「未来日期不计」，行为未变
- **决策**：选择「未来日期不计入成长天数」，与 mock 现有行为和 `recent7` 的上界一致；不改字段形状与端点，属语义澄清
- **验证**：`pnpm --filter @gduf/backend typecheck` 通过；`vitest run test/m2/recording-progress.test.ts` 通过 2 项；`pnpm --filter frontend typecheck` 通过；`vitest run app-query.test.ts app-recording-tree.test.ts` 通过 16 项；`pnpm --filter @gduf/backend lint` 通过
- **人工审核**：待审核
- **遗留问题**：#94 的 contract-change issue 仍未创建留痕；本条目只修口径，未改 #96 排期

### LOG-Tarnishedtaffy-20261203-03

- **时间**：2026-12-03 14:10（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：M2 契约 / `docs/contract-v1.9-traceability` / 新 PR
- **任务**：修复 #94 合并后契约头部缺少 v1.9 变更留痕、状态仍写“待记录”的问题
- **关键提示词**：「检查审议最新的提交 有问题就写pr」
- **代理做了什么**：
  - `docs/contracts/module2-interface-v1.md` 头部「变更依据」补 `#94`，状态改为「v1.9 已合并（#94），M2 契约复核记录待补」
  - §5 变更记录的 v1.9 条目补 `#94`
- **决策**：以 #94 作为 v1.9 的 contract-change 留痕，不新建重复 issue；M2 的正式复核记录仍待补
- **验证**：仅文档改动，以 PR 的 CI 为准
- **人工审核**：待审核
- **遗留问题**：M2 契约复核记录仍待补；#96 的 v1.10 冻结不受影响

### LOG-Tarnishedtaffy-20261204-01

- **时间**：2026-12-04 01:25（+08:00）
- **工具/模型**：Trae / DeepSeek-V4.1-Flash
- **模块 / 分支 / PR**：reviewer / 契约 / 前端 / `docs/summary-101-103` / #99、#101、#103、#104
- **任务**：复审并放行 #103，确认契约 v1.11，补齐合并后的契约状态与 reviewer 汇总
- **关键提示词**：「现在先保证103能够正常合并」「好的，执行吧」
- **代理做了什么**：
  - `#104`：以契约维护方口径留确认评论并关闭；确认 v1.11 §2.13、`INVALID_ASSISTANT_INPUT`、`store:false` 与 6 个受控工具口径通过
  - `#103`：复审新 head `3703182`（已 rebase 到 `71ec58b`，CI 全绿、mergeable clean），提交 APPROVE 并 squash 合并为 `bb6e4c5`；#102 随 PR 自动关闭
  - `#105`：记录“AI 助手长回复 >1000 字符写入历史导致下一轮 422”的 P1，留待合并后修复
  - `docs/contracts/module2-interface-v1.md`：头部状态从「v1.11 草案，待 #104 确认」改为「已按 #104 确认并随 #103 合并」
  - `docs/agent-logs/SUMMARY.md`：补 #99、#101、#103 汇总，更新 MVP-3、前端框架与多轮追问看板
- **决策**：#103 的长回复 422 属边界缺陷，作为合并后 P1 跟进，不阻塞本轮交付；#104 由 reviewer 代行契约维护确认；#100 以 #101 完全覆盖为由关闭
- **验证**：#103 CI `install/typecheck/lint/test/build` 与 `Docker build/smoke` 全绿；main `bb6e4c5` 同上，GHCR 发布进行中；本次仅文档改动，以 PR CI 为准
- **人工审核**：待审核
- **遗留问题**：#105 长回复截断待修；`PROMPT_VERSION_ASSISTANT` 未随 prompt 更新；M2 v1.9 正式复核记录仍待补

