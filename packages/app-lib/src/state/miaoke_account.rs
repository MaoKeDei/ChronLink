//! 竹络国内账号（`user.camzy.tech` SSO）：OAuth 2.0 授权码 + PKCE(S256) + 回环回调。
//!
//! 与 Mojang / 第三方 Yggdrasil 账号完全无关：这里拿到的只是启动器自身的
//! 「我是谁」身份（`uat_` 用户令牌），用于 `/api/v1/account/*` 只读接口。
//! 令牌落操作系统凭据库，access token 常驻内存以外的唯一副本也是它。
//!
//! 契约见 `docs/launcher-miaoke-account.md`。

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

const DEFAULT_BASE: &str = "https://user.camzy.tech";
/// 启动器应用在用户中心的固定 client_id（公共客户端，无 client_secret）。
const CLIENT_ID: &str = "mk_b66ac1e5e88223c8";
const KEYRING_SERVICE: &str = "ChronLink.miaoke-account";
const KEYRING_USER: &str = "oauth";
/// 回环回调端口，与用户中心登记的 `127.0.0.1:8254` 对应。
pub const DEFAULT_REDIRECT_PORT: u16 = 8254;
const CALLBACK_PATH: &str = "/callback";
/// access token 到期前这么多毫秒就主动刷新。
const ACCESS_MARGIN_MS: i64 = 5 * 60 * 1000;

/// 启动器账号层错误。前端按 `code` 分支，不按文案匹配。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MiaokeError {
    pub code: String,
    pub message: String,
}

impl MiaokeError {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
        }
    }

    fn storage(error: impl std::fmt::Display) -> Self {
        Self::new("storage_error", error.to_string())
    }

    fn network(error: impl std::fmt::Display) -> Self {
        Self::new("network_error", error.to_string())
    }
}

impl std::fmt::Display for MiaokeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({})", self.message, self.code)
    }
}

impl std::error::Error for MiaokeError {}

type MiaokeResult<T> = Result<T, MiaokeError>;

fn base() -> String {
    std::env::var("CHRONLINK_MIAOKE_BASE")
        .ok()
        .map(|value| value.trim().trim_end_matches('/').to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| DEFAULT_BASE.to_string())
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or_default()
}

fn code_challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn random_token(bytes: usize) -> String {
    let mut buffer = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut buffer);
    URL_SAFE_NO_PAD.encode(buffer)
}

/// 一次授权登录的发起凭据。`verifier` 只在换令牌时用，不落盘、不外传。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingLogin {
    pub authorize_url: String,
    pub redirect_uri: String,
    pub state: String,
    pub code_verifier: String,
}

/// 生成 PKCE 参数与授权页地址。`port` 是实际监听到的回环端口。
pub fn begin_login(port: u16) -> PendingLogin {
    let verifier = random_token(32);
    let state = random_token(16);
    let redirect_uri = format!("http://127.0.0.1:{port}{CALLBACK_PATH}");

    let mut url = url::Url::parse(&format!("{}/oauth/authorize", base()))
        .expect("authorize url");
    url.query_pairs_mut()
        .append_pair("client_id", CLIENT_ID)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("state", &state)
        .append_pair("code_challenge", &code_challenge(&verifier))
        .append_pair("code_challenge_method", "S256");

    PendingLogin {
        authorize_url: url.into(),
        redirect_uri,
        state,
        code_verifier: verifier,
    }
}

/// 已登录账号的本地记录。`access_token` 只是短期缓存，到期靠 refresh 换。
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredSession {
    access_token: String,
    refresh_token: String,
    expires_at_ms: i64,
    uid: i64,
    username: String,
}

/// 暴露给前端的账号视图。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountProfile {
    pub signed_in: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uid: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub score: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scopes: Option<Vec<String>>,
    /// 头像等相对路径需要拼上的站点基址。
    pub base_url: String,
}

impl AccountProfile {
    fn signed_out() -> Self {
        Self {
            signed_in: false,
            uid: None,
            username: None,
            email: None,
            avatar: None,
            score: None,
            scopes: None,
            base_url: base(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountKey {
    pub id: i64,
    pub name: String,
    pub scopes: Vec<String>,
    pub status: i64,
    pub created_at: Option<i64>,
    pub last_used_at: Option<i64>,
    pub revoked_at: Option<i64>,
}

fn entry() -> MiaokeResult<keyring::Entry> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(MiaokeError::storage)
}

pub fn load_session() -> Option<StoredSession> {
    let entry = entry().ok()?;
    entry
        .get_password()
        .ok()
        .and_then(|secret| serde_json::from_str(&secret).ok())
}

fn save_session(session: &StoredSession) -> MiaokeResult<()> {
    let entry = entry()?;
    let secret =
        serde_json::to_string(session).map_err(MiaokeError::storage)?;
    entry.set_password(&secret).map_err(MiaokeError::storage)
}

fn clear_session() {
    if let Ok(entry) = entry() {
        let _ = entry.delete_credential();
    }
}

/// 只有一条通道：refresh 是**一次性**的，服务端每次刷新都换新值，
/// 所以刷新成功后必须立刻覆盖本地记录，否则下一次就是 401。
fn apply_token_payload(
    session: Option<&StoredSession>,
    payload: &Value,
) -> MiaokeResult<StoredSession> {
    let access = payload
        .get("access_token")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            MiaokeError::new("invalid_response", "缺少 access_token")
        })?
        .to_string();
    let refresh = payload
        .get("refresh_token")
        .and_then(Value::as_str)
        .map(ToString::to_string)
        .or_else(|| session.map(|value| value.refresh_token.clone()))
        .ok_or_else(|| {
            MiaokeError::new("invalid_response", "缺少 refresh_token")
        })?;
    let expires_in = payload
        .get("expires_in")
        .and_then(Value::as_i64)
        .unwrap_or(3600);

    Ok(StoredSession {
        access_token: access,
        refresh_token: refresh,
        expires_at_ms: now_ms() + expires_in * 1000,
        uid: session.map(|value| value.uid).unwrap_or_default(),
        username: session
            .map(|value| value.username.clone())
            .unwrap_or_default(),
    })
}

async fn client() -> MiaokeResult<reqwest::Client> {
    crate::util::fetch::configured_client()
        .await
        .map_err(MiaokeError::network)
}

/// 服务端错误统一 `{"code":401,"msg":"..."}`，也兼容 `{"error":...}`。
async fn failure(response: reqwest::Response) -> MiaokeError {
    let status = response.status();
    let body: Value = response.json().await.unwrap_or(Value::Null);
    let message = body
        .get("msg")
        .and_then(Value::as_str)
        .or_else(|| body.get("message").and_then(Value::as_str))
        .or_else(|| body.get("error").and_then(Value::as_str))
        .unwrap_or("请求失败")
        .to_string();
    let code = match status.as_u16() {
        401 => "unauthorized",
        403 => "forbidden",
        429 => "rate_limited",
        503 => "unavailable",
        _ => "http_error",
    };
    MiaokeError::new(code, format!("{message} (HTTP {})", status.as_u16()))
}

/// 用授权码换令牌（服务端代理完成，客户端不接触 client_secret）。
pub async fn exchange_code(
    code: &str,
    code_verifier: &str,
    redirect_uri: &str,
) -> MiaokeResult<AccountProfile> {
    let response = client()
        .await?
        .post(format!("{}/api/oauth/exchangeLauncher", base()))
        .json(&serde_json::json!({
            "code": code,
            "redirect_uri": redirect_uri,
            "code_verifier": code_verifier,
        }))
        .send()
        .await
        .map_err(MiaokeError::network)?;

    if !response.status().is_success() {
        return Err(failure(response).await);
    }

    let payload: Value = response.json().await.map_err(MiaokeError::network)?;
    if let Some(code) = payload.get("code").and_then(Value::as_i64) {
        if code != 200 {
            return Err(MiaokeError::new(
                "authorize_failed",
                payload
                    .get("msg")
                    .and_then(Value::as_str)
                    .unwrap_or("授权失败")
                    .to_string(),
            ));
        }
    }

    let session = apply_token_payload(None, &payload)?;
    save_session(&session)?;
    profile_from_session(&session).await
}

/// 刷新令牌，成功后原子覆盖本地记录。
async fn refresh(session: &StoredSession) -> MiaokeResult<StoredSession> {
    let response = client()
        .await?
        .post(format!("{}/api/oauth/refreshLauncher", base()))
        .json(&serde_json::json!({ "refresh_token": session.refresh_token }))
        .send()
        .await
        .map_err(MiaokeError::network)?;

    if !response.status().is_success() {
        // refresh 已失效：清掉本地，回到未登录态，而不是让用户一直看到 401。
        if response.status().as_u16() == 401 {
            clear_session();
        }
        return Err(failure(response).await);
    }

    let payload: Value = response.json().await.map_err(MiaokeError::network)?;
    let refreshed = apply_token_payload(Some(session), &payload)?;
    save_session(&refreshed)?;
    Ok(refreshed)
}

/// 拿一个可用的 access token：剩余不足 5 分钟就先刷新。
pub async fn access_token() -> MiaokeResult<String> {
    let session = load_session()
        .ok_or_else(|| MiaokeError::new("signed_out", "尚未登录竹络账号"))?;
    if session.expires_at_ms - ACCESS_MARGIN_MS <= now_ms() {
        let refreshed = refresh(&session).await?;
        return Ok(refreshed.access_token);
    }
    Ok(session.access_token)
}

/// 带用户令牌 GET `/api/v1/account/*`；401 时刷新一次并重试一次。
async fn account_get(path: &str) -> MiaokeResult<Value> {
    let token = access_token().await?;
    let request = |token: String| {
        let path = path.to_string();
        async move {
            client()
                .await?
                .get(format!("{}{path}", base()))
                .header(
                    reqwest::header::AUTHORIZATION,
                    format!("Bearer {token}"),
                )
                .header(reqwest::header::ACCEPT, "application/json")
                .send()
                .await
                .map_err(MiaokeError::network)
        }
    };

    let response = request(token).await?;
    if response.status().as_u16() == 401 {
        if let Some(session) = load_session() {
            if let Ok(refreshed) = refresh(&session).await {
                let retry = request(refreshed.access_token).await?;
                if !retry.status().is_success() {
                    return Err(failure(retry).await);
                }
                return retry.json().await.map_err(MiaokeError::network);
            }
        }
        return Err(MiaokeError::new("unauthorized", "登录已失效，请重新登录"));
    }
    if !response.status().is_success() {
        return Err(failure(response).await);
    }
    response.json().await.map_err(MiaokeError::network)
}

fn profile_from_value(value: &Value, scopes: Vec<String>) -> AccountProfile {
    let account = value.get("account").cloned().unwrap_or(Value::Null);
    AccountProfile {
        signed_in: true,
        uid: account.get("uid").and_then(Value::as_i64),
        username: account
            .get("username")
            .and_then(Value::as_str)
            .map(ToString::to_string),
        email: account
            .get("email")
            .and_then(Value::as_str)
            .map(ToString::to_string),
        avatar: account
            .get("avatar")
            .and_then(Value::as_str)
            .map(ToString::to_string),
        score: account.get("score").and_then(Value::as_i64),
        scopes: Some(scopes),
        base_url: base(),
    }
}

async fn profile_from_session(
    session: &StoredSession,
) -> MiaokeResult<AccountProfile> {
    let value = account_get("/api/v1/account/me").await?;
    let data = value.get("data").cloned().unwrap_or(value);
    let scopes = data
        .pointer("/token/scopes")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(ToString::to_string)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    // 用户中心偶尔会改昵称；本地记录跟着更新，下次启动不必再查。
    let mut updated = session.clone();
    if let Some(uid) = data.pointer("/account/uid").and_then(Value::as_i64) {
        updated.uid = uid;
    }
    if let Some(username) =
        data.pointer("/account/username").and_then(Value::as_str)
    {
        updated.username = username.to_string();
    }
    save_session(&updated)?;

    Ok(profile_from_value(&data, scopes))
}

/// 当前账号；未登录返回 `signedIn: false` 而不是错误。
pub async fn account() -> AccountProfile {
    if load_session().is_none() {
        return AccountProfile::signed_out();
    }
    match account_get("/api/v1/account/me").await {
        Ok(value) => {
            let data = value.get("data").cloned().unwrap_or(value);
            let scopes = data
                .pointer("/token/scopes")
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(ToString::to_string)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            profile_from_value(&data, scopes)
        }
        Err(error) => {
            tracing::warn!("读取竹络账号资料失败: {error}");
            AccountProfile::signed_out()
        }
    }
}

/// 本人名下的 API Key（只含元信息，永远没有明文）。
pub async fn keys() -> MiaokeResult<Vec<AccountKey>> {
    let value = account_get("/api/v1/account/keys").await?;
    let data = value.get("data").cloned().unwrap_or(value);
    let items = data
        .get("keys")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    Ok(items
        .iter()
        .filter_map(|item| {
            Some(AccountKey {
                id: item.get("id").and_then(Value::as_i64)?,
                name: item
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("未命名")
                    .to_string(),
                scopes: item
                    .get("scopes")
                    .and_then(Value::as_array)
                    .map(|scopes| {
                        scopes
                            .iter()
                            .filter_map(Value::as_str)
                            .map(ToString::to_string)
                            .collect()
                    })
                    .unwrap_or_default(),
                status: item.get("status").and_then(Value::as_i64).unwrap_or(0),
                created_at: item.get("created_at").and_then(Value::as_i64),
                last_used_at: item.get("last_used_at").and_then(Value::as_i64),
                revoked_at: item.get("revoked_at").and_then(Value::as_i64),
            })
        })
        .collect())
}

/// 退出登录只清本地：服务端令牌 1 小时自然过期，refresh 可在用户中心撤销。
pub fn logout() {
    clear_session();
}

/// 用户中心账号页地址，供「管理账号 / 管理密钥」跳转。
pub fn site_url() -> String {
    format!("{}/account", base())
}

/// 云端 AI 助手的一次回答。服务端返回的是 `{ ok, answer, think, model, usage }`，
/// 跟 `/api/v1/*` 的 `{ code, msg, data }` 不是一套结构，别混用。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiReply {
    pub answer: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub think: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
}

async fn post_with_token(
    path: &str,
    token: &str,
    body: Value,
) -> MiaokeResult<reqwest::Response> {
    client()
        .await?
        .post(format!("{}{path}", base()))
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .header(reqwest::header::ACCEPT, "application/json")
        .json(&body)
        .send()
        .await
        .map_err(MiaokeError::network)
}

/// 以用户身份调云端 AI。服务端限流 20 次/分钟，超了返回 429，
/// 前端要退避提示而不是无限重试。
pub async fn ai_chat(prompt: &str) -> MiaokeResult<AiReply> {
    let prompt = prompt.trim();
    if prompt.is_empty() {
        return Err(MiaokeError::new("empty_prompt", "没有可发送的内容"));
    }

    let mut token = access_token().await?;
    let mut response = post_with_token(
        "/api/user/ai/chat",
        &token,
        serde_json::json!({ "prompt": prompt }),
    )
    .await?;

    if response.status().as_u16() == 401 {
        let session = load_session().ok_or_else(|| {
            MiaokeError::new("signed_out", "尚未登录竹络账号")
        })?;
        let refreshed = refresh(&session).await?;
        token = refreshed.access_token;
        response = post_with_token(
            "/api/user/ai/chat",
            &token,
            serde_json::json!({ "prompt": prompt }),
        )
        .await?;
    }

    if response.status().as_u16() == 403 {
        // 典型情况：登录时应用还没有 ai.invoke 权限，旧令牌不会自动获得。
        return Err(MiaokeError::new(
            "scope_missing",
            "当前授权不含 AI 权限，请在启动器里重新登录授权",
        ));
    }
    if !response.status().is_success() {
        return Err(failure(response).await);
    }

    let payload: Value = response.json().await.map_err(MiaokeError::network)?;
    let ok = payload.get("ok").and_then(Value::as_bool).unwrap_or(false);
    let answer = payload
        .get("answer")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    if !ok || answer.trim().is_empty() {
        let message = payload
            .get("msg")
            .or_else(|| payload.get("error"))
            .and_then(Value::as_str)
            .unwrap_or("云端没有返回内容");
        return Err(MiaokeError::new("empty_reply", message.to_string()));
    }

    Ok(AiReply {
        answer,
        think: payload
            .get("think")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .filter(|value| !value.trim().is_empty()),
        model: payload
            .get("model")
            .and_then(Value::as_str)
            .map(ToString::to_string),
    })
}
