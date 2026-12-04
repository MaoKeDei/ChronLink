# 竹络｜ChronLink 启动器 AI 助手 · 用户中心签发 Key 契约 v1

状态：**待云端实施**（2026-12-05）
对象：`user.camzy.tech` 用户中心后端
客户端：启动器 `apps/app` + `apps/app-lib`（Rust）+ AI 伙伴前端

---

## 0. 目标与边界

玩家在启动器里「用竹络账号登录」一次，用户中心**自动签发一把 AI Key**，此后 AI 伙伴的问答只需要这把 Key：

- Key **只能换 AI 对话额度**，不能读账号、不能读同步数据、不能当 SSO 令牌用。
- 真实上游凭证（智谱 token 之类）**只存在云端**，任何情况下不下发到客户端。
- 客户端不存 Key 明文：Rust 侧进系统 keyring，前端永远拿不到。
- 未登录或 Key 失效时，AI 伙伴自动退回**离线话题库**，不允许出现"点了没反应"。

链路只有一条：

```
启动器(设备码登录) → 用户中心签发 clk_xxx
启动器 → POST /launcher/ai/chat (Authorization: Bearer clk_xxx)
用户中心 → 校验限额 → 转发智谱/其他模型 → 流式或整段返回
```

---

## 1. 给用户中心项目 Agent 的提示词（可直接粘贴）

> 你在 `user.camzy.tech` 用户中心后端工作。现在需要为「竹络 ChronLink 启动器」增加一把 **AI Key**：玩家用启动器账号登录后自动签发，用来调用启动器的 AI 伙伴。
>
> 必须满足：
>
> 1. **登录即签发**：设备码流程（`/oauth/token`）发放 access token 并成功解析出用户后，若该用户还没有有效的 launcher AI key，就生成一把新的并随令牌响应一起返回（字段 `ai_key`，见契约）。已存在有效 key 时直接返回同一把，**不要每次登录都新建**，否则玩家多设备登录会互相踢掉。
> 2. **Key 形态**：`clk_` + 32 字节随机（base32 小写，无 padding），总长 48。服务端**只存 SHA-256 摘要**，明文仅在签发时返回一次；列表接口只能给出前缀（前 10 位）与状态，不得回显明文。
> 3. **独立命名空间**：Key 不参与 SSO 鉴权，不能被 `/oauth/*`、同步接口识别；反过来 SSO token 也不能调 `/launcher/ai/*`。
> 4. **额度**：默认每 Key 每日 60 次对话、每分钟 5 次；计数按「自然日（Asia/Shanghai）」。超额返回 429 + `Retry-After`。
> 5. **可吊销、可轮换**：玩家在用户中心页面能「吊销」「换一把」；吊销后 60 秒内必须失效（缓存 TTL 不得更长）。设备丢失场景要能按设备单独吊销。
> 6. **审计**：每次调用记录 `key_prefix / user_id / 设备标识 / 时间 / token 用量 / 上游状态码`，保留 7 天，不含对话正文。
> 7. **不要**在客户端内置任何上游凭证；上游 Key 读写只在服务端环境变量里。
> 8. 所有接口返回 JSON、UTF-8，错误结构统一 `{ "error": { "code": "...", "message": "..." } }`。

---

## 2. 接口

### 2.1 登录响应中携带 Key

`POST /oauth/token` 成功响应增加一个字段（其余字段保持不变）：

```json
{
  "access_token": "...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "ai_key": {
    "token": "clk_ab12cd34ef56gh78ij90kl12mn34op56",
    "prefix": "clk_ab12cd",
    "issued_at": "2026-12-05T10:00:00+08:00",
    "daily_limit": 60,
    "per_minute_limit": 5
  }
}
```

`ai_key.token` **只在本次登录返回一次**。客户端拿到后立即写 keyring，之后不再请求。

### 2.2 查询当前 Key 状态

```http
GET /launcher/ai/key
Authorization: Bearer <SSO access token>
```

```json
{
  "prefix": "clk_ab12cd",
  "status": "active",           // active | revoked | expired
  "issued_at": "2026-12-05T10:00:00+08:00",
  "last_used_at": "2026-12-05T12:31:07+08:00",
  "usage_today": 12,
  "daily_limit": 60,
  "device_label": "Windows · DESKTOP-XXXX"
}
```

### 2.3 轮换

```http
POST /launcher/ai/key/rotate
Authorization: Bearer <SSO access token>
```

返回结构同 2.1 的 `ai_key`。旧 Key 立即失效。

### 2.4 吊销

```http
POST /launcher/ai/key/revoke
Authorization: Bearer <SSO access token>
{ "prefix": "clk_ab12cd" }
```

### 2.5 对话（客户端唯一会用到的 Key 接口）

```http
POST /launcher/ai/chat
Authorization: Bearer clk_xxx
Content-Type: application/json

{
  "messages": [
    { "role": "system", "content": "（启动器给的上下文，≤2000 字符）" },
    { "role": "user", "content": "Java 启动不了怎么办" }
  ],
  "lang": "zh",
  "client": { "version": "1.12.0", "os": "windows" }
}
```

```json
{ "reply": "……", "model": "glm-4.6-flash", "usage": { "prompt": 312, "completion": 180 } }
```

错误码（客户端按键值处理，不看文案）：

| HTTP | code | 客户端行为 |
|---|---|---|
| 401 | `AI_KEY_INVALID` | 清掉本地 Key，回离线话题库，提示重新登录 |
| 403 | `AI_KEY_REVOKED` | 同上，文案「这把钥匙已在用户中心被吊销」 |
| 429 | `AI_RATE_LIMITED` | 提示「今天聊得有点多，明天再来」+ `Retry-After` |
| 502/504 | `AI_UPSTREAM_ERROR` | 提示稍后重试，不降级到离线库（避免答错） |

---

## 3. 存储（MySQL / D1 均可）

```sql
CREATE TABLE launcher_ai_keys (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id       VARCHAR(64)  NOT NULL,
  prefix        CHAR(10)     NOT NULL,
  key_sha256    CHAR(64)     NOT NULL,          -- 只存摘要
  device_label  VARCHAR(64)  NULL,
  status        ENUM('active','revoked') NOT NULL DEFAULT 'active',
  issued_at     DATETIME     NOT NULL,
  revoked_at    DATETIME     NULL,
  last_used_at  DATETIME     NULL,
  UNIQUE KEY uk_prefix (prefix),
  UNIQUE KEY uk_hash (key_sha256),
  KEY idx_user (user_id, status)
);

CREATE TABLE launcher_ai_usage (
  id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id     VARCHAR(64) NOT NULL,
  key_prefix  CHAR(10)    NOT NULL,
  day         DATE        NOT NULL,
  calls       INT UNSIGNED NOT NULL DEFAULT 0,
  prompt_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  completion_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uk_day (key_prefix, day)
);
```

一个用户同一时刻**最多一把 active Key**；多设备登录复用同一把，`device_label` 取最近一次。

---

## 4. 启动器侧接入（本次一并实现）

1. `packages/app-lib/src/api/ai/` 增加一个内置 provider：`chronlink-cloud`。它不落任何上游凭证，只有 Key。
2. 登录成功后把 `ai_key.token` 写入 keyring（`theseus::state::store::secrets`），键名 `chronlink-ai-key`。
3. `ai_companion_ask` 的 provider 选择顺序：用户手动配的 provider → `chronlink-cloud`（有 Key 时）→ 离线话题库。
4. 401/403 时清 Key 并把状态回传给前端，AI 伙伴顶部的「还没启用 AI 模型 · 去设置」改成「登录竹络账号以启用 AI」。
5. 设置 → AI 页面加一行只读展示：Key 前缀、今日用量 / 上限、设备名、「在用户中心管理」外链。

---

## 5. 验收清单（云端交付前自查）

- [ ] 同一账号两次设备码登录，返回**同一把** Key，前缀一致。
- [ ] 吊销后 60 秒内 `/launcher/ai/chat` 返回 403。
- [ ] 轮换后旧 Key 立刻 401，新 Key 可用。
- [ ] 第 61 次对话返回 429，且第二天 0 点自动恢复。
- [ ] 数据库里搜不到任何明文 `clk_`，只有 SHA-256。
- [ ] Key 调 `/oauth/me` 被拒；SSO token 调 `/launcher/ai/chat` 被拒。
- [ ] 审计表 7 天后自动清理，不含对话正文。
