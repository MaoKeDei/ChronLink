//! Local, in-process entry point for the launcher tool runtime.
//!
//! The external MCP transport already calls the same [`ToolRuntime`]; this
//! command exists so an internal caller living in the webview (the AI
//! companion) can drive the very same `launcher-tools` registry without
//! spinning up an MCP server or a socket. Ownership still comes from a
//! host-created [`ExecutionScope`], never from tool arguments, and access
//! checks stay inside the runtime (`ui_click` still requires full access).

use launcher_tools::{ExecutionContext, ExecutionScope};
use serde::Serialize;
use serde_json::{Map, Value};
use std::sync::Arc;
use tauri::Manager;
use tokio_util::sync::CancellationToken;

/// Upper bound so a runaway companion cannot hold the runtime forever.
const CALL_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);

#[derive(Serialize)]
pub struct LocalToolOutput {
    pub name: String,
    pub content: Value,
    pub structured_content: Value,
    pub is_error: bool,
}

fn runtime(
    app: &tauri::AppHandle,
) -> Result<Arc<launcher_tools::ToolRuntime>, String> {
    app.try_state::<super::LauncherTools>()
        .map(|tools| tools.0.clone())
        .ok_or_else(|| "launcher tools are not initialized".to_string())
}

/// Lists the registry entries that this local caller may offer to a model.
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn tools_catalog(app: tauri::AppHandle) -> Result<Value, String> {
    let output = runtime(&app)?
        .call("get_launcher_capabilities", Map::new(), context(false))
        .await
        .map_err(|error| error.to_string())?;
    Ok(output.structured_content)
}

/// Calls one launcher tool by registry name.
///
/// `full_access` is the caller's declaration of user consent for tools whose
/// registry entry demands it; the runtime rejects the call when the flag does
/// not match the entry. The webview must only pass `true` after an explicit
/// user opt-in.
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn tools_call(
    app: tauri::AppHandle,
    name: String,
    arguments: Option<Map<String, Value>>,
    full_access: Option<bool>,
) -> Result<LocalToolOutput, String> {
    let runtime = runtime(&app)?;
    let cancel = CancellationToken::new();
    let scope =
        ExecutionScope::local(full_access.unwrap_or(false), cancel.clone());
    let call = runtime.call(
        &name,
        arguments.unwrap_or_default(),
        ExecutionContext::new(scope, cancel),
    );
    let output = tokio::time::timeout(CALL_TIMEOUT, call)
        .await
        .map_err(|_| {
            format!("{name} timed out after {}s", CALL_TIMEOUT.as_secs())
        })?
        .map_err(|error| error.to_string())?;
    let content = serde_json::to_value(&output.content)
        .map_err(|error| error.to_string())?;
    Ok(LocalToolOutput {
        name,
        content,
        structured_content: output.structured_content,
        is_error: output.is_error,
    })
}

fn context(full_access: bool) -> ExecutionContext {
    ExecutionContext::new(
        ExecutionScope::local(full_access, CancellationToken::new()),
        CancellationToken::new(),
    )
}
