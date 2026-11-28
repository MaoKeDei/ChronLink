# 竹络｜ChronLink 账号与配置同步接口契约 v3

状态：**已定案**（v1 末章 7 条开放问题由云端于 2026-11-28 全部答复；v3 并入云端「阶段 0」存储迁移与基址拆分通报；第 13 章为 P1 客户端实现定案（2026-11-28 双方确认），P1 进入实现）
对象：`user.camzy.tech` SSO 后端（云端分支）
客户端：启动器 `apps/app` + `apps/app-lib`（Rust），Windows x64 / arm64

---

## 0. 边界与前提

1. **账号与 Minecraft 正版完全解耦**。竹络账号只承载「用户偏好与配置」。MSA/Xbox/MC 令牌永不经过云端，`client_secret` 永不进入客户端。
2. **离线优先**。本地 SQLite 是唯一权威来源，同步是后台异步增量；网络不可用时启动器功能不受影响，恢复后补传。
3. **默认合并，不默认覆盖**。首次登录必须先 diff 预览再写入，禁止静默覆盖本机配置。
4. 云端不存储 mod jar、资源包、世界存档、日志、截图。只存文本配置与清单（含 hash）。
5. 协议基于「记录 + 字段 + 版本」，不做整文件镜像，不做 CRDT（本期用不到）。

现有可复用的本地资产：`packages/app-lib/src/state/sync_state/` 已有一套 manifest 式共享源（`synced_servers` / `synced_hotbar_state` / `synced_game_option_values` / `synced_pack_catalog` 等，schema_version = 1），P4 阶段直接以该结构作为上传载荷，无需新造格式。

---

## 1. 认证（设备码流程，RFC 8628）

启动器作为独立 OAuth 客户端 `chronlink-desktop`，**公共客户端、无 secret**。

### 1.1 申请设备码

```http
POST /oauth/device/code
Content-Type: application/json

{
  "client_id": "chronlink-desktop",
  "scope": ["account.read", "sync.read", "sync.write"]
}
```

```json
{
  "device_code": "长随机串（服务端存储，10 分钟有效）",
  "user_code": "ABCD-EFGH",
  "verification_uri": "https://user.camzy.tech/device",
  "verification_uri_complete": "https://user.camzy.tech/device?code=ABCD-EFGH",
  "expires_in": 600,
  "interval": 5
}
```

### 1.2 轮询换取令牌

```http
POST /oauth/token
Content-Type: application/json

{ "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
  "device_code": "...", "client_id": "chronlink-desktop" }
```

成功（HTTP 200）：

```json
{
  "access_token": "...", "token_type": "Bearer", "expires_in": 900,
  "refresh_token": "...", "refresh_expires_in": 7776000,
  "scope": "account.read sync.read sync.write",
  "account": { "id": "acct_7Qm2xK9vR4tLwZ8pYb3Nc1", "display_name": "喵科大小助手", "avatar_url": null }
}
```

等待中必须返回 **HTTP 400** + `{"error":"authorization_pending"}`（不得用 202/空 400），`slow_down` 时客户端把轮询间隔 +5s。

### 1.3 刷新与吊销

- `POST /oauth/token`，`grant_type=refresh_token`；**每次刷新轮换 refresh_token**，旧的立即作废。
- 复用已作废的 refresh_token → 该 token family 全部吊销 + 返回 `invalid_grant`（防盗用）。
- `POST /oauth/revoke`，body `{ "token": "..." }`，对 access 与 refresh 均有效，返回 200 无条件。
- 启动器登出、切换账号、删除账号一律先 revoke。

### 1.4 当前账号

```http
GET /api/v1/me     Authorization: Bearer <access_token>
```

```json
{ "account_id": "acct_7Qm2xK9vR4tLwZ8pYb3Nc1", "display_name": "...", "created_at": "2026-05-01T00:00:00Z",
  "quotas": { "bytes_used": 10240, "bytes_limit": 5242880, "docs_limit": 2000 } }
```

---

## 2. 数据模型

一条同步记录：

```json
{
  "ns": "settings",
  "id": "default",
  "rev": 7,
  "updated_at": "2026-11-28T06:20:11Z",
  "device_id": "d_9f3a...",
  "fields": { "theme": "dark", "locale": "zh-CN" },
  "tombstone": false
}
```

- `ns` 命名空间：`settings` / `keybinds` / `instance` / `instance_content` / `server` / `hotbar`。
- `id`：`settings` 恒为 `default`；`instance*` 用客户端持久化的 `instance_uid`（UUIDv4，**不是**实例名，改名不影响身份）；`server` 用 `host:port` 的 sha256 前 16 位；`hotbar` 用 `instance_uid`。
- `rev`：服务端单调递增，每次接受写入 +1。客户端提交时带 `base_rev`，用于乐观并发。
- `updated_at`：**客户端**写入时刻（UTC，毫秒精度），服务端仅在缺失时补 now，不改写客户端值——字段级 LWW 依赖它，服务端时间会掩盖真实先后。
- **线上格式（已定案）**：`updated_at` 一律为 RFC 3339 UTC 字符串、固定三位毫秒 + `Z`（`2026-11-28T06:20:11.123Z`）；服务端库内以 `bigint` 毫秒存储，只在读写边界转换，不得输出 ISO 无毫秒或本地时区形式。
- `fields`：扁平键值（值可为 string/number/bool/array/object，单层不做深层 diff）。字段名大小写敏感，`snake_case`。
- `tombstone`：删除标记，保留 30 天后物理清理。删除必须走 tombstone，不得直接消失（否则其它设备会把它当成「未同步」重新上传）。

---

## 3. 接口

统一前缀 `/api/v1/sync`，全部需 `Authorization: Bearer`，全部 `Accept: application/json`。

### 3.1 全量快照（首次登录 / 换设备）

```http
GET /api/v1/sync/snapshot?ns=settings,instance,instance_content&limit=200&page_token=
```

```json
{
  "epoch": "e_20261128",
  "cursor": "c_1042",
  "page_token": null,
  "docs": [ { ...记录... } ]
}
```

- `epoch`：账号级同步代次。服务端做「重置云端」或账号迁移时才变。客户端发现 `epoch` 变化 → 丢弃本地 cursor，重新全量并提示用户「云端配置已被重置」。
- 分页：`page_token` 非 null 时必须继续翻页，直到它为 null。
- 单次最多 200 条。

### 3.2 增量拉取

```http
GET /api/v1/sync/changes?since=c_1042&limit=200&page_token=
```

返回同上结构。`since` 过期（服务端只保留 90 天变更日志）时返回 **HTTP 409** `{"error":"cursor_expired","epoch":"e_..."}`，客户端退回快照流程。

### 3.3 推送

```http
POST /api/v1/sync/push
Idempotency-Key: <uuid，同一批重试必须复用>

{
  "device_id": "d_9f3a...",
  "base_cursor": "c_1042",
  "ops": [
    {
      "op": "upsert",
      "ns": "settings", "id": "default", "base_rev": 7,
      "updated_at": "2026-11-28T06:20:11.123Z",
      "fields": { "theme": "dark" }
    },
    { "op": "delete", "ns": "instance", "id": "uuid...", "base_rev": 3 }
  ]
}
```

响应：

```json
{
  "cursor": "c_1050",
  "applied": [ { "ns": "settings", "id": "default", "rev": 8 } ],
  "conflicts": [
    { "ns": "settings", "id": "default",
      "reason": "rev_mismatch",
      "server_doc": { ...完整服务端记录... },
      "client_fields": { "theme": "dark" } }
  ],
  "quota": { "bytes_used": 10240, "bytes_limit": 5242880 }
}
```

规则：

- `base_rev` 与当前 `rev` 不符 → 不写入，进 `conflicts`（`rev_mismatch`）。
- 同一记录在同一批里被两次写入 → `409 duplicate_op`。
- 每批上限 100 ops，单条 `fields` 序列化后 ≤ 64 KB。
- **幂等**：同一 `Idempotency-Key` 在 24 小时内重放必须返回同一结果且不重复 +1 rev。

### 3.4 冲突裁决

```http
POST /api/v1/sync/resolve

{ "ns": "settings", "id": "default", "base_rev": 8,
  "choice": "merge", "fields": { "theme": "dark" } }
```

`choice`：`server`（保留云端，丢弃本地）、`client`（以本地覆盖）、`merge`（只写 `fields` 中列出的键）。服务端对 `merge` 做字段级合并，未列出的键保持云端值。返回更新后的记录。

### 3.5 设备登记与撤销

`device_id` 由客户端持久化生成（`d_` 前缀，UUIDv4 去连字符），首次推送前必须先登记。三条端点均按账号隔离，只能操作本人设备。

**登记 / 改名 / 刷新活跃**

```http
PUT /api/v1/sync/devices/{device_id}

{ "name": "家里的台式机", "platform": "windows-x64", "app_version": "1.11.2" }
```

服务端刷新 `last_seen_at`，返回 200。

**设备列表（给「已登录设备」UI 用）**

```http
GET /api/v1/sync/devices
```

```json
{ "devices": [
  { "device_id": "d_9f3a...", "name": "家里的台式机",
    "platform": "windows-x64", "app_version": "1.11.2",
    "last_seen_at": "2026-11-28T06:20:11.123Z", "current": true }
] }
```

`current` 表示该设备就是发起本次请求的设备。按 `last_seen_at` 倒序，最多 20 台。

**撤销**

```http
DELETE /api/v1/sync/devices/{device_id}
```

返回 200，软撤销记 `revoked_at`，同时吊销该设备全部 access / refresh。此后该设备任一同步请求返回 `403 device_revoked`；要重新接入必须重走设备码登录。`device_id` 不得复用。

### 3.6 数据删除

- `DELETE /api/v1/sync/all` → 清空该账号全部同步记录（保留 tombstone，epoch 递增）。
- `DELETE /api/v1/me` → 注销账号：同步数据 7 天内物理删除，账号本体按 SSO 既有流程。

---

## 4. 字段表

### 4.1 `settings`（ns=settings, id=default）

| 键 | 同步 | 说明 |
| --- | --- | --- |
| `theme` / `theme_source` / `custom_theme_colors` / `accent_color` | ✅ | 外观套装 |
| `locale` | ✅ | 界面语言 |
| `ui_font` / `mono_font` | ✅ | 字体（**只存字体名，不存路径**） |
| `home_layout` / `minimal_home_instance_id` / `hidden_nav_items` / `default_page` / `toggle_sidebar` / `sidebar_instance_count` | ✅ | 布局 |
| `custom_background_blur` / `custom_background_opacity` / `custom_background_component_opacity` / `transparent_background*` | ✅ | 参数同步 |
| `custom_background_path` | ❌ | 本机绝对路径 |
| `minecraft_metadata_source` / `minecraft_file_source` / `modrinth_source` / `curseforge_source` / `use_*_mirror` / `auto_concurrent_downloads` / `force_multiconnection_downloads` / `forced_max_concurrent_downloads` / `max_concurrent_downloads` / `max_concurrent_writes` | ✅ | 下载策略（**不跟随机器**，跟人走） |
| `extra_launch_args` / `custom_env_vars` / `hook_pre_launch` / `hook_wrapper` / `hook_post_exit` | ✅ | 启动策略（hook 中存在本机路径时由客户端在上传前做占位符替换，见 6.2） |
| `mc_memory_auto` / `mc_memory_max` / `mc_memory_optimize` / `mc_force_fullscreen` / `mc_maximize_window` | ✅ | |
| `mc_game_resolution_x` / `mc_game_resolution_y` | ⚠️ | 默认同步；分辨率不匹配的显示器上由客户端按屏幕尺寸夹取，并在 UI 标注「来自云端，已适配」 |
| `auto_set_java_high_performance_mode` / `minecraft_use_console_java` / `log_level` / `resource_chinese_filenames` / `resource_preserve_filenames` / `default_game_language` | ✅ | |
| `telemetry` / `personalized_ads` / `discord_rpc` / `telemetry_consent_version` | ✅ | 属用户意愿，跟人走 |
| `sync_features_across_devices` / `show_*_tab_in_instances` / `hide_nametag_skins_page` / `nametag_uses_app_font` / `custom_window_title_enabled` / `default_window_title` / `enter_lightweight_mode_on_game_launch` / `close_behavior` / `auto_hide_downloads_button` / `home_widgets` / `home_widget_background_opacity` / `doh_enabled` / `allow_external_scheme` / `allow_privileged_scheme` / `advanced_rendering` / `native_decorations` / `developer_mode` | ✅ | |
| `custom_dir` / `prev_custom_dir` / `backup_repository_path` | ❌ | 本机目录 |
| `proxy_mode` / `proxy_url` / `proxy_username` / `proxy_password` | ❌ | 网络环境相关，且含凭据 |
| `curseforge_api_key` | ❌ | 凭据 |
| `skipped_update` / `pending_update_toast_for_version` / `local_version` / `version` | ❌ | 设备状态 |
| `onboarded` / `onboarding_version` / `onboarded_steps` / `oobe_completed_steps` / `onboarding_instance_tour_completed` | ⚠️ | 同一用户的引导不应重复看：`true` 可上行，但**只做「已看过」的单向合并**（本地 true 不被云端 false 覆盖） |
| `feature_flags` / `migrated` / `telemetry_identity` | ❌ | 内部状态 |

### 4.2 `instance`（ns=instance, id=instance_uid）

```json
{ "name": "1.21.1 生存", "icon": "builtin:survival", "game_version": "1.21.1",
  "loader": "fabric", "loader_version": "0.16.5",
  "groups": ["生存"], "favorite": true, "created_at": "...",
  "last_played_at": "..." }
```

不同步：`path`、`size`、`last_synced_at` 等本机派生值。`last_played_at` 由客户端在各设备间取最新，仅作展示。

### 4.3 `instance_content`（ns=instance_content, id=instance_uid）

只存清单：

```json
{ "entries": [
    { "kind": "mod", "source": "modrinth", "project_id": "AANobbMI",
      "version_id": "abc123", "file_name": "sodium-0.5.11.jar",
      "sha512": "…", "size": 1234567, "enabled": true } ] }
```

规则：换设备只按 `sha512` 校验并重新下载，**不上传文件本体**。无法在源站找回的文件（手动拖入的 jar）标记 `source: "local"`，只存 `file_name` + `sha512`，并在 UI 提示「该文件需手动补齐」。

### 4.4 `server` / `hotbar`

直接复用 `sync_state` 的既有记录结构（`schema_version: 1`），按 `server` / `hotbar` 两个 ns 上传；本地 manifest 的 `revision` 映射为服务端 `rev` 的客户端侧对照值，`base_rev` 用上次成功推送时服务端返回的 rev。

---

## 5. 冲突与合并

1. **字段级 LWW**，不整条覆盖。客户端推送前对每个键比较本地与云端 `updated_at`，只有更新的键进 `fields`。
2. **时钟容差 60 秒**：两侧差值在 60s 内视为「同时」，此时即便 time 更大也生成冲突记录，交用户裁决（防止设备时钟漂移导致静默丢失）。
3. **删除优先于修改**：云端 tombstone 存在时，任何非删除写入返回 `409 tombstoned`，客户端在 UI 里问「恢复该实例 / 彻底删除」。
4. **冲突中心**：所有未自动解决的冲突进本地表 `sync_conflicts`，在 `设置 → 账号与同步` 显示为待确认条目；未处理不阻塞同步（其余记录继续同步）。
5. **实例身份**：`instance_uid` 一旦生成永不变；实例改名只改 `name` 字段。
6. 单账号最多 2000 条记录 / 5 MB；超限返回 `413 quota_exceeded`，客户端提示「清理已删除实例」。

---

## 6. 客户端实现映射（供后端对齐，不需实现）

### 6.1 存储

- 新增 SQLite 表：`sync_outbox`（待推送 ops）、`sync_cursor`（`account_id`、`epoch`、`cursor`、`device_id`）、`sync_conflicts`、`instance_uid`（`instance_id` → `uid` 映射，加一次惰性回填迁移）。
- 网络层走既有 `reqwest` + 统一超时/重试；推送重试指数退避，最多 5 次，`Idempotency-Key` 复用。

### 6.2 路径占位符

上传前把 `extra_launch_args`、`hook_*`、`custom_env_vars` 中出现的本机路径替换为占位符，避免把 `C:\Users\<name>` 带上去：

| 占位符 | 含义 |
| --- | --- |
| `${INSTANCE_DIR}` | 实例目录 |
| `${GAME_DIR}` | `.minecraft` |
| `${JAVA_HOME}` | 当前 Java |
| `${HOME}` | 用户目录 |
| `${DATA_DIR}` | 启动器数据目录 |

下载侧反向替换为本机实际路径；无法解析的占位符保留原文并在 UI 提示，不静默丢弃。

### 6.3 令牌存储

access/refresh token 用 Windows DPAPI（`CryptProtectData`，CurrentUser 作用域）加密后写入本地配置目录，文件名不含账号信息；**不写入 SQLite 明文、不进日志、不进崩溃报告、不进任何上传字段**。登出时删除文件并 revoke。

---

## 7. 错误码

| HTTP | `error` | 含义 / 客户端动作 |
| --- | --- | --- |
| 400 | `authorization_pending` | 设备码未确认，继续轮询 |
| 400 | `slow_down` | 轮询过快，间隔 +5s |
| 400 | `invalid_grant` | 设备码/刷新令牌失效，重新登录 |
| 401 | `invalid_token` | access 过期，先刷新 |
| 403 | `device_revoked` | 该设备已被移除，停止同步并提示 |
| 403 | `scope_denied` | 缺 `sync.write` 等作用域 |
| 404 | `unknown_namespace` | ns 未开放 |
| 409 | `rev_mismatch` | 版本冲突，进冲突中心 |
| 409 | `cursor_expired` | 变更日志过期，退回快照 |
| 409 | `tombstoned` | 记录已删除 |
| 409 | `duplicate_op` | 同批重复写同一条 |
| 413 | `payload_too_large` | 单条或单批超限 |
| 413 | `quota_exceeded` | 账号配额用尽 |
| 429 | `rate_limited` | 附带 `Retry-After`，按秒退避 |
| 500/503 | `server_error` / `maintenance` | 指数退避，最多 5 次 |

错误体统一：`{ "error": "...", "message": "人类可读", "request_id": "..." }`。客户端日志只记 `request_id` 与 `error`，不记 body 全文。

---

## 8. 安全与隐私

1. 全部接口仅 HTTPS，`Strict-Transport-Security` 开启；拒绝明文 `http://`。
2. 服务端只存 refresh_token 的 **hash**（SHA-256 + 每 token 盐），不存明文；不存任何 MSA/Xbox/MC 凭据。
3. 账号数据最小化：只存 `account_id`/显示名/同步记录；不采 IP 归属地、不采设备指纹。
4. 提供 `GET /api/v1/sync/export`（导出全量 JSON，给用户带走）与 `DELETE /api/v1/sync/all`。
5. 日志脱敏：`fields` 内容不得进服务端访问日志。
6. 限流：按账号读写分桶 —— 读桶 120 次/分钟（`GET /me`、`/snapshot`、`/changes`、`/devices`、`/export`），写桶 60 次/分钟（`/push`、`/resolve`、`PUT|DELETE /devices`、`/oauth/revoke`）；`/push` 额外按 `ceil(ops/20)` 加权计入写桶，单批 ≤100 ops 不变。IP 桶 200 次/分钟保留，设备码轮询独立计数、不占同步桶。超限 `429 rate_limited` 带 `Retry-After`。
7. 合规：境内用户数据留境内，隐私政策新增「账号与同步」章节并在首次登录前弹窗告知，与既有的「保存并继续」逻辑一致。

---

## 9. 分阶段

| 阶段 | 范围 | 完成判据 |
| --- | --- | --- |
| **P1** | 设备码登录、`/me`、`/snapshot`、`/changes`；**只读**：设置页展示「云端有 N 项配置与本地不同」的 diff，不写入 | 两台机器登录同一账号，能看到对方配置，且本地零改动 |
| **P2** | `settings` 单 ns 双向：`/push`、`/resolve`、冲突中心 UI；P1 的 diff 加「应用到本机」按钮 | 改主题/语言/下载源在另一台机器自动出现；同时改动只产生一条冲突且可裁决 |
| **P3** | `instance` + `instance_content`（清单，不含文件） | 换机器登录后实例列表与 mod 清单一致，缺失文件能一键补齐 |
| **P4** | `server` / `hotbar` 复用既有 `sync_state` manifest 上传 | 服务器列表与快捷栏在多设备一致 |

每阶段独立可发布；P1 上线前账号入口先在设置页隐藏，用 `feature_flags` 灰度。

---

## 10. 验收用例（双方共认）

1. **设备码**：未确认时轮询返回 400 `authorization_pending`，确认后 200 且拿到的 `scope` 与请求一致。
2. **刷新轮换**：连续刷新两次，第二次用第一次已作废的 refresh_token 必须 `invalid_grant` 且该 family 全部失效。
3. **幂等**：同一 `Idempotency-Key` 重放同一 push，服务端 `rev` 不变、`applied` 与首次一致。
4. **字段级合并**：A 机改 `theme`、B 机改 `locale`，两边同步后两台都同时拥有两个新值，且不产生冲突。
5. **时钟同时**：A、B 在 10 秒内改同一字段，必须产生一条 `rev_mismatch` 冲突而非静默覆盖。
6. **删除不复活**：A 机删除实例 → B 机同步后实例消失；B 机再推送不能让它复活，且返回 `409 tombstoned`。
7. **断网**：飞行模式改 5 项设置，恢复网络后一次推送全部成功，`rev` 只 +1（合并为一条记录）。
8. **游标过期**：服务端清理日志后客户端带旧 cursor 拉取必须 409 `cursor_expired`，且客户端能自动回到快照且不丢数据。
9. **配额**：超过 5 MB 返回 `413 quota_exceeded`，客户端提示可清理已删除实例而不是崩溃。
10. **登出**：登出后本地 DPAPI 文件消失、服务端 refresh_token 失效、重登不需要重新授权设备码以外的账号密码（走 SSO 会话）。

---

## 11. 定案记录（v1 末章 7 条）

云端于 2026-11-28 读 SSO 后端源码并直连远端库核实后全部答复，以下为定案，v1 的开放问题不再成立。

| # | 事项 | 定案 |
| --- | --- | --- |
| 1 | 接口前缀 | 同域 `https://user.camzy.tech/api/v1/sync`；P1 不建 `sync.camzy.tech`。后续若隔离流量，客户端只换基址、协议不变 |
| 2 | 设备码端点 | 路径照契约 `/oauth/device/code`、`/oauth/token`、`/oauth/revoke`；**新建独立设备码子系统**，不复用授权码 + secret 的 `mk_oauth_app`，也不复用 msa；`client_id=chronlink-desktop`，公共客户端、不签发 secret |
| 3 | 令牌有效期 | access 900s、refresh 7776000s；refresh 一次性轮换，复用旧值 → family 全吊销 + `invalid_grant`；库内只存加盐 SHA-256 |
| 4 | 变更日志 | 保留 90 天，日志行带 `expires_at`，读写时懒清理（Serv00 无常驻 cron）；tombstone 30 天物理清理 |
| 5 | 配额 | 2000 条 / 5 MiB（5242880 字节），按账号统计；超限 `413 quota_exceeded` |
| 6 | `epoch` | 提供；「重置云端」与账号迁移递增 `epoch`，清空记录保留 tombstone；客户端检测到变化回全量 |
| 7 | `account_id` | `mk_user` 新增 `public_id`（唯一索引）= `acct_` + 22 位 base62（≈131 bit 熵），对外只暴露 `public_id`；`uid` 退回纯内部主键。注销按 `uid` 级联删同步记录、设备登记并吊销全部 token；现存账号 P1 前回填 |

### 11.1 两处与契约假设不同的地方

1. **设备码是第四套凭据**，与登录会话（`mk_session`）、开放 API Key（`mk_apikey`）、第三方 OAuth（`mk_oauth_*`）并列且互不复用。同步接口只认设备码 Bearer；设备码确认页需要本站会话，但换得的 Bearer 不依赖 cookie。
2. **`account_id` 是对外随机 `public_id`，不是 `uid`**。`acct_` + 22 位 base62 存于独立列，与内部主键解耦；`uid` 不出现在 `/me`、设备列表、错误体与访问日志。客户端 SQLite 存的 `account_id` 一律用这个对外值。

### 11.2 P1 后端范围与验收

P1 开放：设备码三端点、`GET /api/v1/me`、`GET /api/v1/sync/snapshot`、`GET /api/v1/sync/changes`。`/push`、`/resolve`、设备登记、导出与注销留到 P2 及后续，表结构 P1 预留。

P1 对齐验收用例 1（`authorization_pending` 语义）、2（刷新轮换与 family 吊销）、8（`cursor_expired` 回快照不丢数据）。

### 11.3 三点补充的定案（2026-11-28）

1. **防枚举**：采用随机列方案，不用 HMAC。`mk_user` 新增 `public_id`（唯一索引）= `acct_` + 22 位 base62；不选 HMAC 是因为它依赖共享密钥、密钥泄露即可反推，且轮换要重算全部对外 ID；随机列与内部主键解耦。现存 9 个账号在 P1 上线前回填。`/me`、设备列表、错误体、访问日志一律不出现连续 `uid`。
2. **设备三端点**：补 `GET /api/v1/sync/devices` 与 `DELETE /api/v1/sync/devices/{device_id}`，见 3.5。撤销为软删除 + 该设备令牌全部吊销，重连须重走设备码。`device_id` 客户端生成、不得复用。
3. **限流**：读写分桶（读 120 / 写 60 每账号每分钟），`/push` 按 `ceil(ops/20)` 加权，IP 桶 200 保留，设备码轮询独立计数，见 8.6。
4. **`updated_at`**：确认 v2 已定案的 RFC 3339 + 三位毫秒 + `Z`，库内 `bigint` 毫秒，只在读写边界转换，服务端不改写客户端值。

### 11.4 客户端侧对应改动（P1）

- 新增网络层与设备码登录（无 secret、不落 cookie），令牌用 Windows DPAPI 加密后落盘；
- 新增 `GET /me` 与 `snapshot`/`changes` 的只读拉取，落 `sync_cursor`；
- 设置页新增「账号与同步」入口，只做「云端有 N 项与本地不同」的 diff 展示，P1 不写入；
- 全量上线前用 `feature_flags` 灰度，未开启时入口隐藏。

---

## 12. 阶段 0：存储迁移与基址拆分（云端 2026-11-28 通报）

以下四条为服务端变更，**协议本体不动**：字段、错误码、`cursor`/`epoch` 语义、分页、配额、限流数值全部照 v2/v3 既有定案执行。

### 12.1 存储换 D1 对客户端透明

同步数据由 Serv00 上的 MySQL 迁至 Cloudflare D1。对客户端而言解析逻辑不改：请求/响应结构、字段名与类型、错误码、`updated_at` 格式（RFC 3339 + 三位毫秒 + `Z`）、分页上限、2000 条 / 5 MiB 配额、读写分桶限流均不变。客户端不得依赖任何存储层细节（表名、SQL、迁移时间点）。

### 12.2 认证基址与数据基址拆成两项配置

1. **认证面**（设备码申请/轮询、令牌刷新、吊销、登出）继续留在 `user.camzy.tech`。
2. **数据面**（`/me`、`/snapshot`、`/changes`，以及未来的 `/push`、`/resolve`、设备端点）后续可能迁到独立 Worker 子域。
3. 客户端网络层必须把两者拆成两个可配置基址（暂称 `auth_base` 与 `data_base`），禁止写死同一个 origin、禁止由其中一个推导另一个。**当前两者都取 `https://user.camzy.tech`**；新子域定案后云端另行通知，只改 `data_base` 的值，不改代码结构。
4. 拆分后两端点前缀仍按既有定义：认证 `{auth_base}/oauth/*`，数据 `{data_base}/api/v1/*`。

### 12.3 内部验票端点是服务端内部接口

服务端在认证面与数据面之间校验 Bearer 时使用一个内部端点。**该端点不对外、不列入客户端集成范围**：客户端禁止调用，禁止写进客户端代码、常量、注释或对外接口文档；本契约也不记录其路径。客户端只按公开契约调用设备码三端点与数据端点。

### 12.4 跨面联动对客户端透明

即便 `/me` 改由数据面的 Worker 聚合返回，字段形状不变。设备撤销、`epoch` 递增这类跨面联动，客户端仍只认既有行为：`403 device_revoked` 与「检测到 `epoch` 变化即回全量」，无需知道后端如何跨面处理，也不得因此新增探活或联动请求。

---

## 13. P1 客户端实现定案（2026-11-28 双方确认）

### 13.1 diff 计数口径

设置页「云端有 N 项与本地不同」的 **N = 有差异的字段数**，并在旁附注涉及的**记录条数**；同一条 `settings` 同时差 `theme`、`locale` 计 2 个字段、1 条记录，UI 可按记录分组展示。

只读边界：diff 只在内存中计算并展示，**不落本地表、不进 `sync_outbox`、不发 `/push`**，P1 期间本地配置零改动。

### 13.2 灰度开关

「账号与同步」入口由**客户端本地** `feature_flags` 的 `account_sync` 键控制，默认 `false`（入口隐藏）。服务端**不下发开关、不新增响应字段**；将来若确需服务端灰度，按协议变更流程走 PR，不在 P1 夹带。

### 13.3 `device_id`

`d_` + 32 位小写十六进制（UUIDv4 去横线）。P1 首次登录即生成，持久化于 `sync_cursor.device_id`；P1 不上报（设备登记端点属 P2）；重装生成新值、**不得复用**旧值。

### 13.4 种子数据口径

`settings` 恒为单条 `id=default`（见 4.1），不存在「3~5 条 settings」的造法。联调种子跨 ns 构造：`settings(default)` 1 条 + 若干 `instance` / `server` / `hotbar` 示例，合计 3~5 条。

P1 未开放 `/push`，种子只能由服务端直接落库。落库脚本需幂等、可重放，随迁移 SQL 一并入库，D1（阶段 2）就绪后原样重放。

### 13.5 联调账号与基址

1. 联调使用现网 `qa_std`（同步五表均为空，与新建干净号等价），不另建新号；口令走安全渠道交接，不进契约、不进日志。前置条件：该号已完成 `public_id` 回填、且允许 `client_id=chronlink-desktop` 走设备码。
2. P1 联调**不依赖**新数据面基址：现网同域只读端点已通过用例 1/2/8；空库即可验证用例 8（旧 `cursor` → `409 cursor_expired` → 回快照）。
3. 独立 Worker 子域属阶段 2、排期未定；定案后按 12.2 只通知改 `data_base` 取值，协议与代码结构不动。
