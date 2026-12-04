# 其喵理财助手 · 前端技术实现与功能说明

本文档说明 `frontend/` 的整体架构、核心功能模块、关键技术实现、工程门禁与本地开发/构建方式。所有术语与字段口径均遵循 [GLOSSARY.md](GLOSSARY.md) 与 [module2-interface-v1.md](contracts/module2-interface-v1.md)。

---

## 1. 概述与技术栈

- **框架与构建**：Vue 3（`<script setup lang="ts">`）+ TypeScript + Vite 6 + Vue Router 4，零第三方 UI 组件库、图表库或 3D 渲染库（全部视觉、表单、2D/3D 星空均基于原生 DOM / CSS / Canvas 2D / SVG 实现）。
- **共享工作区包**：通过 `@gduf/capture-flow`（`packages/capture-flow/`）复用入站校验、反馈话术映射（`captureFeedbackText`）与记账会话状态机（`createCaptureSession`）。
- **双轨运行模式**（由 `frontend/src/api/request.ts` 的 `isMockEnabled()` 控制）：
  - **真实模式（`VITE_USE_MOCK=false`，生产/Docker 默认）**：全站对接 Fastify 后端 `/api/*`，未登录时由全站星空门禁锁定，数据按登录用户隔离持久化至 SQLite。
  - **本地演示模式（`VITE_USE_MOCK !== 'false'`，本地 `pnpm dev:frontend` 默认）**：内存 Mock 数据 + 本地规则解析（`query.ts`、`utils/local-capture-parser.ts`、`mock/*`），无需后端或 AI 密钥即可预览交互。

### 路由表（`frontend/src/router/index.ts`）

| 路径 | 名称 | 页面组件 | 说明 |
|---|---|---|---|
| `/` | `home` | `views/HomeView.vue` | 首页星空工作台（多轮 AI 对话、多模态草稿核对、历史会话） |
| `/capture` | `capture` | `views/CaptureView.vue` | 智能记账 · 解析与批量核对台 + 近 7 日记账成长星图 |
| `/transactions` | `transactions` | `views/TransactionsView.vue` | 账单一览与筛选 + 右侧 M31 账单 3D 星系图 |
| `/stats` | `stats` | `views/StatsView.vue` | 消费统计（KPI、按类别/趋势视图、轻量自然语言查账） |
| `/budget` | `budget` | `views/BudgetView.vue` | 月度预算与超支提醒阈值配置 |
| `/assistant` | `assistant` | `redirect: '/'` | 历史路径重定向回首页 `/`（兼容后端静态回退与容器 smoke） |

---

## 2. 核心功能模块与界面介绍

### 2.1 全站星空登录门禁与多设备会话（`AuthHarnessModal.vue` / `components/auth/*` / `composables/useAuthSession.ts`）
- **双栏星图界面**：左栏 `AuthStarShowcase.vue` 使用纯 SVG + CSS `@keyframes` 绘制闪烁星点、星座连线、流星与双层旋转星轨（适配 `prefers-reduced-motion`）；右栏提供分段标签切换与表单。
- **全站强门禁与多账号隔离**：真实模式下由 `App.vue` 启动期执行 `auth.bootstrap()`；`gateLocked` 为真时全站仅渲染 `HomeCosmos` 与登录门禁卡片，阻止业务页面挂载与未鉴权 API 请求。登录/注册由后端签发持久化 `HttpOnly; SameSite=Lax` Cookie（同时兼容 `APP_AUTH_TOKEN` Bearer 令牌直连），并在切换账号时以 `:key="auth.currentUserId.value"` 重挂载主容器及清理 `sharedFlow` 残留草稿。
- **注册密码实时校验**：`AuthAccountForm.vue` 在注册态实时评估 4 项规则（`至少 8 位`、`包含字母`、`包含数字`、`不含空格`），命中项实时绿亮，全部满足时在密码行尾部亮起绿色对勾 `#auth-password-ok`。
- **设备会话管理**：`AuthSessionsPanel.vue` 支持查看当前设备与历史活跃设备（浏览器、IP、最近活跃时间）、单个踢出/下线、踢出其他全部设备与退出当前账号。

### 2.2 首页 AI 对话工作台与内联记账（`HomeView.vue` / `components/chat/*` / `composables/useAssistantChat.ts`）
- **布局与自动跟随滚底**：`App.vue` 与 `HomeView.vue` 将首页视口锁定为 `height: 100dvh; overflow: hidden;`，左侧为可折叠的 `ChatSidebar.vue`（新对话、业务工作区入口、内存多会话历史、星空动效开关、账号卡片），右侧为独立内部滚动的消息流 `ChatMessageStream.vue` 与贴底复合输入框 `ChatComposer.vue`。`useChatAutoScroll.ts` 结合 `nextTick` + 浏览器帧 `requestAnimationFrame` 在挂载、追加消息、切换会话与 `busy` 思考态时自动贴底，上翻历史时出现 `↓` 回到底部悬浮按钮。
- **双模式与多模态交互**：真实模式下支持「查账对话 / 识别记账」切换、图片小票/语音文件上传与实时麦克风 WAV 录音（`CaptureMicrophone.vue`）；`AssistantCard.vue` 支持一键复制回复。
- **内联草稿持久化与幂等防重**：`ChatInlineDraftCard.vue` 配合 `inline-draft-state.ts` 将每条草稿的稳定 `recordId`（`r_chat_<msgId>_<idx>`）、`idempotencyKey`（`chat:<msgId>:<idx>`）、编辑值与入库结果 `result` 持久化在 `AssistantMessage.inlineDrafts` 中。切换页面返回或切换会话后卡片不会重置为未入库状态；仅在用户主动点击「前往智能记账核对并提交 →」时才把尚未入库的草稿带往 `/capture`，全部入库后自动隐藏该跳转链接；入库异常回执通过 `captureFeedbackText` 准确译为中文原因。

### 2.3 交互页左侧固定侧边栏与右下角「问问 AI」悬浮窗（`AppNav.vue` / `AssistantFloatWindow.vue`）
- **响应式导航壳层**：非首页交互页（`/capture`、`/transactions`、`/stats`、`/budget`）在桌面端左侧固定展示深空玻璃侧边栏 `AppNav.vue`（支持一键收窄为紧凑图标栏），移动端（`<= 767px`）自动切为顶部品牌/账号栏 + 底部固定 5 键导航栏（无 `backdrop-filter` 遮挡问题且零横向溢出）。
- **全局右下角「问问 AI」悬浮窗**：`AssistantFloatWindow.vue` 在所有非首页交互页右下角保留「AI 对话」悬浮按钮，点击可展开/收窄独立对话窗口并与首页共享 `useAssistantChat` 会话状态，支持 `Esc` 或「收起」保留浏览位置，无需切回首页即可随时查账或记账。

### 2.4 智能记账与批量核对台（`CaptureView.vue` / `components/capture/*` / `composables/useCaptureFlow.ts`）
- **确认前绝不入库**：文字智能解析、语音/图片识别与「载入两条虚构示例」均先进入本地草稿阶段；仅在用户核对后点击「确认并提交 N 条」才调用 `POST /api/transactions/import`。
- **多轮追问与防误操作**：支持缺金额/缺时间/缺方向/缺原单的追问补全（最多 3 轮）、疑似重复入库二次确认提示（`CaptureConfirmDialogs.vue` / `possibleDuplicate.ts`）、被退回（`rejected`）草稿一键带回重编、已入库账单快捷编辑与作废。
- **两条完整示例与成长星图**：`createSampleDrafts()` 默认生成两条 5 字段全满且基于当前设备合法时间的虚构示例（`星云食堂 24.5 元`、`月光咖啡 18 元`），一键载入即可直接体验提交；底部 `RecordingTree.vue` + `RecordingStarCanvas.vue` 展示近 7 日记账天数与成长阶段。

### 2.5 账单一览与 M31 账单 3D 星系（`TransactionsView.vue` / `components/transactions/*` / `components/cosmos/andromeda-tx-*.ts`）
- **精细筛选与中性记录处理**：支持关键词搜索（`/` 聚焦、`↑↓` 步进选中）、支出/收入/退款·还款快捷切换、按日/按月/按年/近 7 天/自定义时间筛选（`TransactionsTimeFilter.vue`）、分类百分比分布条（`TransactionsQueryToolbar.vue` 多选常驻不消失）、时间/金额排序、游标分页加载、中性记录「不计收支 / 已结清」标识、普通账单编辑/作废弹窗（`TransactionEditDialog.vue`）及原始小票图片鉴权预览（`TransactionReceipt.vue`）。
- **Canvas 2D 3D 星图交互**：将加载的账单映射为三维星点与关联星链（退款/还款连线、同类别/同日关联）。悬停或选中时在 `inspector-pod` 展示焦点账单并联动列表定位；投影中心固定不随悬停跳变，焦点悬浮标签设为 `pointer-events: none` 位于星体上方，悬停期间自动暂停星盘自转并采用 `22px` 进入 / `28px` 离开滞回半径与 HUD 签名去重，保证提示框稳定零闪烁；支持拖拽旋转、滚轮缩放、暂停星图与 `prefers-reduced-motion` 自动降级。

### 2.6 消费统计与自然语言查账（`StatsView.vue` / `StatsCategoryPanel.vue` / `QueryPanel.vue` / `query.ts`）
- 支持「近 7 天 / 按月 / 按日 / 按年」维度切换；展示 5 项 KPI 卡片（总支出、总收入、净收支、笔数、最高支出类别）以及「分类分布 / 收支趋势柱状图」双视图切换。
- 内嵌 `QueryPanel.vue` 轻量自然语言查账框（基于 `query.ts` 的 `planLedgerQuery`、`answerQuestion`、`answerKeywordQuery` 解析类别统计与商户/商品关键词），下方提供跳转首页 `/` 的深度 AI 对话入口。

### 2.7 月度预算与超支提醒（`BudgetView.vue` / `BudgetForm.vue` / `LevelBadge.vue`）
- 按月管理「月度总预算」与「分类预算」（总预算置顶展示），直观渲染已用/预算/剩余或超出金额与进度条颜色分级（正常 `normal`、接近 `near ≥ 80%`、超支 `over ≥ 100%`），支持自定义多级告警阈值（如 `80% / 100%`）或关闭提醒，以及二次确认删除。

---

## 3. 关键技术实现与质量门禁

### 3.1 金额与时间统一口径
- **金额处理（`frontend/src/utils/money.ts`）**：所有展示与计算使用整数分（`amountCents`）和 `formatCents` / `yuanToCents` / `centsToYuanNumber`，入站 `amount` 为最多两位小数的元数值，避免二进制浮点精度漂移；缺失值为 `null`（不填 `0` 或占位串）。
- **设备时间同步（`frontend/src/utils/datetime.ts`）**：
  - `deviceDateParts`、`deviceDateKey`、`deviceDateTimeLocal`、`deviceNowIso` 均按登录设备真实时间戳换算为 `Asia/Shanghai (+08:00)`，消除跨时区设备与服务端时钟不一致导致的旧时间偏差。
  - `subscribeDeviceDateRefresh` 联合监听 `focus`、`pageshow`、`visibilitychange` 与 30 秒周期定时器；新建表单在未手动修改时间时于挂载、显示与提交前自动同步设备当前时间；所有 `datetime-local` 输入框同时绑定 `@input` 和 `@change` 以兼容移动端选择器。

### 3.2 统一网络请求封装（`frontend/src/api/request.ts`）
- 全站唯一的 `fetch` 调用点，统一附带 `credentials: 'same-origin'`（支撑 Cookie 会话）及可选 Bearer `Authorization` 头。
- 对 `204` 空响应、`blob` 小票图片、结构化 `ApiErrorBody`（`code` / `message` / `field`）及主动 `AbortError` 进行统一归一化；所有子模块遇到 `UNAUTHORIZED` 自动触发 `openAccessPanel()` 唤起认证界面。

### 3.3 设计系统与静态质量门禁
- **深空设计系统（`frontend/src/styles/tokens.css`）**：统一 `--cosmos-*` 色板、玻璃拟态边框/模糊变量、字体栈、44px 最小触控热区（`--size-touch`）、移动端防 iOS 自动放大（`font-size: max(16px, ...)`）及 `prefers-reduced-motion` 全局降级。
- **自动化静态门禁**：
  - `frontend/bugtest.test.ts`：除 `src/types/contract.ts` 外，全部 `frontend/src/**/*.{ts,vue}` 单文件 **≤ 200 行**；仅 `api/request.ts` 允许出现 `fetch(`；禁止 `v-html`、`innerHTML`、`enum `、`toISOString()`；禁用人工分转元除法 `/ 100` 与 `* 0.01`。
  - `frontend/app-home.test.ts`：全站 `<canvas>` 白名单严格锁定在 `HomeCosmos.vue`、`RecordingStarCanvas.vue`、`TransactionsGalaxyStage.vue` 3 处，且必须带运行环境守卫与销毁清理。
  - `frontend/app-assistant-window.test.ts` / `app-assistant.test.ts`：核心对话与导航文件 **≤ 185 行**，禁止硬编码 `http(s)://` 外链。

---

## 4. 本地开发、构建与验证命令

以下脚本均对应仓库根目录 [package.json](package.json) 与 [frontend/package.json](frontend/package.json)：

```bash
# 1. 安装依赖
pnpm install

# 2. 本地独立开发（前端默认 Mock 模式；如需连真实后端请设 VITE_USE_MOCK=false）
pnpm dev            # 启动后端（默认 3000 端口）
pnpm dev:frontend   # 启动 Vite 前端（默认 5173 端口，/api 代理至 localhost:3000）

# 3. 生产构建（真实模式，产物输出至 frontend/dist 供 Fastify 托管）
VITE_USE_MOCK=false pnpm --filter frontend build

# 4. 全量类型检查、Lint 与测试门禁
pnpm -r typecheck
pnpm -r lint
pnpm -r test
```
