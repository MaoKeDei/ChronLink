//! 竹络账号（国内）授权登录与云端 AI 调用。
//!
//! 采用 OAuth 2.0 授权码 + PKCE + 127.0.0.1 回环回调（RFC 8252），
//! 启动器不持有 client_secret。access_token 只留内存，refresh_token 进
//! 系统凭据库；模型凭证与额度都由云端掌管，客户端拿不到上游 Key。
//!
//! 契约见 `docs/launcher-ai-key-contract.md` 与用户中心《启动器-国内授权
//! 登录与 API 调用说明》。

use std::{
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Runtime, State};
use tauri_plugin_opener::OpenerExt;

const CLIENT_ID: &str = "mk_b66ac1e5e88223c8";
const AUTHORIZE: &str = "https://user.camzy.tech/oauth/authorize";
const EXCHANGE: &str = "https://user.camzy.tech/api/oauth/exchangeLauncher";
const REFRESH: &str = "https://user.camzy.tech/api/oauth/refreshLauncher";
const ME: &str = "https://user.camzy.tech/api/v1/account/me";
const AI_CHAT: &str = "https://user.camzy.tech/api/user/ai/chat";
const AI_VISION: &str = "https://user.camzy.tech/api/user/ai/vision";

const KEYRING_SERVICE: &str = "ChronLink.miaoke";
const KEYRING_USER: &str = "tokens";
/// 到期前这么多毫秒就主动刷新，避免临界失败。
const ACCESS_MARGIN_MS: i64 = 5 * 60 * 1000;
const CALLBACK_PORTS: std::ops::RangeInclusive<u16> = 8254..=8262;
const CALLBACK_PATH: &str = "/callback";

const CALLBACK_HTML: &str = "<!doctype html><html lang=\"zh-CN\"><meta charset=\"utf-8\">\
<title>授权完成</title><body style=\"font-family:system-ui;text-align:center;padding:64px;\">\
<h2>授权完成</h2><p>可以关闭本页面，回到启动器继续。</p></body></html>";

#[derive(Default)]
pub struct MiaokeState(Mutex<Option<Session>>);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MiaokeStatus {
    pub logged_in: bool,
    pub username: Option<String>,
    pub uid: Option<i64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatReply {
    pub answer: String,
    pub think: String,
    pub model: String,
}

#[derive(Clone, Debug)]
struct Session {
    access_token: String,
    expires_at: i64,
    refresh_token: String,
    uid: i64,
    username: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Persisted {
    refresh_token: String,
    expires_at: i64,
    uid: i64,
    username: String,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| e.to_string())
}

fn load_persisted() -> Option<Persisted> {
    let raw = entry().ok()?.get_password().ok()?;
    serde_json::from_str(&raw).ok()
}

fn save_persisted(persisted: &Persisted) -> Result<(), String> {
    let raw = serde_json::to_string(persisted).map_err(|e| e.to_string())?;
    entry()?.set_password(&raw).map_err(|e| e.to_string())
}

fn clear_persisted() {
    if let Ok(entry) = entry() {
        let _ = entry.delete_credential();
    }
}

fn client() -> Result<tauri_plugin_http::reqwest::Client, String> {
    tauri_plugin_http::reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .user_agent(format!(
            "ChronLink/{} miaoke-auth",
            env!("CARGO_PKG_VERSION")
        ))
        .build()
        .map_err(|e| e.to_string())
}

#[derive(Deserialize)]
struct TokenPayload {
    #[serde(default)]
    code: i64,
    #[serde(default)]
    msg: String,
    #[serde(default)]
    access_token: String,
    #[serde(default)]
    expires_in: i64,
    #[serde(default)]
    refresh_token: String,
}

async fn exchange_code(
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> Result<TokenPayload, String> {
    let response = client()?
        .post(EXCHANGE)
        .json(&serde_json::json!({
            "code": code,
            "redirect_uri": redirect_uri,
            "code_verifier": verifier,
        }))
        .send()
        .await
        .map_err(|e| format!("换取令牌失败：{e}"))?;
    let payload: TokenPayload = response
        .json()
        .await
        .map_err(|e| format!("解析令牌响应失败：{e}"))?;
    if payload.access_token.is_empty() {
        return Err(if payload.msg.is_empty() {
            "授权失败，服务端没有返回令牌".to_string()
        } else {
            payload.msg
        });
    }
    Ok(payload)
}

async fn fetch_me(access_token: &str) -> Result<(i64, String), String> {
    let response = client()?
        .get(ME)
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| format!("读取账号资料失败：{e}"))?;
    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("解析账号资料失败：{e}"))?;
    let account = &value["data"]["account"];
    let uid = account["uid"].as_i64().unwrap_or(0);
    let username = account["username"].as_str().unwrap_or("").to_string();
    if uid == 0 {
        return Err("账号资料不完整，请重新授权".to_string());
    }
    Ok((uid, username))
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_status(
    state: State<'_, MiaokeState>,
) -> Result<MiaokeStatus, String> {
    if let Some(session) = state.0.lock().map_err(|e| e.to_string())?.clone() {
        return Ok(MiaokeStatus {
            logged_in: true,
            username: Some(session.username),
            uid: Some(session.uid),
        });
    }
    if let Some(persisted) = load_persisted() {
        return Ok(MiaokeStatus {
            logged_in: true,
            username: Some(persisted.username),
            uid: Some(persisted.uid),
        });
    }
    Ok(MiaokeStatus {
        logged_in: false,
        username: None,
        uid: None,
    })
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_login<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, MiaokeState>,
) -> Result<MiaokeStatus, String> {
    let mut random = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut random);
    let verifier = URL_SAFE_NO_PAD.encode(random);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let state_token = URL_SAFE_NO_PAD.encode({
        let mut buf = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut buf);
        buf
    });

    let (listener, port) = bind_loopback().await?;
    let redirect_uri = format!("http://127.0.0.1:{port}{CALLBACK_PATH}");
    let url = format!(
        "{AUTHORIZE}?client_id={CLIENT_ID}&redirect_uri={}&state={}&code_challenge={}&code_challenge_method=S256",
        urlencode(&redirect_uri),
        state_token,
        challenge
    );
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("打开授权页面失败：{e}"))?;

    let (mut stream, code) = wait_callback(listener, &state_token).await?;
    let _ = respond(&mut stream);

    let payload = exchange_code(&code, &verifier, &redirect_uri).await?;
    let (uid, username) = fetch_me(&payload.access_token).await?;
    let expires_at = now_ms() + payload.expires_in.max(0) * 1000;
    let session = Session {
        access_token: payload.access_token,
        expires_at,
        refresh_token: payload.refresh_token.clone(),
        uid,
        username: username.clone(),
    };
    save_persisted(&Persisted {
        refresh_token: payload.refresh_token,
        expires_at,
        uid,
        username: username.clone(),
    })?;
    *state.0.lock().map_err(|e| e.to_string())? = Some(session);
    Ok(MiaokeStatus {
        logged_in: true,
        username: Some(username),
        uid: Some(uid),
    })
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_logout(
    state: State<'_, MiaokeState>,
) -> Result<(), String> {
    clear_persisted();
    *state.0.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

async fn bind_loopback() -> Result<(tokio::net::TcpListener, u16), String> {
    let mut last = String::new();
    for port in CALLBACK_PORTS {
        match tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
            Ok(listener) => return Ok((listener, port)),
            Err(e) => last = e.to_string(),
        }
    }
    Err(format!("没有可用回调端口：{last}"))
}

async fn wait_callback(
    listener: tokio::net::TcpListener,
    expected_state: &str,
) -> Result<(tokio::net::TcpStream, String), String> {
    use tokio::io::AsyncReadExt;
    let deadline =
        tokio::time::Instant::now() + std::time::Duration::from_secs(300);
    loop {
        let accept = tokio::time::timeout_at(deadline, listener.accept())
            .await
            .map_err(|_| "等待浏览器授权超时（5 分钟）".to_string())?;
        let (mut stream, _) = accept.map_err(|e| e.to_string())?;
        let mut buffer = [0u8; 2048];
        let read = tokio::time::timeout(
            std::time::Duration::from_secs(10),
            stream.read(&mut buffer),
        )
        .await
        .map_err(|_| "读取回调请求超时".to_string())?
        .map_err(|e| e.to_string())?;
        let request = String::from_utf8_lossy(&buffer[..read]);
        let first = request.lines().next().unwrap_or("");
        let path = first.split_whitespace().nth(1).unwrap_or("");
        if !path.starts_with(CALLBACK_PATH) {
            let _ = respond(&mut stream);
            continue;
        }
        let query = path.split_once('?').map(|(_, q)| q).unwrap_or("");
        let params = parse_query(query);
        if params.get("state").map(String::as_str) != Some(expected_state) {
            let _ = respond(&mut stream);
            return Err("授权回调的 state 不匹配，已中止".to_string());
        }
        if let Some(error) = params.get("error") {
            let _ = respond(&mut stream);
            return Err(format!("授权被拒绝：{error}"));
        }
        match params.get("code") {
            Some(code) if !code.is_empty() => {
                return Ok((stream, code.clone()));
            }
            _ => {
                let _ = respond(&mut stream);
                return Err("授权回调缺少 code".to_string());
            }
        }
    }
}

async fn respond(stream: &mut tokio::net::TcpStream) -> std::io::Result<()> {
    use tokio::io::AsyncWriteExt;
    let response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        CALLBACK_HTML.len(),
        CALLBACK_HTML
    );
    stream.write_all(response.as_bytes()).await?;
    stream.shutdown().await
}

fn parse_query(query: &str) -> std::collections::HashMap<String, String> {
    query
        .split('&')
        .filter_map(|pair| pair.split_once('='))
        .map(|(key, value)| (key.to_string(), urldecode(value)))
        .collect()
}

fn urlencode(value: &str) -> String {
    value
        .bytes()
        .map(|byte| match byte {
            b'A'..=b'Z'
            | b'a'..=b'z'
            | b'0'..=b'9'
            | b'-'
            | b'_'
            | b'.'
            | b'~' => (byte as char).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

fn urldecode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'%' if index + 2 < bytes.len() => {
                let hex = String::from_utf8_lossy(&bytes[index + 1..index + 3]);
                if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                    out.push(byte);
                    index += 3;
                } else {
                    out.push(bytes[index]);
                    index += 1;
                }
            }
            b'+' => {
                out.push(b' ');
                index += 1;
            }
            byte => {
                out.push(byte);
                index += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

async fn refresh_session(persisted: &Persisted) -> Result<Session, String> {
    let response = client()?
        .post(REFRESH)
        .json(&serde_json::json!({ "refresh_token": persisted.refresh_token }))
        .send()
        .await
        .map_err(|e| format!("刷新令牌失败：{e}"))?;
    let payload: TokenPayload = response
        .json()
        .await
        .map_err(|e| format!("解析刷新响应失败：{e}"))?;
    if payload.access_token.is_empty() {
        return Err(if payload.msg.is_empty() {
            "登录已失效，请重新授权".to_string()
        } else {
            payload.msg
        });
    }
    let expires_at = now_ms() + payload.expires_in.max(0) * 1000;
    let refresh_token = if payload.refresh_token.is_empty() {
        persisted.refresh_token.clone()
    } else {
        payload.refresh_token
    };
    // refresh_token 一次性使用：必须原子覆盖，否则下一次刷新会 401。
    save_persisted(&Persisted {
        refresh_token: refresh_token.clone(),
        expires_at,
        uid: persisted.uid,
        username: persisted.username.clone(),
    })?;
    Ok(Session {
        access_token: payload.access_token,
        expires_at,
        refresh_token,
        uid: persisted.uid,
        username: persisted.username.clone(),
    })
}

async fn ensure_session(state: &MiaokeState) -> Result<Session, String> {
    let cached = {
        let guard = state.0.lock().map_err(|e| e.to_string())?;
        guard.clone()
    };
    if let Some(session) = cached {
        if session.expires_at - now_ms() > ACCESS_MARGIN_MS {
            return Ok(session);
        }
        if let Some(persisted) = load_persisted() {
            let renewed = refresh_session(&persisted).await?;
            *state.0.lock().map_err(|e| e.to_string())? = Some(renewed.clone());
            return Ok(renewed);
        }
    }
    let persisted =
        load_persisted().ok_or_else(|| "尚未登录竹络账号".to_string())?;
    let renewed = refresh_session(&persisted).await?;
    *state.0.lock().map_err(|e| e.to_string())? = Some(renewed.clone());
    Ok(renewed)
}

async fn refresh_into(
    state: &MiaokeState,
    persisted: Persisted,
) -> Result<Session, String> {
    let renewed = refresh_session(&persisted).await?;
    *state.0.lock().map_err(|e| e.to_string())? = Some(renewed.clone());
    Ok(renewed)
}

/// 带令牌调用云端接口；401 时刷新一次再重试。
async fn authed_post(
    state: &MiaokeState,
    url: &str,
    body: &serde_json::Value,
) -> Result<serde_json::Value, String> {
    let session = ensure_session(state).await?;
    let send = |token: String| {
        let body = body.clone();
        let url = url.to_string();
        async move {
            client()?
                .post(url)
                .bearer_auth(token)
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("请求云端失败：{e}"))
        }
    };
    let response = send(session.access_token.clone()).await?;
    if response.status() == 401 {
        let persisted =
            load_persisted().ok_or_else(|| "尚未登录竹络账号".to_string())?;
        let renewed = refresh_into(state, persisted).await?;
        let response = send(renewed.access_token).await?;
        return json_or_error(response).await;
    }
    if response.status() == 403 {
        return Err(
            "当前授权未包含 AI 调用权限，请在用户中心重新授权".to_string()
        );
    }
    if response.status() == 429 {
        return Err("云端额度用完啦，稍等一分钟再问".to_string());
    }
    json_or_error(response).await
}

async fn json_or_error(
    response: tauri_plugin_http::reqwest::Response,
) -> Result<serde_json::Value, String> {
    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("解析云端响应失败：{e}"))?;
    if value["ok"].as_bool() == Some(true) {
        Ok(value)
    } else {
        let message = value["msg"]
            .as_str()
            .or_else(|| value["message"].as_str())
            .unwrap_or("云端没有返回结果");
        Err(message.to_string())
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRequest {
    /// 单条提问；与 `messages` 二选一，二者都给时以 `messages` 为准。
    #[serde(default)]
    pub prompt: String,
    #[serde(default)]
    pub messages: Vec<ChatMessageInput>,
}

#[derive(Deserialize)]
pub struct ChatMessageInput {
    pub role: String,
    pub content: String,
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_ai_chat(
    state: State<'_, MiaokeState>,
    request: ChatRequest,
) -> Result<ChatReply, String> {
    let body = if request.messages.is_empty() {
        serde_json::json!({ "prompt": request.prompt })
    } else {
        serde_json::json!({
            "messages": request
                .messages
                .iter()
                .rev()
                .take(10)
                .rev()
                .map(|m| serde_json::json!({ "role": m.role, "content": m.content }))
                .collect::<Vec<_>>()
        })
    };
    let value = authed_post(&state, AI_CHAT, &body).await?;
    Ok(ChatReply {
        answer: value["answer"].as_str().unwrap_or("").to_string(),
        think: value["think"].as_str().unwrap_or("").to_string(),
        model: value["model"].as_str().unwrap_or("").to_string(),
    })
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_ai_vision(
    state: State<'_, MiaokeState>,
    image: String,
    question: Option<String>,
) -> Result<ChatReply, String> {
    let mut body = serde_json::json!({ "image": image });
    if let Some(question) = question.filter(|q| !q.trim().is_empty()) {
        body["question"] = serde_json::Value::String(question);
    }
    let value = authed_post(&state, AI_VISION, &body).await?;
    Ok(ChatReply {
        answer: value["answer"].as_str().unwrap_or("").to_string(),
        think: String::new(),
        model: value["model"].as_str().unwrap_or("").to_string(),
    })
}

pub fn init<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("miaoke")
        .invoke_handler(tauri::generate_handler![
            miaoke_status,
            miaoke_login,
            miaoke_logout,
            miaoke_ai_chat,
            miaoke_ai_vision,
        ])
        .build()
}
