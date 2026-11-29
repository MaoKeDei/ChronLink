//! 账号与配置同步的 Tauri 命令（P1：设备码登录 + 只读拉取）。

use std::sync::Arc;

use theseus::state::account_sync as sync;

pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("account-sync")
        .invoke_handler(tauri::generate_handler![
            sync_endpoints,
            sync_status,
            sync_device_code_start,
            sync_device_code_poll,
            sync_me,
            sync_snapshot,
            sync_changes,
            sync_logout
        ])
        .build()
}

fn state_error(error: impl std::fmt::Display) -> sync::SyncError {
    sync::SyncError {
        code: "state_error".into(),
        message: error.to_string(),
        epoch: None,
    }
}

async fn state() -> Result<Arc<theseus::State>, sync::SyncError> {
    theseus::State::get().await.map_err(state_error)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn sync_endpoints() -> sync::Endpoints {
    sync::endpoints()
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn sync_status() -> Result<sync::SyncStatus, sync::SyncError> {
    let state = state().await?;
    sync::status(&state).await
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn sync_device_code_start()
-> Result<sync::DeviceCode, sync::SyncError> {
    sync::device_code_start().await
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn sync_device_code_poll(
    device_code: String,
) -> Result<sync::PollOutcome, sync::SyncError> {
    let state = state().await?;
    sync::device_code_poll(&state, &device_code).await
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn sync_me() -> Result<serde_json::Value, sync::SyncError> {
    let state = state().await?;
    sync::me(&state).await
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn sync_snapshot(
    ns: String,
    page_token: Option<String>,
) -> Result<serde_json::Value, sync::SyncError> {
    let state = state().await?;
    sync::snapshot(&state, &ns, page_token.as_deref()).await
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn sync_changes(
    since: String,
    page_token: Option<String>,
) -> Result<serde_json::Value, sync::SyncError> {
    let state = state().await?;
    sync::changes(&state, &since, page_token.as_deref()).await
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn sync_logout() -> Result<(), sync::SyncError> {
    let state = state().await?;
    sync::logout(&state).await
}
