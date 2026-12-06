use crate::api::Result;
use theseus::ai::chat::ChatMessage;
use theseus::ai::companion::{
    self, CompanionMessage, CompanionModel, CompanionToolReply,
};
use theseus::ai::{
    self, AiModelUpdate, AiProviderConfigUpdate, AiProviderDefinition,
    AiProviderModel, AiSettings, AiState, OAuthDeviceCode, OAuthPollStatus,
};

pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("ai")
        .invoke_handler(tauri::generate_handler![
            ai_get_catalog,
            ai_get_state,
            ai_update_settings,
            ai_update_provider,
            ai_set_api_key,
            ai_set_credential,
            ai_update_model,
            ai_remove_model,
            ai_fetch_models,
            ai_test_provider,
            ai_begin_oauth,
            ai_poll_oauth,
            ai_disconnect_oauth,
            ai_companion_availability,
            ai_companion_ask,
            ai_companion_tool_turn,
        ])
        .build()
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn ai_get_catalog() -> Vec<AiProviderDefinition> {
    ai::catalog()
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_get_state() -> Result<AiState> {
    Ok(ai::get_state().await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_update_settings(settings: AiSettings) -> Result<()> {
    Ok(ai::update_settings(settings).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_update_provider(update: AiProviderConfigUpdate) -> Result<()> {
    Ok(ai::update_provider(update).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn ai_set_api_key(
    provider_id: String,
    secret: Option<String>,
) -> Result<()> {
    Ok(ai::set_api_key(provider_id, secret)?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn ai_set_credential(
    provider_id: String,
    credential: String,
    secret: Option<String>,
) -> Result<()> {
    Ok(ai::set_credential(provider_id, credential, secret)?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_update_model(update: AiModelUpdate) -> Result<()> {
    Ok(ai::update_model(update).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_remove_model(
    provider_id: String,
    model_id: String,
) -> Result<()> {
    Ok(ai::remove_model(provider_id, model_id).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_fetch_models(
    provider_id: String,
) -> Result<Vec<AiProviderModel>> {
    Ok(ai::fetch_models(provider_id).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_test_provider(
    provider_id: String,
    model_id: String,
) -> Result<String> {
    Ok(ai::test_provider(provider_id, model_id).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_begin_oauth(provider_id: String) -> Result<OAuthDeviceCode> {
    Ok(ai::begin_oauth(provider_id).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_poll_oauth(flow_id: uuid::Uuid) -> Result<OAuthPollStatus> {
    Ok(ai::poll_oauth(flow_id).await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn ai_disconnect_oauth(provider_id: String) -> Result<()> {
    Ok(ai::disconnect_oauth(provider_id)?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_companion_availability() -> Result<Option<CompanionModel>> {
    Ok(companion::availability().await?)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_companion_ask(
    history: Vec<CompanionMessage>,
    context: String,
    lang: String,
) -> Result<String> {
    Ok(companion::ask(history, context, lang).await?)
}

/// 带工具调用的伙伴回合。工具清单来自 `plugin:tools|tools_catalog`，
/// 执行权留在 webview（用户确认后才置 full_access），Rust 只负责模型调用。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ai_companion_tool_turn(
    provider_id: String,
    model_id: String,
    messages: Vec<ChatMessage>,
    tools: Vec<serde_json::Value>,
) -> Result<CompanionToolReply> {
    Ok(companion::tool_turn(&provider_id, &model_id, messages, tools).await?)
}
