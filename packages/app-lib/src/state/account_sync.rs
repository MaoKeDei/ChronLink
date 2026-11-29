//! 竹络账号与配置同步（P1：设备码登录 + 只读拉取）。
//!
//! 认证面与数据面是两个独立基址，见 `docs/account-sync-contract.md` 第 12.2 节。
//! 令牌落操作系统凭据库（Windows Credential Manager，底层即 DPAPI 保护），
//! 同步游标与 `device_id` 落本地 SQLite，见第 13.3 节。

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::SqlitePool;

use crate::State;

const DEFAULT_BASE: &str = "https://user.camzy.tech";
const CLIENT_ID: &str = "chronlink-desktop";
const KEYRING_SERVICE: &str = "ChronLink.account-sync";
const KEYRING_USER: &str = "tokens";
/// 访问令牌在到期前这么多秒就主动刷新，避免临界失败。
const ACCESS_MARGIN_SECONDS: i64 = 60;
const SCOPE: [&str; 3] = ["account.read", "sync.read", "sync.write"];

/// 认证基址与数据基址，两者互相独立、不得由其中一个推导另一个。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Endpoints {
    pub auth_base: String,
    pub data_base: String,
}

fn pick_base(variable: &str) -> String {
    std::env::var(variable)
        .ok()
        .map(|value| value.trim().trim_end_matches('/').to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| DEFAULT_BASE.to_string())
}

pub fn endpoints() -> Endpoints {
    Endpoints {
        auth_base: pick_base("CHRONLINK_SYNC_AUTH_BASE"),
        data_base: pick_base("CHRONLINK_SYNC_DATA_BASE"),
    }
}

/// 同步层错误，带契约第 7 节的错误码，前端按码分支而不是按文案。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncError {
    pub code: String,
    pub message: String,
    /// `cursor_expired` 时带上服务端的新代次。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub epoch: Option<String>,
}

impl SyncError {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
            epoch: None,
        }
    }

    fn network(error: impl std::fmt::Display) -> Self {
        Self::new("network_error", error.to_string())
    }
}

type SyncResult<T> = Result<T, SyncError>;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    #[serde(default)]
    pub verification_uri_complete: Option<String>,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tokens {
    pub access_token: String,
    pub refresh_token: String,
    /// 访问令牌到期的 Unix 秒。
    pub expires_at: i64,
    pub account_id: String,
    pub display_name: Option<String>,
}

impl Tokens {
    fn expired(&self) -> bool {
        let now = unix_now();
        self.expires_at - ACCESS_MARGIN_SECONDS <= now
    }
}

#[derive(Deserialize)]
struct TokenPayload {
    access_token: String,
    refresh_token: String,
    #[serde(default)]
    expires_in: i64,
    #[serde(default)]
    account: Option<TokenAccount>,
}

#[derive(Deserialize)]
struct TokenAccount {
    id: String,
    #[serde(default)]
    display_name: Option<String>,
}

fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs() as i64)
        .unwrap_or_default()
}

fn tokens_entry() -> Result<keyring::Entry, SyncError> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|error| SyncError::new("storage_error", error.to_string()))
}

pub fn load_tokens() -> Option<Tokens> {
    let entry = tokens_entry().ok()?;
    match entry.get_password() {
        Ok(secret) => serde_json::from_str(&secret).ok(),
        Err(_) => None,
    }
}

fn save_tokens(tokens: &Tokens) -> SyncResult<()> {
    let entry = tokens_entry()?;
    let secret = serde_json::to_string(tokens)
        .map_err(|error| SyncError::new("storage_error", error.to_string()))?;
    entry
        .set_password(&secret)
        .map_err(|error| SyncError::new("storage_error", error.to_string()))
}

fn clear_tokens() {
    if let Ok(entry) = tokens_entry() {
        let _ = entry.delete_credential();
    }
}

async fn client() -> SyncResult<reqwest::Client> {
    crate::util::fetch::configured_client()
        .await
        .map_err(SyncError::network)
}

/// 契约 7 节的错误码：响应体 `{"error": "..."}`，缺省按 HTTP 状态归类。
async fn failure(response: reqwest::Response, fallback: &str) -> SyncError {
    let status = response.status();
    let body: Value = response.json().await.unwrap_or(Value::Null);
    let code = body
        .get("error")
        .and_then(Value::as_str)
        .unwrap_or(fallback)
        .to_string();
    let mut error = SyncError::new(&code, format!("HTTP {status}"));
    if let Some(epoch) = body.get("epoch").and_then(Value::as_str) {
        error.epoch = Some(epoch.to_string());
    }
    error
}

async fn ensure_table(pool: &SqlitePool) -> SyncResult<()> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS sync_cursor (
            account_id TEXT PRIMARY KEY,
            epoch TEXT,
            cursor TEXT,
            device_id TEXT NOT NULL,
            updated_at INTEGER NOT NULL DEFAULT 0
        )",
    )
    .execute(pool)
    .await
    .map_err(|error| SyncError::new("storage_error", error.to_string()))?;
    Ok(())
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub signed_in: bool,
    pub account_id: Option<String>,
    pub display_name: Option<String>,
    /// `d_` + 32 位小写 hex，首次登录生成后不再变。
    pub device_id: Option<String>,
    pub epoch: Option<String>,
    pub cursor: Option<String>,
}

pub async fn status(state: &State) -> SyncResult<SyncStatus> {
    let tokens = load_tokens();
    let Some(tokens) = tokens else {
        return Ok(SyncStatus {
            signed_in: false,
            account_id: None,
            display_name: None,
            device_id: None,
            epoch: None,
            cursor: None,
        });
    };
    ensure_table(state.db_pool()).await?;
    let row: Option<(String, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT account_id, epoch, cursor, device_id FROM sync_cursor WHERE account_id = ?1",
    )
    .bind(&tokens.account_id)
    .fetch_optional(state.db_pool())
    .await
    .map_err(|error| SyncError::new("storage_error", error.to_string()))?;
    let (_, epoch, cursor, device_id) = match row {
        Some(row) => (Some(row.0), row.1, row.2, Some(row.3)),
        None => (None, None, None, None),
    };
    Ok(SyncStatus {
        signed_in: true,
        account_id: Some(tokens.account_id),
        display_name: tokens.display_name,
        device_id,
        epoch,
        cursor,
    })
}

async fn remember_cursor(
    state: &State,
    account_id: &str,
    epoch: Option<&str>,
    cursor: Option<&str>,
) -> SyncResult<()> {
    ensure_table(state.db_pool()).await?;
    let device_id = format!("d_{}", uuid::Uuid::new_v4().simple());
    sqlx::query(
        "INSERT INTO sync_cursor (account_id, epoch, cursor, device_id, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(account_id) DO UPDATE SET
            epoch = COALESCE(excluded.epoch, sync_cursor.epoch),
            cursor = COALESCE(excluded.cursor, sync_cursor.cursor),
            updated_at = excluded.updated_at",
    )
    .bind(account_id)
    .bind(epoch)
    .bind(cursor)
    .bind(&device_id)
    .bind(unix_now())
    .execute(state.db_pool())
    .await
    .map_err(|error| SyncError::new("storage_error", error.to_string()))?;
    Ok(())
}

pub async fn device_code_start() -> SyncResult<DeviceCode> {
    let response = client()
        .await?
        .post(format!("{}/oauth/device/code", endpoints().auth_base))
        .json(&serde_json::json!({ "client_id": CLIENT_ID, "scope": SCOPE }))
        .send()
        .await
        .map_err(SyncError::network)?;
    if !response.status().is_success() {
        return Err(failure(response, "device_code_failed").await);
    }
    response
        .json()
        .await
        .map_err(|error| SyncError::new("invalid_response", error.to_string()))
}

/// 轮询结果：等待、放慢、授权成功、被拒、超时。
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum PollOutcome {
    Pending,
    SlowDown {
        interval: u64,
    },
    Authorized {
        account_id: String,
        display_name: Option<String>,
    },
    Denied,
    Expired,
}

pub async fn device_code_poll(
    state: &State,
    device_code: &str,
) -> SyncResult<PollOutcome> {
    let response = client()
        .await?
        .post(format!("{}/oauth/token", endpoints().auth_base))
        .json(&serde_json::json!({
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
            "device_code": device_code,
            "client_id": CLIENT_ID,
        }))
        .send()
        .await
        .map_err(SyncError::network)?;

    if !response.status().is_success() {
        let error = failure(response, "token_request_failed").await;
        return Ok(match error.code.as_str() {
            "authorization_pending" => PollOutcome::Pending,
            "slow_down" => PollOutcome::SlowDown { interval: 10 },
            "access_denied" => PollOutcome::Denied,
            "expired_token" => PollOutcome::Expired,
            _ => return Err(error),
        });
    }

    let payload: TokenPayload = response.json().await.map_err(|error| {
        SyncError::new("invalid_response", error.to_string())
    })?;
    let tokens = Tokens {
        access_token: payload.access_token,
        refresh_token: payload.refresh_token,
        expires_at: unix_now() + payload.expires_in.max(0),
        account_id: payload
            .account
            .as_ref()
            .map(|account| account.id.clone())
            .unwrap_or_default(),
        display_name: payload.account.and_then(|account| account.display_name),
    };
    save_tokens(&tokens)?;
    if tokens.account_id.is_empty() {
        return Err(SyncError::new(
            "invalid_response",
            "token response缺少账号标识",
        ));
    }
    remember_cursor(state, &tokens.account_id, None, None).await?;
    Ok(PollOutcome::Authorized {
        account_id: tokens.account_id,
        display_name: tokens.display_name,
    })
}

async fn refresh(tokens: &Tokens) -> SyncResult<Tokens> {
    let response = client()
        .await?
        .post(format!("{}/oauth/token", endpoints().auth_base))
        .json(&serde_json::json!({
            "grant_type": "refresh_token",
            "refresh_token": tokens.refresh_token,
            "client_id": CLIENT_ID,
        }))
        .send()
        .await
        .map_err(SyncError::network)?;
    if !response.status().is_success() {
        let error = failure(response, "refresh_failed").await;
        if error.code == "invalid_grant" {
            clear_tokens();
        }
        return Err(error);
    }
    let payload: TokenPayload = response.json().await.map_err(|error| {
        SyncError::new("invalid_response", error.to_string())
    })?;
    let refreshed = Tokens {
        access_token: payload.access_token,
        refresh_token: payload.refresh_token,
        expires_at: unix_now() + payload.expires_in.max(0),
        account_id: tokens.account_id.clone(),
        display_name: tokens.display_name.clone().or_else(|| {
            payload.account.and_then(|account| account.display_name)
        }),
    };
    save_tokens(&refreshed)?;
    Ok(refreshed)
}

/// 拿到一个可用的 access token，必要时先刷新。
async fn access_token(tokens: &Tokens) -> SyncResult<Tokens> {
    if tokens.expired() {
        refresh(tokens).await
    } else {
        Ok(tokens.clone())
    }
}

async fn get_json(
    state: &State,
    path: &str,
    query: &[(&str, &str)],
) -> SyncResult<Value> {
    let Some(stored) = load_tokens() else {
        return Err(SyncError::new("unauthorized", "尚未登录竹络账号"));
    };
    let tokens = access_token(&stored).await?;
    let mut request = client()
        .await?
        .get(format!("{}{}", endpoints().data_base, path))
        .bearer_auth(&tokens.access_token);
    if !query.is_empty() {
        request = request.query(query);
    }
    let response = request.send().await.map_err(SyncError::network)?;
    if response.status().as_u16() == 401 {
        // 令牌被服务端提前吊销：刷新一次再试，失败就按未授权处理。
        let refreshed = refresh(&tokens).await?;
        let retry = client()
            .await?
            .get(format!("{}{}", endpoints().data_base, path))
            .bearer_auth(&refreshed.access_token)
            .query(query)
            .send()
            .await
            .map_err(SyncError::network)?;
        if retry.status().as_u16() == 401 {
            clear_tokens();
            return Err(SyncError::new(
                "unauthorized",
                "令牌已失效，请重新登录",
            ));
        }
        if !retry.status().is_success() {
            return Err(failure(retry, "request_failed").await);
        }
        return retry.json().await.map_err(|error| {
            SyncError::new("invalid_response", error.to_string())
        });
    }
    if !response.status().is_success() {
        return Err(failure(response, "request_failed").await);
    }
    response
        .json()
        .await
        .map_err(|error| SyncError::new("invalid_response", error.to_string()))
}

pub async fn me(state: &State) -> SyncResult<Value> {
    get_json(state, "/api/v1/me", &[]).await
}

pub async fn snapshot(
    state: &State,
    ns: &str,
    page_token: Option<&str>,
) -> SyncResult<Value> {
    let mut query = vec![("ns", ns), ("limit", "200")];
    if let Some(token) = page_token {
        query.push(("page_token", token));
    }
    let body = get_json(state, "/api/v1/sync/snapshot", &query).await?;
    record_page(state, &body).await?;
    Ok(body)
}

pub async fn changes(
    state: &State,
    since: &str,
    page_token: Option<&str>,
) -> SyncResult<Value> {
    let mut query = vec![("since", since), ("limit", "200")];
    if let Some(token) = page_token {
        query.push(("page_token", token));
    }
    let body = get_json(state, "/api/v1/sync/changes", &query).await?;
    record_page(state, &body).await?;
    Ok(body)
}

/// 每一页都记下 cursor/epoch；末页（`page_token` 为空）才算稳定落点。
async fn record_page(state: &State, body: &Value) -> SyncResult<()> {
    let Some(tokens) = load_tokens() else {
        return Ok(());
    };
    let epoch = body.get("epoch").and_then(Value::as_str);
    let cursor = body.get("cursor").and_then(Value::as_str);
    let last_page = body.get("page_token").map(Value::is_null).unwrap_or(true);
    if last_page {
        remember_cursor(state, &tokens.account_id, epoch, cursor).await?;
    }
    Ok(())
}

pub async fn logout(state: &State) -> SyncResult<()> {
    if let Some(tokens) = load_tokens() {
        let revoke = async {
            let response = client()
                .await?
                .post(format!("{}/oauth/revoke", endpoints().auth_base))
                .json(&serde_json::json!({ "token": tokens.refresh_token }))
                .send()
                .await
                .map_err(SyncError::network)?;
            if !response.status().is_success() {
                return Err(failure(response, "revoke_failed").await);
            }
            Ok(())
        }
        .await;
        if let Err(error) = revoke {
            // 服务端不可达也要让本地登出生效，避免卡在"半登录"。
            tracing::debug!(target: "theseus::account_sync", message = %error.message, "Revoke before logout failed");
        }
        if let Ok(pool) =
            ensure_table(state.db_pool()).await.map(|_| state.db_pool())
        {
            let _ =
                sqlx::query("DELETE FROM sync_cursor WHERE account_id = ?1")
                    .bind(&tokens.account_id)
                    .execute(pool)
                    .await;
        }
    }
    clear_tokens();
    Ok(())
}
