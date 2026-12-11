mod backend;
pub(crate) mod interface;
pub(crate) mod local;

use launcher_tools::{LauncherInfo, ToolRuntime};
use std::sync::Arc;
use tauri::Manager;

/// App-owned runtime survives external MCP listener restarts and is shared by future internal callers.
pub(crate) struct LauncherTools(pub Arc<ToolRuntime>);

pub(crate) fn initialize(app: &tauri::AppHandle) {
    app.manage(LauncherTools(Arc::new(ToolRuntime::new(
        LauncherInfo::new(env!("CARGO_PKG_VERSION")),
        Arc::new(backend::LauncherBackend::new(app.clone())),
    ))));
    app.manage(interface::UiBridge::default());
}

/// 把本地工具入口暴露给 webview：同一套 `launcher-tools` 注册表，
/// 权限仍由 `ExecutionScope` 与用户确认共同决定。
pub fn init() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("tools")
        .invoke_handler(tauri::generate_handler![
            local::tools_catalog,
            local::tools_call
        ])
        .build()
}
