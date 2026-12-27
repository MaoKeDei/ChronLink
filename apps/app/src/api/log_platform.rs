//! 把日志上传到猫慧云日志平台（`log.camzy.tech`），换回一个能直接发给别人
//! 的链接。
//!
//! 平台侧只有一个接口值得用：`POST /v1/log`，body 是
//! `{ files: [{ name, content }], source, metadata }`，响应给 `id` / `url` /
//! `token`。`token` 是删除凭证，只出现这一次，前端必须提示用户保存。
//!
//! 限额由平台下发（`GET /v1/limits`）：最多 200 个文件、正文合计 20 MiB、
//! 单请求 32 MiB、日志保留 7 天。这里只做本地预检，真正的判定仍然听平台
//! 返回的 4xx 说明。

use serde::{Deserialize, Serialize};

pub const LOG_PLATFORM_ENDPOINT: &str = "https://log.camzy.tech/v1/log";

/// 单次请求最多 32 MiB，留一点余量给 JSON 包装。
const MAX_BODY_BYTES: usize = 28 * 1024 * 1024;
const REQUEST_TIMEOUT: std::time::Duration =
    std::time::Duration::from_secs(120);

pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("log_platform")
        .invoke_handler(tauri::generate_handler![log_platform_upload])
        .build()
}

#[derive(Debug, Clone, Deserialize)]
pub struct LogPlatformFile {
    pub name: String,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LogPlatformMetadata {
    pub key: String,
    pub value: String,
    #[serde(default)]
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LogPlatformSubmission {
    pub id: String,
    pub url: String,
    /// 删除凭证，平台只返回这一次。
    pub token: String,
    /// 内容与已有日志完全一致时平台直接返回原链接。
    pub deduplicated: bool,
    pub file_count: usize,
}

#[derive(Debug, Serialize)]
struct UploadFile<'a> {
    name: &'a str,
    content: &'a str,
}

#[derive(Debug, Serialize)]
struct UploadMetadata<'a> {
    key: &'a str,
    value: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    label: Option<&'a str>,
}

#[derive(Debug, Serialize)]
struct UploadBody<'a> {
    files: Vec<UploadFile<'a>>,
    source: &'a str,
    metadata: Vec<UploadMetadata<'a>>,
}

#[derive(Debug, Deserialize)]
struct UploadResponse {
    #[serde(default)]
    success: bool,
    #[serde(default)]
    error: Option<String>,
    #[serde(default)]
    id: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    token: String,
    #[serde(default)]
    deduplicated: bool,
    #[serde(default)]
    file_count: usize,
}

fn client() -> tauri_plugin_http::reqwest::Client {
    tauri_plugin_http::reqwest::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .user_agent(format!(
            "ChronLink/{} log-platform",
            env!("CARGO_PKG_VERSION")
        ))
        .build()
        .unwrap_or_default()
}

/// 上传一批文本日志，返回分享链接与删除凭证。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn log_platform_upload(
    files: Vec<LogPlatformFile>,
    metadata: Vec<LogPlatformMetadata>,
    source: String,
) -> Result<LogPlatformSubmission, String> {
    if files.is_empty() {
        return Err("没有可以上传的日志文件".to_string());
    }

    let body = UploadBody {
        files: files
            .iter()
            .map(|file| UploadFile {
                name: file.name.as_str(),
                content: file.content.as_str(),
            })
            .collect(),
        source: source.as_str(),
        metadata: metadata
            .iter()
            .map(|entry| UploadMetadata {
                key: entry.key.as_str(),
                value: entry.value.as_str(),
                label: entry.label.as_deref(),
            })
            .collect(),
    };

    let payload = serde_json::to_string(&body)
        .map_err(|error| format!("组装上传内容失败：{error}"))?;
    if payload.len() > MAX_BODY_BYTES {
        return Err(format!(
            "日志合计 {} 字节，超过日志平台单次上传上限；请只保留最新的日志",
            payload.len()
        ));
    }

    let response = client()
        .post(LOG_PLATFORM_ENDPOINT)
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .body(payload)
        .send()
        .await
        .map_err(|error| format!("连不上日志平台：{error}"))?;

    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|error| format!("读取日志平台响应失败：{error}"))?;

    if let Ok(payload) = serde_json::from_str::<UploadResponse>(&text) {
        if status.is_success() && payload.success && !payload.id.is_empty() {
            return Ok(LogPlatformSubmission {
                id: payload.id,
                url: payload.url,
                token: payload.token,
                deduplicated: payload.deduplicated,
                file_count: payload.file_count,
            });
        }
        if let Some(error) = payload.error {
            return Err(format!("日志平台拒绝了这次上传：{error}"));
        }
    }

    if status.as_u16() == 429 {
        return Err("日志平台正在限流，请等一会儿再试（HTTP 429）".to_string());
    }

    let snippet: String = text.chars().take(200).collect();
    Err(format!("日志平台返回 HTTP {status}：{snippet}"))
}

#[cfg(test)]
mod tests {
    use super::LOG_PLATFORM_ENDPOINT;

    #[test]
    fn endpoint_is_the_platform_submit_route() {
        assert_eq!(LOG_PLATFORM_ENDPOINT, "https://log.camzy.tech/v1/log");
    }
}
