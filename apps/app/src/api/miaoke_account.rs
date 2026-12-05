//! 竹络国内账号（`user.camzy.tech`）登录的 IPC 层。
//!
//! 只做三件事：把 PKCE 流程串起来（回环监听 → 打开浏览器 → 等授权码）、
//! 把 app-lib 的账号状态翻译成 IPC 返回值、以及在出错时给出可读文案。
//! 真正的令牌交换、刷新、落盘都在 `theseus::state::miaoke_account`。

use crate::api::oauth_utils;
use crate::api::{Result, TheseusSerializableError};
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::time::Duration as StdDuration;
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;
use theseus::state::miaoke_account::{
    self as miaoke, AccountKey, AccountProfile, AiReply,
};

/// `MiaokeError` 带一个前端可分支的 `code`，这里把它折进消息里，避免
/// 为了一个错误类型去扩 `TheseusSerializableError` 的变体集合。
fn bridge(error: miaoke::MiaokeError) -> TheseusSerializableError {
    TheseusSerializableError::Theseus(
        theseus::ErrorKind::OtherError(format!(
            "[{}] {}",
            error.code, error.message
        ))
        .into(),
    )
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::<R>::new("miaoke")
        .invoke_handler(tauri::generate_handler![
            miaoke_login,
            miaoke_account,
            miaoke_keys,
            miaoke_logout,
            miaoke_site_url,
            miaoke_ai_chat,
        ])
        .build()
}

/// 走一遍授权码 + PKCE 登录。`port` 缺省用登记的回环端口 8254；被占用时
/// 前端可以换端口重试，服务端对任意回环端口都放行。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_login<R: Runtime>(
    app: AppHandle<R>,
    port: Option<u16>,
) -> Result<AccountProfile> {
    let preferred = port.unwrap_or(miaoke::DEFAULT_REDIRECT_PORT);
    let (listen_socket_tx, listen_socket) = tokio::sync::oneshot::channel();
    let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), preferred);
    let auth_code = tokio::spawn(oauth_utils::auth_code_reply::listen_fixed(
        address,
        listen_socket_tx,
    ));

    let bound = listen_socket.await.map_err(|_| {
        TheseusSerializableError::Theseus(
            theseus::ErrorKind::OtherError("登录回调监听提前关闭".into())
                .into(),
        )
    })??;

    let pending = miaoke::begin_login(bound.port());
    if let Err(error) =
        app.opener().open_url(&pending.authorize_url, None::<&str>)
    {
        oauth_utils::auth_code_reply::stop_listeners();
        return Err(TheseusSerializableError::Theseus(
            theseus::ErrorKind::OtherError(format!(
                "无法打开浏览器授权页：{error}"
            ))
            .into(),
        ));
    }

    let reply = tokio::time::timeout(StdDuration::from_secs(5 * 60), auth_code)
        .await
        .map_err(|_| {
            oauth_utils::auth_code_reply::stop_listeners();
            TheseusSerializableError::Theseus(
                theseus::ErrorKind::OtherError("等待授权超时".into()).into(),
            )
        })?;

    let reply = reply.map_err(|error| {
        TheseusSerializableError::Theseus(
            theseus::ErrorKind::OtherError(format!(
                "登录回调监听异常：{error}"
            ))
            .into(),
        )
    })?;

    let Some(reply) = reply? else {
        return Err(TheseusSerializableError::Theseus(
            theseus::ErrorKind::OtherError("授权已取消".into()).into(),
        ));
    };

    // state 必须原样回传，否则是别人把授权码塞进我们的回调。
    if reply.state.as_deref() != Some(pending.state.as_str()) {
        return Err(TheseusSerializableError::Theseus(
            theseus::ErrorKind::InputError("授权响应 state 校验失败".into())
                .into(),
        ));
    }

    let profile = miaoke::exchange_code(
        &reply.code,
        &pending.code_verifier,
        &pending.redirect_uri,
    )
    .await
    .map_err(bridge)?;

    if let Some(main_window) = app.get_webview_window("main") {
        main_window.set_focus().ok();
    }

    Ok(profile)
}

/// 当前账号；未登录返回 `signedIn: false`，不报错。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_account() -> AccountProfile {
    miaoke::account().await
}

/// 本人名下的 API Key 列表（只有元信息，没有明文）。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_keys() -> Result<Vec<AccountKey>> {
    miaoke::keys().await.map_err(bridge)
}

/// 退出登录：清掉本地凭据，服务端令牌自然过期。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn miaoke_logout() {
    miaoke::logout();
}

/// 用登录身份调云端 AI 助手（`uat_` + `ai.invoke`，消耗云端额度）。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn miaoke_ai_chat(prompt: String) -> Result<AiReply> {
    miaoke::ai_chat(&prompt).await.map_err(bridge)
}

/// 用户中心账号页地址，前端展示「在用户中心管理」用。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn miaoke_site_url() -> String {
    miaoke::site_url()
}
