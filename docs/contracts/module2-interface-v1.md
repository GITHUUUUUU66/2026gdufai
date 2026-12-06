# 模块 2 接口交接文档

> 适用对象：模块 1（语音/文字/图片记账）、模块 3（自然语言查账）、模块 4（预算提醒，同进程）
> 文档版本：v1.18（预算邮件个人邮箱设置，兼容 v1.17 / v1.16 / v1.15 / v1.14 / v1.13 / v1.12 / v1.11）
> 变更依据：contract-change issue #151（v1.18）；contract-change issue #158（v1.17）；contract-change issue #122（v1.16）；contract-change issue #120（v1.15）；contract-change issue #117（v1.14）；v1.13 审计接口随 #108 补记；v1.12 鉴权扩展（#110）；contract-change issue #104（v1.11）；#96 为 v1.10；#94 为 v1.9；#81 为 v1.8；#24 为 v1.7；#57 为 v1.6；#23 为 v1.5；#21 为 v1.4 退款三态基线
> 维护人：模块 2 负责人
> 状态：v1.16 启用 §2.3 单笔 `anomalyFlag` 并新增 `anomalyReason`；v1.15 新增 §2.13 `audit_last_month` 只读工具；v1.14 新增 `GET /api/transactions` 的 `categoryIds`（#117），只增不删；v1.12 已按 #110 冻结并随 PR #107 合并；v1.13 新增 §2.15 月度收支异常审计（#108）；v1.17 新增负债类别（`kind='liability'`）与 §2.16 当前负债余额（#158），`entry_type` 只增 `loan`；v1.18 新增 §2.17 预算邮件个人邮箱设置（#151），验证码摘要使用独立 `EMAIL_CODE_SECRET`

---

## 0. 一分钟看懂边界

| 模块 | 负责 | 不负责 |
|---|---|---|
| 模块 1 | 语音转文字、OCR、字段抽取、把结果组装成批次 JSON、把反馈转成用户话术 | 分类、入库、去重、追问轮次管理 |
| 模块 2（本文档） | 校验、分类、入库、追问状态机、统计、账单一览、类别管理 | 自然语言解析、话术生成、UI |
| 模块 3 | 把「上个月吃饭花了多少」解析成结构化查询参数、把结果组织成回答 | 任何金额聚合、时间换算、分类判断 |
| 模块 4 | 预算 CRUD、超支判断、通知 | 账单入库、统计口径 |

一句话：**模块 1 只给字段，模块 2 只给事实，模块 3 只负责说人话。**

## 0.1 用户与鉴权（v1.2 新增，v1.12 多用户会话扩展）

- **多用户 Cookie 会话（v1.12 扩展）**：
  - 支持基于 `auth_accounts`（Node 原生 `scrypt` 加盐哈希，独立于 `users` 表）与 `auth_sessions`（SQLite 持久化会话表）的账号密码注册/登录，登录后签发 `HttpOnly; SameSite=Lax` Cookie（`qimiao_session`），所有读/写/AI 对话工具均按当前已认证 `userId` 严格隔离，且仅增不删地兼容以下既有规则；
  - 所有认证方式下的入站记账 `idempotencyKey` 均在服务端按 `${userId}::${idempotencyKey}` 进行隔离命名空间化，避免跨用户撞唯一索引及 Cookie/Bearer 切换时重复入库。
- **向后兼容 Bearer / 开发模式（v1.2 基线）**：
  - `APP_AUTH_TOKEN` 非空且不等于 `change-me` 时，仍可通过 `Authorization: Bearer <token>` 访问，作用域固定为 `DEMO_USER_ID`（默认 `u_001`）；
  - 入站记录的 `userId` 必须等于当前鉴权会话用户（多用户模式下为登录用户 `id`，Bearer / 开发模式下为 `DEMO_USER_ID`），否则整批返回 `INVALID_BATCH`（`field: records[i].userId`）；
  - 当 `AUTH_REQUIRED=false` 且 `APP_AUTH_TOKEN` 为空或 `change-me` 时按开发免密模式放行；非 `test` 环境默认开启 `AUTH_REQUIRED=true`。
- `users(id, nickname, timezone, currency, created_at)` 表结构保持不变，不存明文密码、邮箱、手机号等隐私信息。


---

## 1. 模块 1 → 模块 2：批次 JSON

### 1.1 传输方式

- 一个批次一个 JSON 文件（或一次 HTTP POST），**仅支持批量包装**（`records` 数组，一个批次可含多条记录）。
- 推荐接口：`POST /api/transactions/import`，`Content-Type: application/json`。
- 处理结果逐条返回（见 1.4）。

### 1.2 批次结构

```jsonc
{
  "version": 1,
  "batchId": "b_20261115_001",
  "sentAt": "2026-11-15T21:00:00+08:00",
  "records": [
    {
      "recordId": "r_001",
      "userId": "u_001",
      "direction": null,
      "amount": 32.5,
      "merchant": null,
      "occurredAt": "2026-11-14T09:12:00+08:00",
      "chatAt": null,
      "originalTransactionId": null,
      "rawText": "早上瑞幸花了32块5",
      "modality": "text",
      "sourceRef": null,
      "confidence": 0.9,
      "idempotencyKey": "msg_8821"
    }
  ]
}
```

### 1.3 字段说明

| 字段 | 层级 | 必填 | 类型 | 说明 |
|---|---|---|---|---|
| `version` | 批次 | 是 | number | 固定 `1` |
| `batchId` | 批次 | 是 | string | 模块 1 生成，结果回写对号用 |
| `sentAt` | 批次 | **是** | string | **用户发消息的时刻**（聊天时间），ISO-8601 带 `+08:00`。时间兜底规则依赖它，缺失整批拒收 |
| `records` | 批次 | 是 | array | 非空 |
| `recordId` | 记录 | 是 | string | 模块 1 生成，批次内唯一 |
| `userId` | 记录 | 是 | string | 当前用户 |
| `direction` | 记录 | 否 | `"expense"` \| `"income"` \| `null` | 判断不了就传 `null`，**不要猜** |
| `amount` | 记录 | 否 | number \| `null` | **单位：元**，最多两位小数；识别不出传 `null`，**不要传 0**。若传入 0 或负数，按缺失处理并返回 `MISSING_AMOUNT` |
| `merchant` | 记录 | 否 | string \| `null` | 缺失传 `null`，不要传 `"未知"` |
| `occurredAt` | 记录 | 否 | string \| `null` | 消费发生时间，ISO-8601；日期明确但时间不明可传当天 `T12:00:00+08:00`。**必须是真实存在的日历日期**（如 `2026-02-31` 非法），越界或非法日期整批 `INVALID_BATCH`（`field: records[i].occurredAt`） |
| `chatAt` | 记录 | 否 | string \| `null` | 该条消息本身发出的时刻；不传则用批次 `sentAt` 兜底 |
| `originalTransactionId` | 记录 | 否 | string \| `null` | 退款/还款场景下由模块 1 带回的原账单 id；普通记账传 `null` |
| `rawText` | 记录 | 是 | string | 原始输入文本（语音转写结果也算） |
| `modality` | 记录 | 是 | `"text"` \| `"voice"` \| `"image"` | 输入形态 |
| `sourceRef` | 记录 | 否 | string \| `null` | 语音/图片文件路径，**不要把文件内容 base64 塞进 JSON** |
| `confidence` | 记录 | 否 | number 0–1 \| `null` | 模块 1 对整条抽取的置信度，仅作参考 |
| `idempotencyKey` | 记录 | 是 | string | **同一笔重发必须相同**，模块 2 据此去重 |
| `repaymentPart` | 记录 | 否 | `"principal"` \| `"interest"` \| `"mixed"` \| `null` | 贷款还款的本金/利息属性，仅作提示；`interest` 表示纯利息支付，不进入中性还款流程；不传时按关键词兜底 |
| `principalCents` | 记录 | 否 | integer ≥ 0 \| `null` | 本次还款中的本金（分）；与 `interestCents` 之和必须等于 `yuanToCents(amount)` |
| `interestCents` | 记录 | 否 | integer ≥ 0 \| `null` | 本次还款中的利息（分）；只生成类别 13 的支出，不参与剩余本金计算 |

> **还款拆分字段校验**：
>
> - `mixed` 时 `principalCents` / `interestCents` 必填，且 `principalCents + interestCents === yuanToCents(amount)`；
> - `repaymentPart='interest'` 时 `principalCents` 为空或 `0`；`repaymentPart='principal'` 时 `interestCents` 为空或 `0`；
> - 只给 `principalCents` 与 `interestCents`、未给 `repaymentPart` 时按 `mixed` 处理；
> - 只给一个分字段时，`amount` 必须等于该字段；
> - `mixed` 且 `amount=null` → `INVALID_BATCH`（`field: records[i].amount`）；
> - 普通消费/退款传这些字段 → `INVALID_BATCH`（`field: records[i].principalCents`）；
> - `principalCents > outstandingCents` → `INVALID_BATCH`（`field: records[i].principalCents`）；
> - 显式字段与文本冲突时以显式字段为准。
>
> **本金规范化与落库**：
>
> ```text
> effectivePrincipalCents =
>   principalCents                     // 显式给出
>   interest 且未给本金时 0             // 纯利息，不写中性还款记录
>   未拆分但按还款处理时 yuanToCents(amount)
> ```
>
> 落库 `principal_cents = effectivePrincipalCents`，**不得因客户端省略字段而写 `NULL`**；`mixed` 缺任一项直接拒绝，不自动猜。

> **关于 `direction` 可以传 `null`**：`null` 只出现在**入站**，含义是「模块 1 没有判定」，不是脏数据。模块 2 收到后按优先级解析：类别能识别就用类别 kind 推断；类别也识别不出时兜底到「其他」并按 `expense` 推断。`MISSING_DIRECTION` 保留但当前不可达（见 §1.5），因此 **`transactions.direction` 是非空字段，入库前方向必然已经确定**，不存在把 `null` 写进库的路径。
>
> 不让模块 1 强制填写方向，是因为它只能靠猜：猜错会直接污染预算与统计（支出一旦记成收入，当月超支判断就失效），而传 `null` 最多触发一次推断或追问，代价小得多。

> **类别 kind / direction / entry_type 矩阵（v1.17，#158）**：
>
> | 类别 kind | 类别 direction | 可产生的 entry_type | 是否计入收支 |
> |---|---|---|---|
> | `expense` | `expense` | `normal`（消费、贷款利息）；`refund`（退款中性） | `normal` 计入支出 |
> | `income` | `income` | `normal`（工资、转账、其他收入等） | `normal` 计入收入 |
> | `liability` | `income` | `loan`（贷款/借款到账） | 不计入 |
> | `liability` | `expense` | `repayment`（本金还款） | 不计入 |
>
> - 账本的 `direction` 表示**现金流方向**（到账为 `income`、付出为 `expense`），**不再直接等于收支口径**；统计/预算/审计只认 `entry_type='normal' AND status='confirmed'`。
> - 负债类别禁止产生 `normal` 或 `refund`：贷款/借款到账固定 `loan`，本金还款固定 `repayment`；利息仍是 `expense` 类别下的 `normal` 支出。
> - `repayment` 的 `principal_cents` 表示本次归还本金（未拆分时等于金额），用于扣减 §2.16 的剩余本金；利息不进入中性还款。
> - 非负债类别的 `direction` 必须等于其 `kind`；负债类别的 `direction` 必填且只能为 `income`（loan/borrowing）或 `expense`（还款类）。


### 1.4 结果格式

模块 2 返回（HTTP 响应体，或与输入同名的 `.result.json`）：

```jsonc
{
  "batchId": "b_20261115_001",
  "results": [
    {
      "recordId": "r_001",
      "status": "confirmed",
      "transactionId": "tx_01J9Z8Q3K7",
      "matchedTransactionId": null,
      "direction": "expense",
      "occurredAt": "2026-11-14T09:12:00+08:00",
      "category": { "id": 1, "name": "餐饮", "kind": "expense" },
      "confidence": 0.92,
      "feedback": []
    }
  ]
}
```

`matchedTransactionId`：退款/还款匹配到的原账单 id；未匹配或普通手工记账为 `null`；超额退款/还款派生的普通收支记录保留原单 id。

`interestTransactionId`：本次还款产生的利息记录 id；无利息为 `null`。

`status` 四种取值：

| status | 含义 | 模块 1 该做什么 |
|---|---|---|
| `confirmed` | 已入库 | 展示成功；`feedback` 里的 warning 可以转成轻提示 |
| `pending_followup` | 未入库，信息不全 | **按 `feedback` 逐项追问用户**，拿到答案后原样重发同一条记录（同 `idempotencyKey`） |
| `duplicate` | 重复提交 | 按成功处理，直接用返回的 `transactionId`，**不要报错** |
| `rejected` | 放弃处理 | 提示用户手动补录或稍后重试 |

### 1.5 反馈码（`feedback[]`）

```jsonc
"feedback": [
  { "field": "amount", "code": "MISSING_AMOUNT", "severity": "blocking" },
  { "field": "merchant", "code": "MERCHANT_DEFAULTED", "severity": "warning" },
  { "field": "category", "code": "LOW_CONFIDENCE_CATEGORY", "severity": "warning",
    "candidates": [ { "id": 1, "name": "餐饮" }, { "id": 3, "name": "购物" } ] }
]
```

> `candidates` 为可选字段，最多 3 个，仅 `LOW_CONFIDENCE_CATEGORY` 携带；其余码不需要。

| code | 触发条件 | 严重度 | 模块 1 建议话术（文案可改，语义别变） |
|---|---|---|---|
| `MISSING_AMOUNT` | 金额空/0/负 | blocking | 「这笔大概花了多少钱？」 |
| `MISSING_TIME` | 时间缺失（首轮） | blocking | 「这是哪天的消费？」 |
| `FUTURE_TIME` | 时间超过当前时间 **5 分钟**（容忍时钟偏差，首轮） | blocking | 「这个时间是未来的，是不是记错了？」 |
| `MISSING_DIRECTION` | 方向和类别都判不出 | blocking | 「这笔是支出还是收入？」 |
| `CATEGORY_KIND_MISMATCH` | 方向与类别冲突（首轮） | blocking | 「你说是支出，但类别是工资，以哪个为准？」 |
| `LOW_CONFIDENCE_CATEGORY` | 分类置信度 < 0.75 | warning | 「我把它归到了其他，可以帮我选个类别吗？」（附 `candidates`） |
| `MERCHANT_DEFAULTED` | 商户缺失 | warning | 「商户我填了未知账号，要补吗？」 |
| `TIME_DEFAULTED_TO_CHAT_TIME` | 时间追问不清，已回退聊天时间 | warning | 「时间我按你发消息的时间记了」 |
| `DIRECTION_FORCED_BY_CATEGORY` | 冲突二次以类别为准 | warning | 「按类别记成了收入」 |
| `DUPLICATE_RECORD` | 幂等键重复 | warning | 「这笔已经记过了」 |
| `MISSING_ORIGINAL_TRANSACTION` | 退款/还款但缺少原账单 id（首轮） | blocking | 「这笔退款对应哪一笔账单？请从账单列表重新选择原账单（originalTransactionId）」 |
| `ORIGINAL_NOT_FOUND` | 带了原账单 id 但不存在、已作废或非 normal（首轮） | blocking | 「没找到这笔原账单，请从账单列表重新选择」 |
| `REFUND_RECORDED_NEUTRAL` | 退款已记录为中性，匹配到原账单 | warning | 「已记录为中性，不计入收支；原账单已自动作废」 |
| `REPAYMENT_RECORDED_NEUTRAL` | 还款已记录为中性，匹配到原账单 | warning | 「已记录为中性，不计入收支；原贷款已标记结清（settled_at）」 |
| `ORIGINAL_NOT_FOUND_RECORDED` | 未匹配到原账单，已归入「其他/其他收入」 | warning | 「没找到原账单，已记为其他且不计收支」 |
| `ORIGINAL_AMOUNT_ADJUSTED` | 退款金额小于原账单，已把原账单金额改为剩余金额（v1.5 仅退款；v1.4 历史还款也使用） | warning | 「已按差额调整原账单金额」 |
| `REFUND_EXCESS_AS_INCOME` | 退款金额大于原账单，多余部分已计入收入 | warning | 「超出原账单的部分已计入收入」 |
| `REPAYMENT_EXCESS_AS_EXPENSE` | **deprecated**：v1.5 起还款本金超额返回 `INVALID_BATCH`；该码仅解释 v1.4 历史回执 | warning | 「超出贷款本金的部分已计入支出」 |
| `ORIGINAL_TRANSACTION_AGED` | 原账单距今超过 365 天，仍匹配成功 | warning | 「这笔原账单较早，请确认」 |
| `PARTIAL_REPAYMENT_RECORDED` | 贷款部分还款，尚未结清 | warning | 「已记录本次还款，贷款尚未结清」 |
| `AMBIGUOUS_LOAN_PAYMENT` | 本金/利息无法区分 | blocking | 「这笔是还本金还是还利息？」 |
| `ORIGINAL_ALREADY_SETTLED` | 原贷款已结清 | blocking | 「这笔贷款已结清，无需再还款」 |

> `MISSING_DIRECTION`：兜底到「其他」视为类别识别成功，**不返回该码**；该码保留但当前不可达，存废由 issue #12 决议。
>
> 中性记录的方向固定：退款为 `income`、还款为 `expense`；`direction_source` 记 `category`（方向由 `entry_type` 推导，不取原账单方向）。

### 1.6 追问轮次怎么算

- 追问轮次由模块 2 用 `idempotencyKey` 维护（存数据库），**模块 1 不需要传轮次**。
- 同一笔重发时：`idempotencyKey` 不变，已确认的字段填上，**未确认的字段继续传 `null`**。
- 第 2 轮起，如果时间仍为空或在未来，模块 2 会用 `chatAt`（或批次 `sentAt`）兜底入库，并回 `TIME_DEFAULTED_TO_CHAT_TIME`。
- 同一笔最多追问 **2 次**：第 1、2 次提交返回 `pending_followup`；第 3 次提交仍无法解决时返回 `rejected`，模块 1 提示用户手动补录。轮次由模块 2 按幂等键维护。
- 幂等重发时，`feedback` **按原样返回**（保留 `field`、`severity` 与 `candidates`），不得只回 `code`；模块 2 需在 `intake_log` 中保存完整 feedback 对象。
- 派生记录使用独立幂等键：中性本金记录用 `${idempotencyKey}`，利息记录用 `${idempotencyKey}#interest`，退款超额记录用 `${idempotencyKey}#excess`。重发按主幂等键返回 `duplicate`，并回显 `interestTransactionId`。

### 1.7 模块 1 必须守的三条

1. **空就是 `null`**，不要用 `0`、`""`、`"未知"` 填充——模块 2 靠 `null` 判断「缺失」，填了假值会被当成真实数据。
2. **金额传元、不要传分**，也不要自己四舍五入到整数。
3. **重发必带原 `idempotencyKey`**，否则同一笔会被记两次；模块 2 无法替你纠正。

### 1.8 原账单匹配（1D）

退款/还款只接受显式 `originalTransactionId`，**不做**按金额/日期的自动匹配，也不设固定时间上限。匹配规则：

- 原账单 `occurredAt` 在未来（`Date.parse(original.occurredAt) > now`）→ 按 `ORIGINAL_NOT_FOUND` 处理；
- 原账单距今超过 365 天：warning `ORIGINAL_TRANSACTION_AGED`，仍允许继续；
- 按 id 查询保留「已结清」信息，不因 `settled_at` 非空而隐藏：
  - 存在但已结清 → `ORIGINAL_ALREADY_SETTLED`（blocking）；
  - 不存在、跨用户或已作废 → `ORIGINAL_NOT_FOUND`（blocking）；
  - 已结清与「不存在/跨用户/已作废」必须区分，不能合并成 `ORIGINAL_NOT_FOUND`。

---

## 2. 模块 3 → 模块 2：查询调用

### 2.1 原则

模块 3 **只做两件事**：把用户问题解析成参数、把返回结果转成话术。**不要自己算金额、不要自己推时间范围、不要自己分类。**

### 2.2 统计查询 `GET /api/stats`

| 参数 | 必填 | 取值 | 说明 |
|---|---|---|---|
| `dimension` | 是 | `day` \| `month` \| `year` \| `recent7` | 时间维度 |
| `date` | dimension=day 时必填 | `YYYY-MM-DD` | 精确到某天 |
| `month` | dimension=month 时必填 | `YYYY-MM` | 精确到某月 |
| `year` | dimension=year 时必填 | `YYYY` | 精确到某年 |
| `breakdownBy` | 否 | `category` | 同时按类别拆分 |
| `direction` | 否 | `all`（默认）\| `expense` \| `income` | 收支过滤 |
| `categoryIds` | 否 | `1,2` | 限定类别；逗号分隔正整数，去重后最多 50 个（超限返回 `422 INVALID_QUERY_PARAM`，`field: "categoryIds"`），空串视为未传 |
| `order` | 否 | `asc` \| `desc` | 桶/类别的排序方向 |

- `dimension=recent7` **不接受** `date/month/year`，固定 `[今天-6, 今天]`，固定 7 个日桶（空日补 0）。
- 精确模式（day/month/year）返回 **1 个桶**，`summary` 与 `buckets[0]` 数值相同。
- **统计只包含 `entry_type='normal'` 的记录**：退款/还款等中性记录会保留，但不计入 `expenseCents / incomeCents / netCents / count`。

响应：

```jsonc
{
  "dimension": "month",
  "range": { "start": "2026-11-01", "end": "2026-11-30" },
  "direction": "all",
  "summary": {
    "expenseCents": 268400,
    "incomeCents": 800000,
    "netCents": 531600,
    "count": 23,
    "topCategory": { "categoryId": 1, "name": "餐饮", "totalCents": 98000, "ratio": 0.365 }
  },
  "buckets": [
    {
      "period": "2026-11",
      "expenseCents": 268400,
      "incomeCents": 800000,
      "netCents": 531600,
      "count": 23,
      "categories": [
        { "categoryId": 1, "name": "餐饮", "kind": "expense", "custom": false,
          "color": "#F97316", "totalCents": 98000, "count": 11, "ratio": 0.365 }
      ]
    }
  ],
  "meta": {
    "unit": "cent",
    "basis": { "dateField": "occurred_date", "timezone": "Asia/Shanghai", "includeVoid": false },
    "generatedAt": "2026-11-15T22:10:00+08:00",
    "isEmpty": false
  }
}
```

模块 3 使用约定：

- **金额字段全部是「分」**（`meta.unit = "cent"`），展示前除以 100。
- `netCents = incomeCents - expenseCents`，可为负，**不要叫「余额」**。
- `netCents` 是「**项目收支净额（排除中性本金还款）**」，不等于现金流，也不等于损益；贷款本金仍记收入，真正的现金流/负债模型留给后续 `loans` 维度。
- `ratio` 分母是**同方向**合计：支出类别 ÷ `expenseCents`，收入类别 ÷ `incomeCents`。
- `meta.isEmpty = true` 时回答「这个月还没有记录」，而不是「花了 0 元」。`meta.isEmpty` 依据**区间内是否有任何记录（含中性记录）**，并跟随 `direction` / `categoryIds` 筛选；它不等同于 `summary.count === 0`。`meta.isEmpty` 只表示**区间内没有任何记录**（含退款/还款中性记录），因此可能与 `summary.count = 0` 同时出现「有记录但无收支」的情况。
- 想回答「哪类花得最多」，直接读 `summary.topCategory`，不要遍历 `buckets` 自己排。

### 2.3 账单一览 `GET /api/transactions`

| 参数 | 说明 |
|---|---|
| `categoryId` | 按类别筛选 |
| `categoryIds` | 可选（v1.14 新增）；逗号分隔的正整数，如 `1,2,5`；与 `categoryId` 互斥，同时传入返回 `422 INVALID_QUERY_PARAM`（`field: "categoryIds"`）；空串视为未传，非法项返回 `422 INVALID_QUERY_PARAM`；重复 id 去重后最多 50 个，超过返回 `422 INVALID_QUERY_PARAM`（`field: "categoryIds"`），未超限时按 `transactions.category_id IN (...)` 过滤 |
| `from` / `to` | `YYYY-MM-DD`，闭区间 |
| `direction` | `expense` \| `income`，默认全部 |
| `limit` | 默认 20，上限 100 |
| `entryType` | 默认 `normal`；可选 `all`（含退款/还款/贷款到账记录）、`refund`、`repayment`、`loan`（v1.17 新增，贷款/借款到账） |
| `keyword` | 可选（v1.10 新增）；按 `merchant` 或完整 `transactions.note` 子串模糊匹配（不搜 `category.name`）。先 `trim`，空串/纯空白视为未传，按 Unicode code point 上限 50（51 及以上返回 `422 INVALID_QUERY_PARAM`，`field: "keyword"`）；重复参数或非字符串沿用 `firstValue` 取首值，仍非字符串按未传处理 |
| `cursor` | 上一页返回的 `nextCursor`，首页不传 |

```jsonc
{
  "filter": { "categoryId": 1, "categoryIds": null, "from": "2026-11-01", "to": "2026-11-30", "direction": "expense", "entryType": "normal", "keyword": null },
  "summary": { "count": 23, "expenseCents": 98000, "incomeCents": 0 },
  "items": [
    { "id": "tx_...", "amountCents": 3250, "merchant": "瑞幸咖啡",
      "rawText": "下午瑞幸咖啡生椰拿铁", "rawTextTruncated": false,
      "occurredAt": "2026-11-14T12:30:00+08:00", "occurredDate": "2026-11-14",
      "direction": "expense",
      "category": { "id": 1, "name": "餐饮", "color": "#F97316", "icon": "🍜" },
      "sourceModality": "image", "sourceRef": "uploads/2026/11/r.jpg",
      "entryType": "normal", "settledAt": null, "matchedTransactionId": null,
      "categoryConfidence": 0.92, "status": "confirmed", "anomalyFlag": false, "anomalyReason": null }
  ],
  "page": { "limit": 20, "hasMore": true, "nextCursor": "MjAyNi0xMS0xNFQxMjozMDowMCswODowMHx0eF8wMUo5WjhRM0s3" },
  "meta": { "unit": "cent", "isEmpty": false }
}
```

- `summary` 是**整个筛选集**的合计，不是本页；
- `categoryIds`（v1.14）：与 `categoryId` 互斥；仅筛选 `category_id` 命中集合的账单，`category_id` 为 `NULL` 的账单不会命中；与其他筛选条件取交集，`summary` / `meta.isEmpty` / 游标分页均按该筛选集计算；响应 `filter.categoryIds` 回显去重后的数组，未传时为 `null`。
- `summary` **恒只统计 `entry_type='normal'` 且满足 `entryType` 筛选**的记录，中性记录只出现在 `items` 中；因此 `entryType=all` 或 `entryType=refund` 时，`summary.count` 可能与 `items` 条数不一致，金额字段也不含中性记录。
- `keyword` 匹配口径（v1.10）：SQLite `LIKE` 对 ASCII 大小写不敏感、对中文按字面；先转义 `\` 再转义 `%` 和 `_`，参数化使用 `(t.merchant LIKE ? ESCAPE '\' OR t.note LIKE ? ESCAPE '\')` 并与其他筛选条件 `AND`；匹配数据库完整 `transactions.note`（命中位置在第 200 code point 之后仍返回并计入 `summary`）；本轮接受单用户演示规模的前导 `%` 全表扫描，不做 FTS。
- `items[].rawText` 与 `items[].rawTextTruncated`（v1.10）：`rawText` 对应入库原文快照（`transactions.note`，后续 `PATCH /api/transactions/:id` 不更新 `note`）；响应统一先 `trim`，空串/纯空白与历史无备注归一为 `null`，非空时按 Unicode code point 截断至前 200 字符（不含省略号）；`rawTextTruncated` 基于同一个 `trim` 后文本判断是否超过 200（`rawText` 为 `null` 时固定 `false`）。**命中依据是完整 `transactions.note`，`rawText` 仅作展示前缀，首版不新增 snippet/offset。**
- `meta.isEmpty`：按**当前筛选后的结果集**是否为空计算（随 `keyword`、`categoryId`、`categoryIds`、`from`、`to`、`direction`、`entryType` 同步收窄）；当 `entryType=all` 且仅命中中性记录时，`items` 非空、`meta.isEmpty=false`、`summary.count=0`，模块 3 应回答「有相关记录，但不计入收支」（不得报 0 元）；当 `filter.keyword !== null && meta.isEmpty === true` 时，模块 3 应回答未找到相关账单（不得回答「这个月还没有记录」）。
- `loan`（v1.17）：`entry_type='loan'` 的贷款/借款到账记录，`direction` 恒为 `income`、`category.kind` 为 `liability`，不计入 `summary` 与统计/预算；还款匹配时可作为 `repayment` 的原单（`matchedTransactionId` 指向它）。
- `matchedTransactionId`（v1.6 新增）：退款/还款记录（`entryType` 为 `refund`/`repayment`）匹配到的原账单 id，与 §1.4 入站回执的 `matchedTransactionId` 语义一致；派生的普通收支记录（如超额退款收入）如果已关联原单，同样返回该 id。没有关联时返回 `null`。
- `anomalyFlag` / `anomalyReason`（v1.16）：仅对 `status='confirmed'`、`entry_type='normal'`、`direction='expense'` 的账单判定。基线取同一用户、同一类别在账单所属月之前最近 `AUDIT_BASELINE_MONTHS`（默认 3）个自然月内的普通支出单笔金额；至少 `AUDIT_MIN_BASELINE_MONTHS`（默认 2）个不同月份且至少 3 笔时才判定。`deltaCents = amountCents - medianCents`，`deltaPercent = deltaCents / medianCents × 100`（保留 1 位小数）；同时满足 `deltaCents >= AUDIT_EXPENSE_MIN_DELTA_CENTS` 且 `deltaPercent >= AUDIT_EXPENSE_MIN_PERCENT` 时 `anomalyFlag=true`，否则为 `false`。`anomalyReason` 为 `null` 或 `{ "code": "amount_above_category_median", "categoryId": 1, "medianCents": 12000, "deltaCents": 18000, "deltaPercent": 150.0, "baselineMonthCount": 3, "baselineTransactionCount": 3 }`；导入新账单、PATCH 金额/类别/日期后重算该账单，作废时清除，不回填历史存量。
- 游标分页：列表按 `occurred_at DESC, id DESC` 排序；`cursor` 仅编码 `occurred_at|id`（base64url，服务端解析为 `(occurred_at < ? OR (occurred_at = ? AND id < ?))` 做同日精确翻页，兼容历史非 `+08:00` 偏移），不绑定筛选条件，对客户端保持不透明；把 `nextCursor` 原样回传，不要自己拼 `offset`，也不要尝试解码后自行拼接。**任何筛选条件变化（含 `keyword`）必须重置游标**，翻页时每页重复全部当前筛选参数。

### 2.4 类别字典 `GET /api/categories`

```jsonc
[ { "id": 1, "name": "餐饮", "kind": "expense", "direction": "expense",
    "liabilityType": null, "isPreset": true,
    "color": "#F97316", "icon": "🍜", "isActive": true },
  { "id": 12, "name": "贷款", "kind": "liability", "direction": "income",
    "liabilityType": "loan", "isPreset": true,
    "color": "#0EA5E9", "icon": "🏦", "isActive": true } ]
```

模块 3 解析「吃饭」「打车」时用这张表的 `name` 和 `id` 做映射，**不要在前端或话术里硬编码 ID**。

- `kind`（v1.17）：`expense` / `income` / `liability`；`liability` 表示贷款、借款、本金还款等**负债类**类别。
- `direction`（v1.17）：该类别账单的现金流方向（`expense` / `income`）；非负债类别必须与 `kind` 一致，负债类别为 `income`（贷款/借款到账）或 `expense`（本金还款）。
- `liabilityType`（v1.17）：仅负债类别有值，`loan`（贷款）或 `borrowing`（借款）；本金还款等非到账类为 `null`。
- 创建/更新类别时（§2.7），`kind='liability'` 必须显式传 `direction`，可传 `liabilityType`；`kind` 为 `expense`/`income` 时 `direction` 必须等于 `kind`；违反返回 `422 INVALID_QUERY_PARAM`（`field: "direction"` / `field: "liabilityType"`）。

### 2.5 预算状态 `GET /api/budgets?month=2026-11`（模块 4 提供）

```jsonc
[ { "id": 1, "scope": "total", "category": null, "amountCents": 300000,
    "spentCents": 268400, "remainingCents": 31600, "usageRatio": 0.895, "level": "near",
    "alertThresholds": [80, 100] } ]
```

- `level`：`normal` / `near`（≥80%）/ `over`（≥100%）；
- `category` 统一为 `{ "id": 1, "name": "餐饮" }` 或 `null`；`scope=total` 时必为 `null`，且不返回 `kind`/`color`/`icon`；
- `spentCents` 只统计 `direction='expense'`、`entry_type='normal'`、`status='confirmed'` 的账单，按 `occurred_date` 的 `Asia/Shanghai` 自然月聚合；
- `remainingCents = amountCents - spentCents`，允许为负；
- `alertThresholds` 为该预算已保存的阈值，去重升序；空数组表示关闭该预算的提醒；该字段随 `GET`/`PUT` 返回，便于前端回显。

### 2.6 错误格式

```jsonc
{ "error": { "code": "INVALID_DIMENSION_PARAM", "message": "dimension=day 需要 date 参数", "field": "date" } }
```

| code | HTTP | 场景 |
|---|---|---|
| `INVALID_BATCH` | 400 | 批次缺必填字段 |
| `INVALID_DIMENSION_PARAM` | 422 | dimension 与参数不匹配 |
| `INVALID_QUERY_PARAM` | 422 | 查询参数非法（分页、筛选、游标等） |
| `CATEGORY_NOT_FOUND` | 404 | 类别不存在 |
| `CATEGORY_IN_USE` | 409 | 删除有数据的类别，返回 `counts` |
| `TRANSACTION_NOT_FOUND` | 404 | 账单不存在，`field` 为 `id` |
| `RECEIPT_NOT_FOUND` | 404 | 账单的原始小票不可用，`field` 为 `receipt` |
| `CATEGORY_NAME_TAKEN` | 409 | 同一 `kind` 下类别重名 |
| `CATEGORY_PRESET_PROTECTED` | 403 | 尝试删除或迁移预设类别 |
| `CATEGORY_KIND_MISMATCH` | 409 | 迁移类别（`reassign`）时，目标类别 `kind` 与账单 `direction` 不一致 |
| `BUDGET_NOT_FOUND` | 404 | 预算不存在 |
| `BUDGET_CONFLICT` | 409 | 迁移预算时目标类别同月已有预算，`details` 返回冲突双方预算 id |
| `INVALID_UPLOAD` | 400 / 413 / 415 | M1 上传空文件或缺少 `file`（400）、超过大小/时长限制（413）、MIME 或文件魔数不匹配（415） |
| `INVALID_CAPTURE_INPUT` | 422 | M1 抽取入参非法：`pendingFeedback` 未知/废弃码、`mode`/`modality`/`sentAt`/`sourceRef` 非法、文本超过 4000 字符 |
| `INVALID_ASSISTANT_INPUT` | 422 / 413 | AI 助手对话请求体非法（422：`messages` 为空/超 20 条/末条非 `user`、`content` 超 1000 字符、`sentAt` 非法、非合法 JSON）或请求体超过 1 MiB（413，`field: "body"`） |
| `CAPTURE_EMPTY_RECOGNITION` | 422 | 语音转写为空或小票模糊，未识别出任何记账信息 |
| `AI_UPSTREAM_ERROR` | 502 / 503 | AI 服务未配置（503）、上游超时/HTTP 错误或模型输出多次校验失败（502） |
| `UNAUTHORIZED` | 401 | 缺少/错误的鉴权头或会话失效 / 账号密码错误 |
| `INVALID_AUTH_INPUT` | 422 | 认证入参非法（用户名格式、密码规则、昵称长度或请求体格式不符合 §2.14.13） |
| `AUTH_USERNAME_TAKEN` | 409 | 用户名已被占用（大小写不敏感） |
| `AUTH_RATE_LIMITED` | 429 | 登录/注册连续失败触发限流（`details.retryAfterSec` 返回冷却秒数） |
| `AUTH_REGISTRATION_DISABLED` | 403 | 管理员关闭了自助注册（`AUTH_ALLOW_REGISTER=false`） |
| `AUTH_SESSION_NOT_FOUND` | 404 | 目标设备会话不存在或不属于当前用户 |
| `FORBIDDEN` | 403 | Cookie 会话跨站写请求（`Origin` 校验未通过），或普通注册用户尝试修改全站类别（§2.14.12） |
| `INTERNAL_ERROR` | 500 | 未捕获异常，返回通用错误信息 |

> 错误响应可选携带 `details` 字段承载结构化附加信息，例如 `CATEGORY_IN_USE` 的 `counts`：
>
> ```jsonc
> { "error": { "code": "CATEGORY_IN_USE", "message": "该类别下还有 12 笔账单", "field": "categoryId",
>              "details": { "counts": { "transactions": 12, "budgets": 1, "rules": 3 } } } }
> ```

> `CATEGORY_KIND_MISMATCH` 同时存在于 §1.5（记录级反馈码，`blocking`）与本节（接口级错误码，409），二者分层独立，**不得互相替代**：入站冲突仍按 §1.5 返回反馈码，不得直接抛 409。

---

## 2.7 类别管理

| 方法 | 路径 | 成功码 | 说明 |
|---|---|---|---|
| POST | `/api/categories` | 201 | 创建自定义类别 |
| PATCH | `/api/categories/:id` | 200 | 改名 / 颜色 / 图标 / 关键词 / 方向 / 负债类型 / 停用 |
| DELETE | `/api/categories/:id` | 204 | 删除自定义类别（无响应体） |
| POST | `/api/categories/:id/reassign` | 200 | 批量迁移账单、预算与学习规则到目标类别 |

```jsonc
// 创建（ID 12/13/16/17 已被预设占用，自定义类别从 18 起自增）
POST /api/categories
{ "name": "宠物", "kind": "expense", "color": "#0EA5E9", "icon": "🐱",
  "keywords": ["狗粮", "猫粮"], "sortOrder": 20 }
→ 201 { "id": 18, "name": "宠物", "kind": "expense", "color": "#0EA5E9",
        "icon": "🐱", "isPreset": false, "isActive": true }

// 修改：kind 创建后不可变，传 kind 返回 422
PATCH /api/categories/18
{ "name": "宠物开销", "color": "#0284C7", "isActive": false }
→ 200 { "id": 18, "name": "宠物开销", "kind": "expense", "color": "#0284C7",
        "icon": "🐱", "isPreset": false, "isActive": false }

// 删除：成功 204 无响应体；有引用返回 409
DELETE /api/categories/18
→ 204
→ 409 { "error": { "code": "CATEGORY_IN_USE", "message": "类别下还有账单", "field": "categoryId",
                    "details": { "counts": { "transactions": 10, "budgets": 1, "rules": 3 } } } }

// 迁移：账单、预算、学习规则一起迁到目标类别
POST /api/categories/18/reassign
{ "targetCategoryId": 5 }
→ 200 { "targetCategoryId": 5, "movedTransactions": 12, "movedBudgets": 1, "movedRules": 3 }
```

规则：

- 预设类别（`isPreset=true`）只能停用，删除或作为 `POST /reassign` 的源均返回 `403 CATEGORY_PRESET_PROTECTED`；
- 同一 `kind` 下类别名唯一，重名返回 `409 CATEGORY_NAME_TAKEN`；
- `PATCH` 不允许修改 `kind`：`kind` 创建后不可变，传入返回 `422 INVALID_QUERY_PARAM`（`field: kind`）；
- 删除前统计三类引用：`counts.transactions` **包含 `status='void'` 的已作废账单**（作废只改状态，仍保留 `category_id` 引用）；`counts.budgets`、`counts.rules` 同样统计全部引用；
- 仅当 `transactions`、`budgets`、`rules` 三项计数**全部为 0** 时才允许删除；否则返回 `409 CATEGORY_IN_USE` 并带 `counts`；
- `rules > 0` 同样返回 `409 CATEGORY_IN_USE`；只有 `POST /reassign` 会迁移学习规则，删除不会清理规则；
- `POST /reassign` 同时迁移 `transactions`（含已作废账单）、`budgets`、`user_category_rules`；
- 迁移学习规则时，若目标类别已有同 `(user_id, pattern)` 规则，**保留目标规则并删除源规则**，`hit_count` 合并到目标规则，不返回冲突；
- `reassign` 的目标类别必须存在且 `isActive=true`，不存在返回 `404 CATEGORY_NOT_FOUND`，已停用返回 `422 INVALID_QUERY_PARAM`；
- 迁移时若目标类别在同一月份已有预算，返回 `409 BUDGET_CONFLICT`，`details` 给出 `{ sourceBudgetId, targetBudgetId, month }`，**不做静默合并**；
- `reassign` 的 `targetCategoryId` 的 `kind` 必须与账单 `direction` 一致，否则返回 `409 CATEGORY_KIND_MISMATCH`；
- `reassign` 的校验与三类更新（`transactions`、`budgets`、`user_category_rules`）在**同一个数据库事务**内执行；目标类别不存在、`kind` 冲突或预算冲突任一项失败时**整体回滚**，不允许出现部分迁移；
- 停用类别（`isActive=false`）不再参与自动分类，历史账单仍正常展示；
- 自定义类别与预设类别一样参与自动分类；`kind` 可为 `expense` / `income` / `liability`（v1.17 起）。
- `kind=liability` 时必须显式传 `direction`（`income` 或 `expense`）；`liabilityType` 只能为 `loan` / `borrowing` 且必须搭配 `direction=income`，`direction=expense` 的本金还款不带 `liabilityType`；
- 预设类别的 `name/color/icon/keywords/sortOrder/direction/liabilityType` 均不可修改，只能停用；`PATCH` 传入返回 `403 CATEGORY_PRESET_PROTECTED`。

## 2.8 预算写入

| 方法 | 路径 | 成功码 | 说明 |
|---|---|---|---|
| PUT | `/api/budgets` | 200 | 新增或修改月度预算（幂等覆盖） |
| DELETE | `/api/budgets/:id` | 204 | 删除预算（无响应体） |

```jsonc
PUT /api/budgets
{ "month": "2026-11", "scope": "category", "categoryId": 1,
  "amountCents": 100000, "alertThresholds": [80, 100] }
→ 200 { "id": 7, "scope": "category", "category": { "id": 1, "name": "餐饮" },
        "amountCents": 100000, "spentCents": 98000, "remainingCents": 2000,
        "usageRatio": 0.98, "level": "near", "alertThresholds": [80, 100] }

DELETE /api/budgets/7
→ 204
```

规则：

- `GET` / `PUT` 的响应顶层都包含上例全部字段，`id` 供 `DELETE` 使用；
- `scope=total` 时 `categoryId` 必须为 `null`；`scope=category` 必须提供 `categoryId`，否则 `422 INVALID_QUERY_PARAM`；
- `scope=category` 时目标类别必须存在且 `kind='expense'`；不存在返回 `404 CATEGORY_NOT_FOUND`，收入类别返回 `422 INVALID_QUERY_PARAM`（`field: categoryId`）；
- `amountCents` 必须是**正整数**（单位分，且 > 0），非法返回 `422 INVALID_QUERY_PARAM`（`field: amountCents`）；
- `alertThresholds` 为 **1–200 的整数数组**，去重后升序存储，最多 5 个，缺省 `[80, 100]`；**空数组表示关闭该预算的提醒**（不写入任何告警）；越界、非整数或超过 5 个返回 `422 INVALID_QUERY_PARAM`（`field: alertThresholds`）。该范围与 `budget_alerts.threshold` 的 `CHECK (BETWEEN 1 AND 200)` 保持一致；
- 同一 `(month, scope, categoryId)` 幂等覆盖，不产生重复预算，响应始终包含预算 `id`，供 `DELETE /api/budgets/:id` 使用；
- 删除不存在的预算返回 `404 BUDGET_NOT_FOUND`；删除成功返回 `204` 无响应体；
- 预算读写接口不使用 `409`；`BUDGET_CONFLICT` 只用于类别迁移（§2.7）的目标同月预算冲突；
- 本期不提供告警查询端点；告警由 `PUT /api/budgets` 触发；M2 账单写操作接入（#38）后，由 `recalcBudgetForTransaction` / `recalcBudgetsForMonth` 在账单写入/变更后触发，写入 `budget_alerts` 供后续通知模块消费。

## 2.9 账单纠错

| 方法 | 路径 | 说明 |
|---|---|---|
| PATCH | `/api/transactions/:id` | 修改分类 / 金额 / 商户 / 时间 |
| POST | `/api/transactions/:id/void` | 软作废（统计与预算排除） |

```jsonc
PATCH /api/transactions/tx_xxx
{ "categoryId": 3, "amountCents": 2500, "merchant": "某商户",
  "occurredAt": "2026-11-14T12:00:00+08:00" }
→ 200 { "id": "tx_xxx", "direction": "expense", "amountCents": 2500, "merchant": "某商户",
        "occurredAt": "2026-11-14T12:00:00+08:00", "status": "confirmed",
        "category": { "id": 3, "name": "购物" } }

POST /api/transactions/tx_xxx/void
{ "reason": "退款" }
→ 200 { "id": "tx_xxx", "status": "void" }
```

字段与校验：

| 字段 | 规则 |
|---|---|
| `categoryId` | 必须存在，否则 `404 CATEGORY_NOT_FOUND`；允许改到另一侧 `kind`，此时按副作用翻转 `direction` 并重算预算 |
| `amountCents` | 正整数（`> 0`），否则 `422 INVALID_QUERY_PARAM`（`field: amountCents`） |
| `merchant` | 非空字符串，最长 100 字符；传 `null` 或空串返回 `422 INVALID_QUERY_PARAM`（不允许清空） |
| `occurredAt` | 必须是真实日历日期且带时区偏移，否则 `422 INVALID_QUERY_PARAM`（`field: occurredAt`） |

规则：

- PATCH 请求体必须是普通对象，且至少包含 `categoryId` / `amountCents` / `merchant` / `occurredAt` 之一，否则 `422 INVALID_QUERY_PARAM`（`field: body`）；
- 仅 `status='confirmed'` 的账单可修改；已作废账单返回 `422 INVALID_QUERY_PARAM`（`field: status`）；
- 中性记录 `refund` / `repayment` 不允许 PATCH 或 void，返回 `422 INVALID_QUERY_PARAM`（`field: entryType`）；中性 `repayment` 的撤销由 PR-C 承载（PR-C 落地后允许作废，重算原贷款 `settled_at`，并作废 `${idempotencyKey}#interest` 记录），本端点届时扩展；
- `entry_type='loan'` 的负债原单：不允许修改类别（`422 INVALID_QUERY_PARAM`，`field: categoryId`）；无已确认本金还款且 `status='confirmed'` 时，允许 PATCH 金额 / 商户 / 时间，也允许 void；已有已确认本金还款时 PATCH / void 均返回 `422 INVALID_QUERY_PARAM`（`field: entryType`）。PATCH 不改 `settled_at`，剩余本金按新金额计算；
- 校验顺序：先判 `entry_type`，再判 `status`；两者同时命中时返回 `field: entryType`；
- 作废原贷款：关联还款与利息记录保留，但不再参与剩余本金计算；
- `void` 幂等：重复调用返回 `200` 与当前 `status='void'`，不重复写入学习规则；
- `occurredAt` 目前允许未来时间是有意为之（与导入路径的 `FUTURE_TIME` 校验区分），便于用户补录计划内账单；
- 修改分类时写入 `user_category_rules`（下次同商户自动命中）；只有类别实际变化时才写入并递增 `hit_count`，同时把 `category_source` 置为 `manual`、`category_confidence` 置为 `NULL`；改到另一侧 `kind` 时翻转 `direction`、把 `direction_source` 置为 `category` 并重算当月预算；作废后该账单从统计与预算中排除，但记录保留。

---

## 2.10 M1 受控上传与草稿抽取（v1.7 新增）

两个接口均挂载在 `/api/capture/*`，沿用 §0.1 的鉴权（Cookie 会话或向后兼容 Bearer），并按当前已认证 `userId` 隔离；不改变 `/api/transactions/import` 的入站与出站契约。`/api/capture/extract` 只产出 `CaptureDraft` 草稿或 `CaptureDraftPatch` 补丁，**严禁写库、严禁调用 `/api/transactions/import`**。

模型与抽取接口不得生成或篡改 `batchId`、`recordId`、`idempotencyKey`、`userId`、`sentAt`、`chatAt`、`originalTransactionId` 等身份与幂等关联字段；所有草稿仍须由用户核对并明确确认后，才由流程端提交导入。

### 2.10.1 受控文件上传：`POST /api/capture/uploads`

- **请求**：`multipart/form-data`，上传单个图片或语音文件（字段名 `file`）。
- **MIME 与文件魔数双校验**（禁止仅信任 `Content-Type`）：
  - 图片：`image/jpeg`、`image/png`、`image/webp`，单文件上限 **10 MB**；
  - 语音：`audio/webm`、`audio/wav`、`audio/mpeg`、`audio/mp4`、`audio/ogg`，单文件上限 **15 MB**（若接入的语音服务商限制更低，例如要求 WAV / Ogg Opus、≤ 8 MiB、≤ 120s，需在抽取前明确校验并按契约错误码返回可恢复错误）。
- **成功响应（`201 Created`）**：

```jsonc
{
  "sourceRef": "uploads/2026/11/550e8400-e29b-41d4-a716-446655440000.jpg",
  "modality": "image",
  "mimeType": "image/jpeg",
  "byteLength": 184320
}
```

- **`sourceRef` 约束**：
  - 必须形如 `uploads/YYYY/MM/<uuid>.<ext>`，`<uuid>` 为小写 8-4-4-4-12 十六进制；落盘目录受服务端 `UPLOAD_DIR` 控制，接口**不返回宿主机绝对路径**；
  - 禁止绝对路径、`..`、`file://`、`data:`、`http(s)://` 与浏览器裸文件名；
  - 服务端落盘/读取需校验逐级父目录真实性，禁止符号链接逃逸、多硬链接（`nlink > 1`）与 TOCTOU 替换；
  - M2 导入接口仅原样透传/保存 `sourceRef` 字符串，不做文件读取；但会校验受控 `sourceRef` 的归属：不属于当前登录用户或未登记归属时，整批返回 `400 INVALID_BATCH`（`field: "records[i].sourceRef"`）。
- **上传失败错误映射**：
  - 空文件 / 缺文件字段 → `400 INVALID_UPLOAD`
  - 超过大小上限 → `413 INVALID_UPLOAD`
  - MIME 或文件魔数不匹配 → `415 INVALID_UPLOAD`

### 2.10.2 草稿与追问补丁抽取：`POST /api/capture/extract`

- **`mode` 与 `modality` 严格独立、不得混用**：
  - `mode` 仅表示处理阶段：`draft`（首轮抽取，返回 `drafts[]`）或 `followup`（二阶段追问补充，返回 `patch`）；
  - **`draft` 校验顶层 `modality`**（必填，仅允许 `text` / `image` / `voice`）；`draft` 模式禁止混传 `pendingFeedback`、`followupText`、`currentDraft`（传入返回 `422 INVALID_CAPTURE_INPUT`）；
  - **`followup` 校验 `currentDraft.modality` 并沿用 `currentDraft.sourceRef`，不要求传顶层 `modality`**；若调用方额外传入顶层 `modality`，必须与 `currentDraft.modality` 一致，否则返回 `422 INVALID_CAPTURE_INPUT`；
  - `followup` 模式下用户的补充文字只传在 `followupText`，不得把原图片/语音记录的 `currentDraft.modality` 或 `sourceRef` 改写为 `text`，也不允许由模型生成或替换 `modality` / `sourceRef`。
- **来源校验**：
  - `mode: "draft"` 且 `modality` 为 `image` / `voice`（以及对应 `followup` 上下文携带 `sourceRef`）时，`sourceRef` 必须来自 `POST /api/capture/uploads`；
  - 服务端校验对应常规单链接文件确存在于受控 `UPLOAD_DIR` 内，且其类型与声明 `modality` 一致；拒绝任意路径、URL、本地文件名或 `data:` URI。
- **字段口径**：
  - 对齐 M1 `CaptureDraft` 八字段：`amount`、`merchant`、`occurredAt`、`direction`、`confidence`、`rawText`、`modality`、`sourceRef`；
  - `rawText`（`draft` 文本）与 `followupText`（`followup`）均设单次字符上限 **4000 字符**，超限在调用 AI 前返回 `422 INVALID_CAPTURE_INPUT`；
  - `amount` 为元（最多两位小数，缺失或模型返回 `0` 规整为 `null`）；`occurredAt` 为带 `+08:00` 的真实日历 ISO-8601 时间或 `null`；`direction` 仅允许 `expense` / `income` / `null`（不确定时为 `null`，禁止模型猜测）；缺失字段不使用 `0`、`""`、`"未知"` 填充；
  - `mode: "followup"` 的 `patch` 仅包含本轮明确补充或修正的业务字段，**未提及字段省略（不回传）**；模型不得直接覆写 `rawText`，仅允许按规范追加用户补充语义；
  - `sentAt` 必填，为非空 ISO-8601 时间；非法时返回 `422 INVALID_CAPTURE_INPUT`（`field: sentAt`）。
- **`pendingFeedback` 严格校验（调用 AI 前）**：
  - 仅接受冻结契约 §1.5 当前登记的反馈码（v1.5 共 22 个，含仅供历史回执解释的 deprecated `REPAYMENT_EXCESS_AS_EXPENSE`；若 v1.7 冻结/实现时 #23 尚未合入 `main`，则以 `main` 分支当时冻结契约 §1.5 为准）；
  - 不得以包含未登记历史码的共享话术表作为现行白名单；
  - 遇到未知反馈码时，必须在调用 AI 前整次拒绝并返回 `422 INVALID_CAPTURE_INPUT`（定位 `field: "pendingFeedback[i].code"`），不得忽略、不得返回部分 `patch`。

#### 模式 A：首轮草稿抽取（`mode: "draft"`）

```jsonc
// 文字抽取
{
  "mode": "draft",
  "modality": "text",
  "rawText": "早上瑞幸花了32块5，昨天地铁5元",
  "sentAt": "2026-11-19T12:00:00+08:00"
}

// 图片 / 语音抽取（sourceRef 必须来自 POST /api/capture/uploads）
{
  "mode": "draft",
  "modality": "image",
  "sourceRef": "uploads/2026/11/550e8400-e29b-41d4-a716-446655440000.jpg",
  "sentAt": "2026-11-19T12:00:00+08:00"
}
```

成功响应（`200 OK`）：

```jsonc
{
  "drafts": [
    {
      "amount": 32.5,
      "merchant": "瑞幸",
      "occurredAt": "2026-11-19T12:00:00+08:00",
      "direction": "expense",
      "confidence": 0.92,
      "rawText": "早上瑞幸花了32块5",
      "modality": "text",
      "sourceRef": null
    }
  ]
}
```

#### 模式 B：追问补充抽取（`mode: "followup"`）

```jsonc
{
  "mode": "followup",
  "currentDraft": {
    "amount": null,
    "merchant": "瑞幸",
    "occurredAt": "2026-11-19T09:00:00+08:00",
    "direction": "expense",
    "confidence": 0.85,
    "rawText": "早上在瑞幸喝了杯咖啡",
    "modality": "text",
    "sourceRef": null
  },
  "followupText": "花了32块5",
  "pendingFeedback": [
    { "field": "amount", "code": "MISSING_AMOUNT", "severity": "blocking" }
  ],
  "sentAt": "2026-11-19T12:05:00+08:00"
}
```

成功响应（`200 OK`）：

```jsonc
{
  "patch": {
    "amount": 32.5
  }
}
```

---

## 2.11 读取账单原始小票（v1.8 新增）

`GET /api/transactions/:id/receipt` 返回已确认的图片账单所关联的原始小票。

- 请求参数仅使用路径中的账单 `id`。按 §0.1 先鉴权，再以当前已认证 `userId` 缩小账单查找范围。客户端不传文件路径。
- `200 OK` 返回原始图像字节，`Content-Type` 为 `image/jpeg`、`image/png` 或 `image/webp`，并设置 `Cache-Control: private, no-store`、`Content-Disposition: inline` 和 `X-Content-Type-Options: nosniff`。
- 找不到当前账本的有效已确认账单时返回 `404 TRANSACTION_NOT_FOUND`，`field: "id"`。不存在、归属其他用户及已作废账单使用相同响应。
- 文字或语音账单、图片账单没有有效 `sourceRef`、非图片附件、文件丢失或无法安全读取时，统一返回 `404 RECEIPT_NOT_FOUND`，`field: "receipt"`。
- M2 只从账单读取已保存的图片引用，M1 沿用 §2.10.1 的受控读取能力。该端点不返回 `sourceRef`、宿主机路径或文件状态，不重新调用识别服务或写账单。
- 页面在账单展开时发起带当前会话凭证（Cookie 或 Bearer）的请求，用响应 Blob 生成仅用于本次查看的对象 URL，关闭详情、切页及凭证变化时释放。

## 2.12 记账成长进度（v1.9 新增）

`GET /api/stats/recording-progress` 返回当前账本的累计记账天数、成长阶段与最近七天明细，供游戏化记账树展示。

```jsonc
// 200
{
  "totalRecordedDays": 12,
  "today": "2026-12-02",
  "stage": { "level": 4, "name": "星林", "thresholdDays": 7 },
  "nextStage": { "level": 5, "name": "星系", "thresholdDays": 14 },
  "daysToNextStage": 2,
  "recent7": [ /* 与 §2.2 的 buckets 同形，共 7 个连续日桶 */ ]
}
```

- 鉴权与用户范围沿用 §0.1；不接受客户端传入 `userId`。
- `totalRecordedDays` 按当前账本 `status='confirmed'` 且 `entry_type='normal'` 的账单，以 `occurred_date` 去重计数；`void` 与退款/还款等中性记录不计入成长天数。
- 统计上界为服务器当前日期（`Asia/Shanghai`）：`occurred_date` 晚于今天的账单（如 PATCH 补录的未来账单）不计入成长天数。
- `recent7` 固定返回 7 个连续日桶，口径与 §2.2 `dimension=recent7&direction=all` 一致，供星图与逐日明细使用。
- `stage` 为当前累计天数已达到的最高阶段；`nextStage` 为下一阶段，已达最高阶段时为 `null`；`daysToNextStage` 为距离下一阶段还差的天数，最高阶段时为 `null`。
- 阶段名称与阈值由 M2 统一维护；前端只展示回执字段，不自行计算阶段。当前阈值：`0/1/3/7/14/30` 天，对应 `星芽/星苗/星树/星林/星系/星海`。
- 该端点只读，不写账单、不触发预算重算或识别。

## 2.13 AI 助手多轮对话（v1.11 新增）

`POST /api/assistant/chat` 供「问问其喵」在真实模式下（`VITE_USE_MOCK=false`）由服务端驱动多轮自然语言对话、账务分析与对话式草稿生成。

- 鉴权沿用 §0.1（Cookie 会话或向后兼容 Bearer）；服务端工具查询的用户作用域固定为当前已认证 `userId`（开放演示模式为 `DEMO_USER_ID`），不接受客户端传入 `userId`。
- 服务端通过 OpenAI / DeepSeek **Responses 协议**（`POST {LLM_API_BASE_URL}/responses`，不使用 `/chat/completions`）调用配置的外部 LLM，并在请求体显式携带 `store: false`（DeepSeek `/v1/responses` 已实测支持，用于阻止上游持久化账单/预算对话；若配置第三方兼容网关则取决于该网关对 `store` 的支持）。
- 隐私与数据外发范围：仅在真实模式下且用户主动发起对话时，服务端才会把 `messages`、当前日期/类别字典以及模型按需通过受控工具读取的统计摘要、账单列表、预算进度与记账成长数据发送给配置的 LLM 接口；严禁外发密钥、`sourceRef` 宿主机路径或他用户数据。
- 受控工具（服务端只读 M2/M4 或调用 M1 抽取，**严禁直接写库或调用 `/api/transactions/import`**）：`get_categories`、`query_stats`、`list_transactions`（支持 `keyword` 透传 §2.3 关键词汇总与 `rawText` 截断预览）、`get_budgets`、`get_recording_progress`、`audit_last_month`（v1.15 新增，见下）、`create_capture_draft`。
- `audit_last_month`（v1.15）：可选参数 `month`（`YYYY-MM`）必须是早于当前月份的完整自然月，缺省为上海时区上一个完整自然月；复用 §2.15 的计算口径与阈值，返回 `month`、`status`、`baselineMonths`、`availableBaselineMonths`、`summary`、`expenseAboveMedian`、`incomeBelowMedian`、`newIncomeCategories`、`thresholds` 与 `meta`，金额字段同时给出整数分与元字符串；只读且按当前 `userId` 隔离，不写库。

请求体（`application/json`）：

```jsonc
{
  "messages": [
    { "role": "user", "content": "昨天喝奶茶花了多少？" }
  ],
  "sentAt": "2026-12-03T22:15:00+08:00"
}
```

成功响应（`200 OK`）：

```jsonc
{
  "reply": "你昨天购买奶茶共支出 ¥18.00（共 1 笔）。",
  "drafts": [ /* 可选：仅当触发 create_capture_draft 生成待确认草稿时返回 CaptureDraft[] */ ],
  "usedTools": ["list_transactions"]
}
```

字段与校验规则：

- `messages`：必填非空数组，最多 20 条；每条须为 `{ role: 'user' | 'assistant', content: string }`，其中 `content` `trim` 后非空且不超过 1000 字符；最后一条必须来自 `user`。不满足返回 `422 INVALID_ASSISTANT_INPUT`。
- `sentAt`：可选 ISO-8601 时间字符串（带时区），缺省取服务端当前上海时间；格式非法返回 `422 INVALID_ASSISTANT_INPUT`（`field: "sentAt"`）。
- 非 `application/json` 或非法/空 JSON 请求体返回 `422 INVALID_ASSISTANT_INPUT`（`field: "body"`）；请求体超过 1 MiB 返回 `413 INVALID_ASSISTANT_INPUT`（`field: "body"`）。
- 上游错误映射：未配置 LLM 密钥返回 `503 AI_UPSTREAM_ERROR`；上游非 2xx、超时、非合法 JSON 或空回复返回 `502 AI_UPSTREAM_ERROR`（客户端只返回脱敏后的通用提示，上游响应片段仅记入服务端 warn 日志）。
- 离线演示模式（`VITE_USE_MOCK !== 'false'`）不请求本接口，保留前端 `query.ts` 本地规则查账兜底。

## 2.14 认证与设备会话管理（v1.12 新增，草案）

所有 `/api/auth/*` 端点沿用 §2.6 的统一错误结构。`status` / `register` / `login` / `logout` 公开；其余端点要求有效 Cookie 会话或 Bearer Token，未认证返回 `401 UNAUTHORIZED`。

### 2.14.1 端点总览

| 方法 | 路径 | 权限 | 成功码 | 说明 |
|---|---|---|---|---|
| GET | `/api/auth/status` | 公开 | 200 | 查询门禁/注册开关、当前登录方式与用户信息 |
| POST | `/api/auth/register` | 公开 | 201 | 注册新用户（未预置管理员且开放注册时，首个账号自动为 `admin`，其余为 `user`）并写入 `qimiao_session` Cookie |
| POST | `/api/auth/login` | 公开 | 200 | 校验用户名/密码（含失败滑窗限流）并写入持久化会话 Cookie |
| POST | `/api/auth/logout` | 公开 | 200 | 吊销当前 Cookie 对应服务端会话并清除浏览器 Cookie |
| GET | `/api/auth/sessions` | 需鉴权 | 200 | 列出当前账号全部活跃设备会话（含 `isCurrent` 标识） |
| DELETE | `/api/auth/sessions/:id` | 需鉴权 | 204 | 吊销本人名下指定设备会话（非本人或不存在返回 `404 AUTH_SESSION_NOT_FOUND`） |
| POST | `/api/auth/sessions/revoke-others` | 需鉴权 | 200 | 踢出除当前设备外的所有其他活跃会话，返回 `{ revoked }` |

### 2.14.2 `GET /api/auth/status`

```jsonc
// 200
{
  "authRequired": true,
  "allowRegister": true,
  "hasAccounts": true,
  "bearerEnabled": false,
  "authenticated": true,
  "method": "cookie",        // "cookie" | "bearer" | "open" | null
  "user": {
    "id": "u_9f1c2a7b3d4e5f60",
    "username": "alice",
    "nickname": "Alice",
    "role": "admin"          // "admin" | "user"
  },
  "sessionId": "sess_9a8b7c6d5e4f3a2b"
}
```

- `authRequired`：`AUTH_REQUIRED=true` 或 `APP_AUTH_TOKEN` 非占位值时均为 `true`。
- `allowRegister`：与 `AUTH_ALLOW_REGISTER` 的有效值一致（生产默认 `false`，非生产默认 `true`，docker compose 演示容器显式默认 `true`）。
- `hasAccounts`：`auth_accounts` 是否已有账号；为 `false` 且开放注册时，首个注册账号自动成为 `admin`。
- `authenticated`：已通过 Cookie/Bearer 鉴权，或当前为开发免密开放模式。
- 开放模式（`AUTH_REQUIRED=false` 且 `APP_AUTH_TOKEN` 为空/`change-me`）下，`method="open"`、`sessionId=null`，`user` 返回 `DEMO_USER_ID` 的虚拟账号且 `role="admin"`。
- 未登录且门禁开启时，`authenticated=false`、`method=null`、`user=null`、`sessionId=null`。

### 2.14.3 `POST /api/auth/register`

```jsonc
// 请求
{ "username": "alice", "password": "qimiao2026", "nickname": "Alice" } // nickname 可选
```

```jsonc
// 201，并返回 Set-Cookie: qimiao_session=...
{
  "user": { "id": "u_9f1c2a7b3d4e5f60", "username": "alice", "nickname": "Alice", "role": "admin" },
  "sessionId": "sess_9a8b7c6d5e4f3a2b",
  "method": "cookie"
}
```

- 账号/密码规则见 §2.14.13；不满足返回 `422 INVALID_AUTH_INPUT` 并带 `field`。
- 用户名大小写不敏感唯一；重复返回 `409 AUTH_USERNAME_TAKEN`（`field: "username"`）。
- `AUTH_ALLOW_REGISTER=false` 时不参与限流，直接返回 `403 AUTH_REGISTRATION_DISABLED`。
- 注册失败按 §2.14.11 的独立桶限流，超限返回 `429 AUTH_RATE_LIMITED`（`details.retryAfterSec`）。
- 成功后在同一事务内创建 `users` 行、`auth_accounts` 行与首个 `auth_sessions` 行；只有 `auth_accounts` 为空时新账号为 `admin`。

### 2.14.4 `POST /api/auth/login`

```jsonc
// 请求
{ "username": "alice", "password": "qimiao2026" }
```

```jsonc
// 200，并返回 Set-Cookie: qimiao_session=...
{
  "user": { "id": "u_9f1c2a7b3d4e5f60", "username": "alice", "nickname": "Alice", "role": "admin" },
  "sessionId": "sess_9a8b7c6d5e4f3a2b",
  "method": "cookie"
}
```

- 用户名或密码错误、账号被禁用统一返回 `401 UNAUTHORIZED`，不区分具体原因。
- 失败按 §2.14.11 限流；成功登录会重置该 IP 与 IP+用户名桶，并顺带清理已过期会话行。
- 登录不校验密码复杂度，只校验非空；复杂度仅在注册与预置管理员时强制。

### 2.14.5 `POST /api/auth/logout`

```jsonc
// 200
{ "ok": true }
```

- 无论 Cookie 是否存在或有效，均返回 200，并通过 `Max-Age=0` 清除 `qimiao_session`。
- 有效会话会被写入 `auth_sessions.revoked_at`，立即失效。

### 2.14.6 `GET /api/auth/sessions`

```jsonc
// 200（按 lastSeenAt 倒序，只含未吊销且未过期会话）
[
  {
    "id": "sess_9a8b7c6d5e4f3a2b",
    "userAgent": "Mozilla/5.0 ...",
    "ipAddress": "127.0.0.1",
    "createdAt": "2026-12-04T13:00:00+08:00",
    "lastSeenAt": "2026-12-04T13:40:00+08:00",
    "expiresAt": "2026-12-11T13:00:00+08:00",
    "isCurrent": true
  }
]
```

- `isCurrent` 仅当请求携带的 Cookie 会话 id 等于该行 id 时为 `true`；Bearer/开放模式下全部为 `false`。
- `lastSeenAt` 最多每 60 秒更新一次，避免每次请求都写库。
- `userAgent` 截断到 240 字符，`ipAddress` 截断到 64 字符。

### 2.14.7 `DELETE /api/auth/sessions/:id`

- 成功返回 `204` 无响应体。
- 目标会话不存在、已吊销或不属于当前用户，统一返回 `404 AUTH_SESSION_NOT_FOUND`（`field: "id"`）。
- 删除的是当前请求自身会话时，同时返回清除 Cookie 的 `Set-Cookie`。

### 2.14.8 `POST /api/auth/sessions/revoke-others`

```jsonc
// 200
{ "revoked": 2 }
```

- 只吊销当前用户除自身会话外的全部活跃会话；Bearer/开放模式无 Cookie 会话时返回 `{ "revoked": 0 }`。

### 2.14.9 Cookie 属性

| 属性 | 值 |
|---|---|
| 名称 | `qimiao_session` |
| `Path` | `/` |
| `HttpOnly` | 始终设置 |
| `SameSite` | `Lax` |
| `Max-Age` | `AUTH_SESSION_TTL_SEC`（默认 604800 秒） |
| `Secure` | `AUTH_COOKIE_SECURE=true` 或（`TRUST_PROXY=true` 且请求头 `X-Forwarded-Proto: https`）时附加 |
| 清除 | `Max-Age=0`，其余属性保持一致 |

- Cookie 会话的写请求（非 GET/HEAD/OPTIONS）要求 `Origin` 的 host 与 `TRUST_PROXY=true` 时的 `X-Forwarded-Host`（优先）或 `Host` 一致，否则返回 `403 FORBIDDEN`。缺失 `Origin` 的脚本请求放行。
- `X-Forwarded-*` 仅在 `TRUST_PROXY=true` 时采信；未开启时一律按直连请求处理，避免伪造反代头绕过同源校验。

### 2.14.10 环境变量与默认值

| 变量 | 默认值 | 语义 |
|---|---|---|
| `AUTH_REQUIRED` | 非 `test` 环境 `true` | `true` 时开启全站门禁；`false` 且无 Bearer 时进入开发免密开放模式 |
| `AUTH_ALLOW_REGISTER` | 生产 `false` / 非生产 `true` | 是否开放自助注册；docker compose 演示容器显式默认 `true` |
| `AUTH_SESSION_TTL_SEC` | `604800` | 会话与 Cookie 有效期（秒），须为正整数 |
| `AUTH_COOKIE_SECURE` | `false` | 强制 Cookie 追加 `Secure` |
| `TRUST_PROXY` | `false` | 是否信任反向代理的 `X-Forwarded-For` / `X-Forwarded-Host` / `X-Forwarded-Proto`；仅在可信反代后部署时设为 `true` |
| `AUTH_ADMIN_USERNAME` | 空 | 启动期预置管理员用户名（绑定 `DEMO_USER_ID`） |
| `AUTH_ADMIN_PASSWORD` | 空 | 预置管理员明文密码；未配置 hash 时使用，受 §2.14.13 密码规则约束 |
| `AUTH_ADMIN_PASSWORD_HASH` | 空 | 预置管理员 `scrypt$N$r$p$salt$hash` 哈希，优先于明文密码 |
| `APP_AUTH_TOKEN` | `change-me`（视为未配置） | 非占位值时启用 Bearer 兼容鉴权，作用域固定为 `DEMO_USER_ID` 且 `role=admin` |
| `DEMO_USER_ID` | `u_001` | Bearer/开放模式的唯一用户，也是预置管理员的绑定用户 |

- 启动自检：`AUTH_REQUIRED=true` 且 `auth_accounts` 为空时，若 `AUTH_ALLOW_REGISTER=false` 则拒绝启动并提示预置管理员；若开放注册则记录 warning，提示首个注册账号将成为 admin。
- 预置管理员已存在（按 `DEMO_USER_ID` 或用户名）时不覆盖，保持幂等。

### 2.14.11 限流口径

- 登录：按 IP 与 IP+用户名双维度计数；同一维度 15 分钟窗口内失败 5 次后锁定 15 分钟，返回 `429 AUTH_RATE_LIMITED`，`details.retryAfterSec` 为剩余秒数（至少 1）。成功登录清空两个桶。
- 注册：与登录分桶；失败键为 `register:<ip>`，成功键为 `register-success:<ip>`。两者均按 5 次 / 15 分钟 / 锁 15 分钟执行，成功注册不重置成功桶，防止开放注册被批量刷号；注册关闭时不限流。
- 并发口径：检查限流时同步预占一次在途额度，密码校验成功/失败落账后再释放或转为对应计数。异步 `scrypt` 期间到达的并发请求会看到这些在途额度，不能通过并发突发绕过上述上限。
- 限流器为进程内 `Map`，不跨进程共享。**当前仅保证单实例部署**；多实例需在网关层统一限流或迁移共享存储（后续版本跟进）。
- 密码哈希使用 Node 原生 `scrypt`（N=16384、r=8、p=1、64 字节），登录/注册通过异步 `scrypt` 计算，避免阻塞 Fastify 事件循环；**仍按单实例低并发假设**，高并发或多实例部署需在网关层统一限流或迁移共享存储（后续版本跟进）。

### 2.14.12 401 / 403 与权限

- `401 UNAUTHORIZED`：缺少或无效的 Cookie/Bearer；账号密码错误；会话过期/被吊销；账号被禁用。
- `403 FORBIDDEN`：Cookie 会话跨站写请求未通过 `Origin` 校验；或普通注册用户尝试新增/修改/删除/迁移全站类别（`request.authUser.role !== 'admin'`）。
- 类别为全站共享资源：`admin` 与开放模式可写，普通注册用户只读（`GET /api/categories` 不受限）。
- `403 AUTH_REGISTRATION_DISABLED`：`AUTH_ALLOW_REGISTER=false` 时的注册请求。
- 开放模式（`AUTH_REQUIRED=false` 且无 Bearer）下所有请求按 `DEMO_USER_ID` + `admin` 处理，不返回 401。

### 2.14.13 账号、密码与昵称规则

- 用户名：`^[a-zA-Z0-9_-]{3,32}$`，前后空白先 `trim`，大小写不敏感唯一。
- 密码：长度 8–128，必须同时包含至少一个英文字母和一个数字，不得包含任何空白字符；注册与 `AUTH_ADMIN_PASSWORD` 预置均执行同一规则，登录不校验复杂度。
- 昵称：可选，`trim` 后最多 24 个 code point；为空或缺省时回退为用户名。
- 规则由服务端强制，前端注册表单展示同一套提示；API 直连不能绕过。

### 2.14.14 v1.12 升级与幂等键

- 迁移 `004_multi_user_auth.sql` 会把升级前 `transactions` 与可关联到账单的 `intake_log` 旧幂等键回填为 `${userId}::${原键}`，使 v1.11 及更早数据与 v1.12 的命名空间一致。
- 无法关联到账单的孤立 `intake_log` 行（例如升级前未完成的追问）保持原键、不做回填；如需重放这些批次，请使用新批次或新幂等键。
- 回填使用 `UPDATE OR IGNORE`：若目标命名空间已存在同键行，保留已存在行，避免升级中断后重复执行失败。
- v1.12 起新写入的幂等键始终带 `${userId}::` 前缀；`#excess` / `#interest` 等派生键同样落在该命名空间内。

## 2.15 月度收支异常审计（v1.13 新增，contract-change #108）

只读接口：把「审计月」与「基线中位数」按**类别 × 方向**对比，返回支出高于中位数、收入低于中位数的类别清单。金额均为整数「分」，统计口径 `Asia/Shanghai`，按月归属字段为 `occurred_date`。

### 2.15.1 端点总览

| 方法 | 路径 | 权限 | 成功码 | 说明 |
|---|---|---|---|---|
| GET | `/api/audit/monthly` | 需鉴权 | 200 | 返回指定（或默认）完整自然月的收支异常审计结果 |

### 2.15.2 请求

查询参数：

- `month`：可选，`YYYY-MM`；省略时取上海时区的**上一个完整自然月**。
- `month` 一旦出现就必须是**非空字符串**：重复出现、空串或非字符串（如 `?month=`、`?month=2026-11&month=2026-10`）同样返回 `422 INVALID_QUERY_PARAM`（`field: "month"`），不会静默回落默认月。
- 只允许已结束的自然月：`month` 必须严格早于当前月份（例如 2026-11 只能在 2026-12 及以后查询）。
- 格式非法、年份越界（1970–2100）或月份未结束，统一返回 `422 INVALID_QUERY_PARAM`（`field: "month"`）。

### 2.15.3 成功响应（`200 OK`）

```jsonc
{
  "month": "2026-11",
  "status": "ok",                       // "ok" | "insufficient_history" | "empty_month"
  "baselineMonths": ["2026-08", "2026-09", "2026-10"],
  "availableBaselineMonths": 3,
  "thresholds": {
    "baselineMonths": 3,
    "minBaselineMonths": 2,
    "expenseMinDeltaCents": 3000,
    "expenseMinPercent": 30,
    "incomeMinDeltaCents": 10000,
    "incomeMinPercent": 20,
    "newCategoryMinCents": 5000
  },
  "summary": {
    "expense": { "observedCents": 36000, "medianCents": 25000, "deltaCents": 11000, "deltaPercent": 44.0 },
    "income":  { "observedCents": 91000, "medianCents": 120000, "deltaCents": -29000, "deltaPercent": -24.2 }
  },
  "expenseAboveMedian": [
    {
      "categoryId": 1,
      "categoryName": "餐饮",
      "direction": "expense",
      "observedCents": 20000,
      "medianCents": 12000,
      "deltaCents": 8000,
      "deltaPercent": 66.7,
      "isNew": false
    }
  ],
  "incomeBelowMedian": [
    {
      "categoryId": 9,
      "categoryName": "工资",
      "direction": "income",
      "observedCents": 60000,
      "medianCents": 100000,
      "deltaCents": -40000,
      "deltaPercent": -40.0,
      "isNew": false
    }
  ],
  "newIncomeCategories": [],
  "meta": { "unit": "cent", "timezone": "Asia/Shanghai", "generatedAt": "2026-12-04T23:10:00+08:00" }
}
```

### 2.15.4 字段语义

- `status`：`ok` 正常审计；`insufficient_history` 基线月不足；`empty_month` 审计月没有任何有效账单（导入不完整的月份按此状态提示，不参与异常判断）。
- `baselineMonths`：实际参与中位数计算的基线月，升序；`insufficient_history` 时仍返回窗口内的有效月份（可能为空数组）。
- `availableBaselineMonths`：审计月之前有有效账单的完整自然月总数，不受基线窗口限制，便于前端提示「再记 N 个月即可审计」。
- `thresholds`：本次计算实际使用的阈值，键名与环境变量一一对应（见 §2.15.6），便于前端展示与复现。
- `summary.expense` / `summary.income`：该方向当月合计与基线中位数的对比；`deltaCents = observedCents - medianCents`，`deltaPercent` 保留 1 位小数。
- `expenseAboveMedian[]` / `incomeBelowMedian[]` / `newIncomeCategories[]`：见 §2.15.5 的判定与排序。
- `meta.unit` 固定 `cent`；`meta.timezone` 固定 `Asia/Shanghai`；`meta.generatedAt` 为服务端生成时间。
- 非 `ok` 状态：`insufficient_history` 下 `summary.observedCents` 仍为审计月实际合计，`medianCents` / `deltaCents` / `deltaPercent` 为 `null`，三个数组为空；`empty_month` 下 `summary` 的 `observedCents=0`、其余 `null`，数组为空。遵循项目「缺失值传 `null`，不用 `0` 填充」口径。

### 2.15.5 计算口径

1. 只统计同时满足以下条件的账单：`status='confirmed'`、`entry_type='normal'`、`category_id` 非空、`direction ∈ {expense, income}` 且 `direction = 类别.kind`；未分类账单（`category_id` 为 `NULL`）、作废、退款/还款等中性记录、其他用户数据一律排除（不参与月度审计与基线月份计数）。
2. 按月归属取 `occurred_date` 的前 7 个字符（该字段已是上海本地日期）。
3. `month` 必须早于当前自然月，只审计完整自然月。
4. 基线 = 审计月之前**最近 N 个有有效账单的完整自然月**（`N=AUDIT_BASELINE_MONTHS`，默认 3）；中间整月未记账的自然月**不**计入基线窗口，也**不**按 0 计入中位数（避免长期不记账被放大成异常）。
5. 冷启动：基线月数 `< AUDIT_MIN_BASELINE_MONTHS`（默认 2）→ `status=insufficient_history`。
6. 审计月没有任何有效账单 → `status=empty_month`（优先于冷启动判断）。
7. 类别在某个基线月没有记录时按 0 计入该类别的中位数；基线月为偶数时，中间两值均值按整数「分」四舍五入（`Math.round`）。
8. 支出类别（中位数 > 0）：`deltaCents = observed - median`，`deltaPercent = deltaCents / median × 100`；仅当 `deltaCents ≥ AUDIT_EXPENSE_MIN_DELTA_CENTS` **且** `deltaPercent ≥ AUDIT_EXPENSE_MIN_PERCENT` 时进入 `expenseAboveMedian`。
9. 新增支出类别（中位数 = 0 且观察值 > 0）：观察值 `≥ AUDIT_NEW_CATEGORY_MIN_CENTS` 时进入 `expenseAboveMedian`，`isNew=true`、`deltaPercent=null`、`deltaCents=observed`。
10. 收入类别（中位数 > 0）：`deltaCents = observed - median`（负数表示缺口）；观察值为 0 时 `deltaPercent = -100`，且**直接进入 `incomeBelowMedian`，不受 `AUDIT_INCOME_MIN_DELTA_CENTS` / `AUDIT_INCOME_MIN_PERCENT` 门限限制**；观察值 > 0 时，仅当 `-deltaCents ≥ AUDIT_INCOME_MIN_DELTA_CENTS` **且** `deltaPercent ≤ -AUDIT_INCOME_MIN_PERCENT` 时进入 `incomeBelowMedian`。
11. 新增收入类别（中位数 = 0 且观察值 > 0）：观察值 `≥ AUDIT_NEW_CATEGORY_MIN_CENTS` 时进入 `newIncomeCategories`，不进入 `incomeBelowMedian`。
12. 排序：`expenseAboveMedian` 按 `deltaCents` 降序；`incomeBelowMedian` 按 `deltaCents` 升序（缺口最大在前）；`newIncomeCategories` 按 `observedCents` 降序；同金额按 `categoryId` 升序。

### 2.15.6 环境变量

所有阈值均可通过环境变量覆盖，非法值在启动期直接报错（避免运行期静默降级）：

| 变量 | 默认值 | 允许范围 | 说明 |
|---|---|---|---|
| `AUDIT_BASELINE_MONTHS` | `3` | 1–24 | 基线月数 |
| `AUDIT_MIN_BASELINE_MONTHS` | `2` | 1–`AUDIT_BASELINE_MONTHS` | 冷启动门限 |
| `AUDIT_EXPENSE_MIN_DELTA_CENTS` | `3000` | 0–100000000 | 支出异常最小增额（分） |
| `AUDIT_EXPENSE_MIN_PERCENT` | `30` | 0–1000 | 支出异常最小涨幅（%） |
| `AUDIT_INCOME_MIN_DELTA_CENTS` | `10000` | 0–100000000 | 收入异常最小缺口（分） |
| `AUDIT_INCOME_MIN_PERCENT` | `20` | 0–1000 | 收入异常最小跌幅（%） |
| `AUDIT_NEW_CATEGORY_MIN_CENTS` | `5000` | 0–100000000 | 新增类别进入结果的最小金额（分） |

### 2.15.7 错误

| 状态码 | 错误码 | 场景 |
|---|---|---|
| 401 | `UNAUTHORIZED` | 未登录或会话失效（门禁开启时） |
| 422 | `INVALID_QUERY_PARAM` | `month` 格式非法 / 年份越界 / 未结束的自然月；`field: "month"` |
| 500 | `INTERNAL_ERROR` | 未预期异常 |

### 2.15.8 兼容性

- 本版本不新增表、不新增列、不写 `anomaly_flag`：审计结果实时计算，不改变账单落库语义。
- 单笔异常标记与 `anomalyReason` 自 v1.16 起按 §2.3 写入（contract-change #122）。
- M3 助手工具 `audit_last_month` 已在 v1.15 按 §2.13 接入，仅复用本节的只读计算结果。

## 2.16 当前负债余额（v1.17 新增，contract-change #158）

### 2.16.1 端点

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/stats/liability-balance` | 返回当前用户截至服务端当天的未结清负债本金余额；鉴权同 §0.1，按登录用户隔离 |

### 2.16.2 请求

无参数。`asOf` 取服务端当天（`Asia/Shanghai`），**不支持历史日期参数**：账本只保存当前 `status` / `settled_at`，无法还原任意历史时点的余额。

### 2.16.3 成功响应（`200 OK`）

```jsonc
{
  "totalCents": 110000,
  "loanCents": 60000,
  "borrowingCents": 50000,
  "openLoanCount": 1,
  "openBorrowingCount": 1,
  "asOf": "2026-12-06"
}
```

### 2.16.4 字段语义

| 字段 | 类型 | 说明 |
|---|---|---|
| `totalCents` | integer ≥ 0 | 所有未结清负债类别账单的剩余本金合计（含自定义负债类别） |
| `loanCents` | integer ≥ 0 | `liabilityType='loan'` 的剩余本金合计 |
| `borrowingCents` | integer ≥ 0 | `liabilityType='borrowing'` 的剩余本金合计 |
| `openLoanCount` | integer ≥ 0 | 剩余本金 > 0 的贷款笔数 |
| `openBorrowingCount` | integer ≥ 0 | 剩余本金 > 0 的借款笔数 |
| `asOf` | string | 计算日期，`YYYY-MM-DD`，固定为服务端当天（`Asia/Shanghai`） |

- 只统计 `status='confirmed'`、`entry_type='loan'`、`category.kind='liability'` 的账单；作废原单不计入。
- 剩余本金 = `amountCents` − 该账单作为 `matchedTransactionId` 的、`status='confirmed'` 的 `repayment` 记录的 `principal_cents` 之和；结果 ≤ 0 的账单不计入合计与笔数（已结清）。
- 利息（`expense` 类别下的 `normal` 支出）不参与余额计算；`transfer`/其他收入也不参与。
- `liabilityType` 为 `null` 的自定义负债类别只计入 `totalCents`，不进入 `loanCents`/`borrowingCents` 与两个 count。
- 无任何负债时全部金额为 `0`、两个 count 为 `0`，`asOf` 仍返回当天。
- 本接口只读，不写库、不改账单状态。

### 2.16.5 错误

| 状态码 | 错误码 | 说明 |
|---|---|---|
| 401 | `UNAUTHORIZED` | 未登录或会话失效（门禁开启时） |
| 500 | `INTERNAL_ERROR` | 未预期异常 |

### 2.16.6 迁移 008 回填范围（v1.17）

迁移 008 重建 `categories` / `transactions`，由迁移器按 `-- @no-transaction` 在事务外执行；`PRAGMA foreign_key_check` 在 `COMMIT` 之前校验，违规时整体回滚且不推进 `user_version`。

回填口径：

- 类别 12 的历史 `entry_type='normal'` 收入单（含 `status='void'`）统一改为 `entry_type='loan'`，并清除 `anomaly_flag` / `anomaly_reason`；
- 所有 `entry_type='repayment'` 的账单统一归入类别 17「本金还款」；
- 回填不改 `amount_cents`、`settled_at`、`matched_transaction_id`；已结清、已作废、已匹配贷款保持原关联；
- 不重算历史预算与月度审计基线，也不补发预算告警；
- 指向类别 12 的自定义规则保留，按新 `kind='liability'` / `direction='income'` 生效；
- 类别 12 的 `expense` 历史记录不在本次回填范围（正常情况下不应存在）。

## 2.17 预算邮件个人邮箱设置（v1.18 新增，contract-change #151）

个人收件人和验证请求存放在预算邮件专用表中，按登录账号隔离。迁移 007 建表；迁移 008 为负债类别迁移。

### 2.17.1 接口

以下端点要求账号 Cookie 会话，响应禁止缓存。四个端点均返回本账号的设置对象：

```json
{
  "available": true,
  "email": "recipient@example.test",
  "pendingEmail": null,
  "verificationStatus": null,
  "enabled": true,
  "usesServerDefault": false
}
```

| 方法和路径 | 请求体 | 成功 |
| --- | --- | --- |
| GET `/api/budgets/email-settings` | — | 200 |
| POST `/api/budgets/email-settings/verification` | `{ "email": "recipient@example.test" }` | 202，验证码投递在后台进行 |
| POST `/api/budgets/email-settings/verification/confirm` | `{ "code": "123456" }` | 200，确认并绑定地址 |
| PATCH `/api/budgets/email-settings` | `{ "enabled": true }` | 200，更新提醒开关 |

- `available` 表示发件 SMTP 配置齐全。
- `usesServerDefault` 表示主账号可使用部署配置的默认收件人（`SMTP_TO`）；即使当前提醒已关闭，该能力仍为 `true`，可重新开启。重新开启默认收件人不要求个人邮箱验证。
- `verificationStatus` 为 `sending`、`sent`、`failed` 或 `null`。`sent` 表示 SMTP 接受了验证码邮件，邮件可能仍在投递。没有有效的验证请求时，状态和 `pendingEmail` 都为 `null`。
- 验证码为 6 位数字，10 分钟有效，最多输错 5 次。重发废弃旧码，确认后一次性消费，数据库只保存验证码的 HMAC 摘要。
- 验证码摘要使用独立 `EMAIL_CODE_SECRET`；未配置时回落 `SMTP_PASSWORD`。轮换该密钥会使在途验证码失效。
- 发送限制为每个账号间隔 60 秒、滚动 1 小时 5 次、滚动 24 小时 10 次，同一地址 24 小时 3 次，整个实例 24 小时 100 次。地址匹配时去除首尾空格并转为小写，唯一性只在确认阶段校验。
- 发信失败保留可查询的失败状态，允许冷却结束后重发。验证码刚进入后台发送时重启服务的，可能需要等冷却结束后重新请求。

### 2.17.2 错误

| HTTP | 错误码 | 说明 |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | 需要账号 Cookie 会话 |
| 422 | `INVALID_EMAIL` | 无法使用输入的收件邮箱 |
| 422 | `EMAIL_CODE_INVALID` | 验证码不匹配、尚未发送或错误次数用尽 |
| 422 | `EMAIL_CODE_EXPIRED` | 无有效验证码 |
| 422 | `EMAIL_NOT_VERIFIED` | 非主账号且没有个人邮箱时开启提醒 |
| 422 | `INVALID_QUERY_PARAM` | 开关参数需要布尔值 |
| 409 | `EMAIL_ALREADY_BOUND` | 验证地址已被其他账号绑定 |
| 429 | `EMAIL_RATE_LIMITED` | `details.retryAfterSec` 给出等待秒数 |
| 503 | `EMAIL_NOT_CONFIGURED` | 当前没有邮件发件配置 |

### 2.17.3 投递

预算告警仍按每月每个预算的每档阈值去重。首次绑定时默认开启提醒，之前已经显式关闭的账号在验证或换绑后仍保持关闭。等待确认新地址期间继续使用旧地址，每次后台领取任务时读取当前收件人。主账号没有个人邮箱时可回退到部署者配置的 `SMTP_TO`；显式关闭优先，关闭后仍可重新开启默认收件人。

关闭时会保留告警记录并取消尚未发送的队列任务，重新开启后只发送新触发的告警。已经交给 SMTP 的邮件无法撤回。现有 SMTP 投递重试规则沿用 #109。

## 3. 数据字典（预设分类，ID 固定）

### 支出（kind = expense）

| ID | 名称 | 颜色 | 关键词 |
|---|---|---|---|
| 1 | 餐饮 | `#F97316` | 早餐、午餐、晚餐、夜宵、外卖、餐厅、饭店、食堂、咖啡、奶茶、瑞幸、星巴克、麦当劳、肯德基、火锅、烧烤、聚餐、AA |
| 2 | 交通 | `#3B82F6` | 地铁、公交、打车、滴滴、出租车、高铁、火车、机票、加油、停车、过路费、共享单车 |
| 3 | 购物 | `#EC4899` | 淘宝、京东、拼多多、超市、便利店、商场、衣服、鞋、数码、日用品、化妆品 |
| 4 | 居住 | `#10B981` | 房租、租金、水费、电费、燃气、物业、宽带、家政、维修 |
| 5 | 娱乐 | `#8B5CF6` | 电影、游戏、会员、订阅、KTV、旅游、酒店、演出、健身、剧本杀 |
| 6 | 医疗 | `#EF4444` | 医院、药店、挂号、体检、门诊、药、牙科 |
| 7 | 教育 | `#F59E0B` | 学费、课程、教材、书、培训、考试、网课 |
| 8 | 其他 | `#6B7280` | （兜底） |
| 13 | 贷款利息 | `#14B8A6` | 贷款利息、借款利息、房贷利息、还款利息、利息支出、分期利息、还利息、付利息、还息 |

### 收入（kind = income）

| ID | 名称 | 颜色 | 关键词 |
|---|---|---|---|
| 9 | 工资 | `#22C55E` | 工资、薪资、月薪、发薪、薪酬、奖金、年终奖、绩效、提成、兼职、外快、稿费、劳务 |
| 10 | 转账 | `#F472B6` | 转账、收款、入账、红包、礼金、压岁钱 |
| 11 | 其他收入 | `#9CA3AF` | 利息、分红、基金、股票、理财、收益、报销 |

### 负债（kind = liability，v1.17 新增）

| ID | 名称 | 颜色 | direction | liabilityType | 关键词 |
|---|---|---|---|---|---|
| 12 | 贷款 | `#0EA5E9` | `income` | `loan` | 贷款、放款、下款 |
| 16 | 借款 | `#0EA5E9` | `income` | `borrowing` | 借款、借入、借到、借钱、向朋友借、向家人借、周转 |
| 17 | 本金还款 | `#6366F1` | `expense` | `null` | 还本金、本金还款、还借款、还贷款、偿还本金、还款 |

> - 12「贷款」在 v1.17 由 `kind=income` 改为 `kind=liability`，历史 category 12 的 `entry_type='normal'` 收入单会回填为 `entry_type='loan'`；13「贷款利息」仍是 `expense`。
> - 自定义类别 id 从 18 起；16/17 为预设追加，升级迁移若发现被自定义占用会顺延分配并同步引用。


> 自定义类别从 **18** 起自增；预设 12/13/16/17 冻结占用。类别 13 的关键词**不包含裸「利息」**，避免与类别 11「其他收入」竞争。

> 口径说明（v1.5）：**转账计入收入**；**贷款计入收入**；**退款**保持 v1.4 三态（等额作废 / 小于调整原单金额 / 大于作废 + 超出记收入）；**还款**保留原贷款、写 `settled_at`、不改原单金额。
>
> 还款计算：
>
> ```text
> outstandingCents = 原贷款金额 - SUM(principal_cents)
> diffCents = (principalCents ?? yuanToCents(amount)) - outstandingCents
> ```
>
> 判断顺序：**先**判「未提供拆分且 `yuanToCents(amount) > outstandingCents`」→ `AMBIGUOUS_LOAN_PAYMENT`；**再**判「显式 `principalCents > outstandingCents`」→ `INVALID_BATCH`。
>
> - `diffCents = 0`：写 `settled_at`，返回 `REPAYMENT_RECORDED_NEUTRAL`；
> - `diffCents < 0`：返回 `PARTIAL_REPAYMENT_RECORDED`；
> - `diffCents > 0`：理论上不可达（前面已按未拆分/显式本金分别拦截）；若出现，返回 `INVALID_BATCH`（`field: records[i].principalCents`）；
> - `interestCents` 只生成类别 13 的 `entry_type='normal'` 支出，**不参与** `outstanding`、`settled_at`、超额判断；
> - 退款超额仍产生两条记录：中性记录 + 超出部分的 `normal` 记录。
>
> **现金流口径**：贷款本金记收入、还款本金记中性、利息记支出，`netCents` 是「项目收支净额（排除中性本金还款）」，不等于现金流，也不等于损益；真正的负债/损益模型留给后续 `loans` 维度。
>
> **v1.5 已生效**：贷款还款改为「保留原单 + `settled_at`」；退款仍按三态（等额作废 / 小于调整 / 大于作废 + 超出记收入）。

---

## 4. 联调检查清单

模块 1 侧：

- [ ] 最简单记录（金额 + 时间齐全）→ 期望 `confirmed`
- [ ] 缺金额 → `pending_followup` + `MISSING_AMOUNT`；补发后 `confirmed`
- [ ] 缺时间，连续两轮不补 → 第二次回 `TIME_DEFAULTED_TO_CHAT_TIME` 且入库
- [ ] 未来时间 → 首轮 `FUTURE_TIME`，第二轮兜底
- [ ] 同一 `idempotencyKey` 重发 → `duplicate`，账单数不变
- [ ] 方向与类别冲突 → 首轮 `CATEGORY_KIND_MISMATCH`，第二轮按类别覆盖
- [x] 文本含「退款」→ 不带 id 首轮 `MISSING_ORIGINAL_TRANSACTION`；带无效 id 首轮 `ORIGINAL_NOT_FOUND`；次轮 → 中性记录 `entry_type='refund'`
- [x] 退款/还款金额等于原单 → 作废原单 + 中性记录；小于原单 → 调整原单金额 + 中性记录；大于原单 → 作废原单 + 中性记录 + 超出部分记收入/支出
- [ ] 缺 `sentAt` → 整批 `INVALID_BATCH`
- [ ] 入站 `userId` 与当前已认证 `userId`（Bearer/开发模式为 `DEMO_USER_ID`）不一致 → 整批 `INVALID_BATCH`

模块 3 侧：

- [ ] 四种 `dimension` 各调一次，`recent7` 返回 7 个连续日桶
- [ ] `breakdownBy=category` 时 `ratio` 分母正确
- [ ] 无数据月份 → `meta.isEmpty = true`
- [ ] 未传 `date` 却用 `dimension=day` → `422`
- [ ] 账单一览翻页用 `nextCursor`，两页无重复无遗漏

---

## 5. 变更与沟通约定

1. 本文档对应 `contract v1.x`（当前 **v1.18**，contract-change issue #151；#158 为 v1.17；#122 为 v1.16；#120 为 v1.15；#117 为 v1.14；v1.13 审计随 #108 补记；v1.12 已按 #110 冻结），**字段只增不删**；破坏性改动会提前在群里通知并升版本号。语义修正均不改变字段与端点形状，属澄清而非破坏性变更：
   - v1.2：`DUPLICATE_RECORD` 严重度由 `blocking` 改为 `warning`，与 §1.4「按成功处理」一致；
   - v1.2：`FUTURE_TIME` 增加 5 分钟时钟容差，把「未来」的判定边界写死；
   - v1.2：`occurredAt` 要求真实日历日期，拒绝 `2026-02-31` 这类 V8 会静默滚动的输入；
   - v1.3：退款/还款改为中性记录（`entry_type`），保留但不计入收支；移除 `REFUND_NOT_SUPPORTED`，新增 5 个反馈码；`summary` 恒只统计 normal，`meta.isEmpty` 依据区间是否有任何记录；
   - v1.4：退款/还款按金额三态——等额作废原单，少于原单调整原单金额，超出部分记收入（退款）/支出（还款）；新增 `ORIGINAL_AMOUNT_ADJUSTED`、`REFUND_EXCESS_AS_INCOME`、`REPAYMENT_EXCESS_AS_EXPENSE` 三个反馈码。
   - v1.5：新增预设类别 13「贷款利息」（自定义从 14 起）、入站 `repaymentPart` / `principalCents` / `interestCents`、`settled_at` 结清标记；贷款还款改为保留原单并标记结清（2C），显式原单匹配取消 30 天上限（1D）；新增 `ORIGINAL_TRANSACTION_AGED`、`PARTIAL_REPAYMENT_RECORDED`、`AMBIGUOUS_LOAN_PAYMENT`、`ORIGINAL_ALREADY_SETTLED`；明确现金流口径；升级迁移会把任意 id 的同名自定义「贷款利息」重命名为「贷款利息(旧N)」，并同步迁移其账单、预算与学习规则引用。
   - v1.6：账单一览响应新增 `matchedTransactionId`；退款/还款中性记录返回匹配原单 id，超额退款/还款派生的普通收支记录保留原单 id（#57/#60）。
   - v1.7：新增 §2.10 M1 受控上传（`POST /api/capture/uploads`）与草稿/追问补丁抽取（`POST /api/capture/extract`）；§2.6 新增 `INVALID_UPLOAD`、`INVALID_CAPTURE_INPUT`、`CAPTURE_EMPTY_RECOGNITION`、`AI_UPSTREAM_ERROR` 四个错误码（#24）。
   - v1.8：新增 §2.11 原始小票读取（`GET /api/transactions/:id/receipt`）及 §2.6 的 `RECEIPT_NOT_FOUND`（#81）。
   - v1.9：新增 §2.12 记账成长进度（`GET /api/stats/recording-progress`），返回累计记账天数、成长阶段与近七天明细（#79、#94）。
   - v1.10：§2.3 `GET /api/transactions` 新增可选参数 `keyword`（完整 `merchant`/`note` 参数化 `LIKE`，50 code point 上限）、`filter.keyword` 与 `items[].rawText` / `items[].rawTextTruncated`（先 `trim` 后 200 code point 截断的入库快照前缀），明确 `meta.isEmpty` 按筛选集计算及任意筛选变化重置游标（#96）。
   - v1.11：§2.13 新增 AI 助手多轮对话 `POST /api/assistant/chat`（Responses 协议 `/v1/responses`、`store: false` 与 6 个受控只读/草稿工具），§2.6 新增 `INVALID_ASSISTANT_INPUT`（#104）。
   - v1.12：§0.1 与 §2.14 新增 DSH 风格多用户账号密码认证与 SQLite `auth_sessions` 设备会话管理（`/api/auth/*`），§2.6 只增不删地新增 `INVALID_AUTH_INPUT`、`AUTH_USERNAME_TAKEN`、`AUTH_RATE_LIMITED`、`AUTH_REGISTRATION_DISABLED`、`AUTH_SESSION_NOT_FOUND`、`FORBIDDEN`，同时完整兼容既有 `APP_AUTH_TOKEN` Bearer 与 `DEMO_USER_ID`。
   - v1.13：新增 §2.15 月度收支异常审计 `GET /api/audit/monthly`——按类别 × 方向对比「审计月」与「最近 N 个有有效账单月份」的中位数，返回支出高于中位数、收入低于中位数与新增收入类别（含金额、差额、百分比）；同时新增 7 个 `AUDIT_*` 阈值环境变量（响应回显）。只增不删，不写 `anomaly_flag`（#108）。
   - v1.14：§2.3 `GET /api/transactions` 新增可选参数 `categoryIds`（逗号分隔正整数，与 `categoryId` 互斥，去重后最多 50 个，超限返回 `422 INVALID_QUERY_PARAM` 且 `field: "categoryIds"`）与响应 `filter.categoryIds`；§2.2 `GET /api/stats` 的 `categoryIds` 同样受去重后最多 50 个约束；前端多选类别与关键词搜索改由服务端筛选，游标与 `summary` 口径不变（#117）。
   - v1.15：§2.13 新增受控只读工具 `audit_last_month`，复用 §2.15 月度审计口径，支持可选 `month`，按当前用户隔离（#120）。
   - v1.16：启用单笔消费异常 `transactions.anomaly_flag`，`GET /api/transactions` 新增 `anomalyReason`，复用 `AUDIT_*` 阈值；导入/PATCH 时重算、作废时清除，不回填历史（#122）。
    - v1.17：类别新增第三种 `kind='liability'`（贷款/借款到账、本金还款），类别条目新增 `direction` 与 `liabilityType`；账本 `direction` 明确为现金流方向，`entry_type` 只增 `loan`；新增 §2.16 `GET /api/stats/liability-balance`（剩余本金、贷款/借款拆分、未结清笔数、`asOf`=服务端当天）；迁移 008 重建类别/账本表并回填历史 category 12 收入单为 `loan`、`repayment` 归入本金还款（#158）。
    - v1.18：新增 §2.17 预算邮件个人邮箱设置（4 个 `/api/budgets/email-settings*` 端点、验证码 HMAC 摘要与限频、`EMAIL_CODE_SECRET` 独立密钥、主账号 `SMTP_TO` 回退可重新开启）；迁移 007 建表，008 为负债迁移（#151）。
2. 模块 2 的实现在 `backend/` 下，接口以本文档为准；代码合并后如有差异，以代码为准并同步更新本文档。
3. 模块 1 / 3 需要新增字段或接口（比如「按商户统计」），先在群里提，确认后由模块 2 加，**不要各自约定后直接改**。
4. 联调问题优先带三样东西：`batchId` / `recordId` / 接口返回原文，方便直接查 `intake_log`。
