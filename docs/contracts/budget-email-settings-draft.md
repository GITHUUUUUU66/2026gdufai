# 预算邮件个人邮箱设置草案（#151）

本地验证版接口，版本号由契约维护方确定。个人收件人和验证请求存放在预算邮件专用表中，按登录账号隔离。

## 接口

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

- `available` 表示发件 SMTP 配置齐全。`usesServerDefault` 表示主账号当前使用部署配置的默认收件人，响应只包含该标志。
- `verificationStatus` 为 `sending`、`sent`、`failed` 或 `null`。`sent` 表示 SMTP 接受了验证码邮件，邮件可能仍在投递。没有有效的验证请求时，状态和 `pendingEmail` 都为 `null`。
- 验证码为 6 位数字，10 分钟有效，最多输错 5 次。重发废弃旧码，确认后一次性消费，数据库只保存验证码的 HMAC 摘要。
- 发送限制为每个账号间隔 60 秒、滚动 1 小时 5 次、滚动 24 小时 10 次，同一地址 24 小时 3 次，整个实例 24 小时 100 次。地址匹配时去除首尾空格并转为小写，唯一性只在确认阶段校验。
- 发信失败保留可查询的失败状态，允许冷却结束后重发。验证码刚进入后台发送时重启服务的，可能需要等冷却结束后重新请求。

## 错误

| HTTP | 错误码 | 说明 |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | 需要账号 Cookie 会话 |
| 422 | `INVALID_EMAIL` | 无法使用输入的收件邮箱 |
| 422 | `EMAIL_CODE_INVALID` | 验证码不匹配、尚未发送或错误次数用尽 |
| 422 | `EMAIL_CODE_EXPIRED` | 无有效验证码 |
| 422 | `EMAIL_NOT_VERIFIED` | 开启提醒前需验证个人邮箱 |
| 422 | `INVALID_QUERY_PARAM` | 开关参数需要布尔值 |
| 409 | `EMAIL_ALREADY_BOUND` | 验证地址已被其他账号绑定 |
| 429 | `EMAIL_RATE_LIMITED` | `details.retryAfterSec` 给出等待秒数 |
| 503 | `EMAIL_NOT_CONFIGURED` | 当前没有邮件发件配置 |

## 投递

预算告警仍按每月每个预算的每档阈值去重。首次绑定时默认开启提醒，之前已经显式关闭的账号在验证或换绑后仍保持关闭。等待确认新地址期间继续使用旧地址，每次后台领取任务时读取当前收件人。主账号没有个人设置时可回退到部署者配置的 `SMTP_TO`，显式关闭优先。

关闭时会保留告警记录并取消尚未发送的队列任务，重新开启后只发送新触发的告警。已经交给 SMTP 的邮件无法撤回。现有 SMTP 投递重试规则沿用 #109。
