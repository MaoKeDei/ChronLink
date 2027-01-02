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
//!
//! 两个入口：`log_platform_upload` 由排查页调用（内容由前端准备好），
//! `log_platform_upload_error` 由错误弹窗调用（启动器自己收日志、脱敏）。

use std::io::SeekFrom;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::SystemTime;

use regex::Regex;
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncSeekExt};

pub const LOG_PLATFORM_ENDPOINT: &str = "https://log.camzy.tech/v1/log";

/// 单次请求最多 32 MiB，留一点余量给 JSON 包装。
const MAX_BODY_BYTES: usize = 28 * 1024 * 1024;
const REQUEST_TIMEOUT: std::time::Duration =
    std::time::Duration::from_secs(120);

/// 错误报告里每份日志只带尾部这么多字节，完整日志用户仍可自己导出。
const ERROR_LOG_TAIL_BYTES: u64 = 1_500_000;
const TERRACOTTA_LOG_TAIL_BYTES: u64 = 512_000;
/// 错误报告最多带几份启动器日志。
const MAX_LAUNCHER_LOGS: usize = 2;

pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("log_platform")
        .invoke_handler(tauri::generate_handler![
            log_platform_upload,
            log_platform_upload_error,
        ])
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

/// 真正发一次上传，两个命令共用。
async fn submit(
    files: Vec<LogPlatformFile>,
    metadata: Vec<LogPlatformMetadata>,
    source: &str,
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
        source,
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

/// 上传一批文本日志，返回分享链接与删除凭证。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn log_platform_upload(
    files: Vec<LogPlatformFile>,
    metadata: Vec<LogPlatformMetadata>,
    source: String,
) -> Result<LogPlatformSubmission, String> {
    submit(files, metadata, &source).await
}

/// 错误弹窗用：收集启动器自己的日志，脱敏后上传，返回能发给别人看的链接。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn log_platform_upload_error(
    error_message: String,
) -> Result<LogPlatformSubmission, String> {
    let files = collect_error_files(&error_message).await;

    let metadata = vec![
        LogPlatformMetadata {
            key: "kind".to_string(),
            value: "launcher-error".to_string(),
            label: Some("报告类型".to_string()),
        },
        LogPlatformMetadata {
            key: "os".to_string(),
            value: std::env::consts::OS.to_string(),
            label: Some("操作系统".to_string()),
        },
    ];

    submit(
        files,
        metadata,
        &format!("chronlink-error/{}", env!("CARGO_PKG_VERSION")),
    )
    .await
}

async fn collect_error_files(error_message: &str) -> Vec<LogPlatformFile> {
    let mut files: Vec<LogPlatformFile> = Vec::new();
    let mut budget = MAX_BODY_BYTES / 2;

    let header = redact(&format!(
        "竹络 ChronLink 错误报告\n时间：{}\n版本：{}\n系统：{} {}\n\n错误：\n{}\n",
        timestamp(),
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        std::env::consts::ARCH,
        error_message,
    ));
    budget = budget.saturating_sub(header.len());
    files.push(LogPlatformFile {
        name: "error.txt".to_string(),
        content: header,
    });

    for (name, path) in launcher_log_paths().await {
        if budget < 64 * 1024 {
            break;
        }
        let Some(text) = read_tail(&path, ERROR_LOG_TAIL_BYTES).await else {
            continue;
        };
        let content = redact(&text);
        if content.len() > budget {
            continue;
        }
        budget -= content.len();
        files.push(LogPlatformFile { name, content });
    }

    // 陶瓦把真正的失败原因写在自己的 application.log 里，只带它才能看出是
    // 信令连不上还是房号失效。
    if let Some(path) = terracotta_log_path(error_message)
        && let Some(text) = read_tail(&path, TERRACOTTA_LOG_TAIL_BYTES).await
    {
        files.push(LogPlatformFile {
            name: "terracotta/application.log".to_string(),
            content: redact(&text),
        });
    }

    files
}

async fn launcher_log_paths() -> Vec<(String, PathBuf)> {
    let Some(dirs) = theseus::prelude::DirectoryInfo::global_handle_if_ready()
    else {
        return Vec::new();
    };
    let Some(logs_dir) = dirs.launcher_logs_dir() else {
        return Vec::new();
    };

    let Ok(mut entries) = tokio::fs::read_dir(&logs_dir).await else {
        return Vec::new();
    };

    let mut candidates: Vec<(SystemTime, PathBuf)> = Vec::new();
    while let Ok(Some(entry)) = entries.next_entry().await {
        let Ok(metadata) = entry.metadata().await else {
            continue;
        };
        if !metadata.is_file() {
            continue;
        }
        let path = entry.path();
        let Some(name) = path
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
        else {
            continue;
        };
        // 日志重写中断时留下的临时文件不是日志。
        if name.ends_with(".log.pruning") {
            continue;
        }
        let modified = metadata
            .modified()
            .or_else(|_| metadata.created())
            .unwrap_or(SystemTime::UNIX_EPOCH);
        candidates.push((modified, path));
    }

    candidates.sort_by_key(|candidate| std::cmp::Reverse(candidate.0));
    candidates
        .into_iter()
        .take(MAX_LAUNCHER_LOGS)
        .map(|(_, path)| {
            let name = path
                .file_name()
                .map(|value| value.to_string_lossy().to_string())
                .unwrap_or_else(|| "launcher.log".to_string());
            (format!("launcher_logs/{name}"), path)
        })
        .collect()
}

async fn read_tail(path: &Path, max_bytes: u64) -> Option<String> {
    let mut file = tokio::fs::File::open(path).await.ok()?;
    let len = file.metadata().await.ok()?.len();
    let start = len.saturating_sub(max_bytes);
    file.seek(SeekFrom::Start(start)).await.ok()?;
    let mut buffer = Vec::with_capacity((len - start) as usize);
    file.read_to_end(&mut buffer).await.ok()?;
    let mut text = String::from_utf8_lossy(&buffer).into_owned();
    if start > 0 {
        text = format!("[日志前 {start} 字节已省略]\n{text}");
    }
    Some(text)
}

fn timestamp() -> String {
    chrono::Local::now().to_rfc3339()
}

fn terracotta_log_path(error_message: &str) -> Option<PathBuf> {
    crate::api::utils::terracotta_log_path(error_message)
}

struct Redactor {
    secret: Regex,
    windows_user: Regex,
    unix_user: Regex,
    ipv4: Regex,
    bearer: Regex,
}

fn redactor() -> &'static Redactor {
    static REDACTOR: OnceLock<Redactor> = OnceLock::new();
    REDACTOR.get_or_init(|| Redactor {
        secret: Regex::new(
            r#"(?i)\b(password|passwd|token|secret|api[_-]?key|session|access[_-]?token|refresh[_-]?token|authorization[_-]?code)(\s*[:=]\s*)("[^"]{0,256}"|\S+)"#,
        )
        .expect("valid secret regex"),
        windows_user: Regex::new(r#"(?i)([A-Za-z]:\\Users\\)[^\\\s"']+"#)
            .expect("valid windows user regex"),
        unix_user: Regex::new(r#"(/home/|/Users/)[^/\s"']+"#)
            .expect("valid unix user regex"),
        ipv4: Regex::new(
            r"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b",
        )
        .expect("valid IPv4 regex"),
        bearer: Regex::new(r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]{8,}")
            .expect("valid bearer regex"),
    })
}

/// 与前端 `redactDebugText` 同一套思路：令牌、本机用户名、IP 在离开本机前
/// 就抹掉。
fn redact(text: &str) -> String {
    let redactor = redactor();
    // 先收走 `Bearer <token>`，避免后面的通用键值规则只截到 `Bearer` 这个词。
    let text = redactor
        .bearer
        .replace_all(text, "${1}[已隐藏]")
        .into_owned();
    let text = redactor
        .secret
        .replace_all(&text, "${1}${2}<已隐藏>")
        .into_owned();
    let text = redactor
        .windows_user
        .replace_all(&text, "${1}<user>")
        .into_owned();
    let text = redactor
        .unix_user
        .replace_all(&text, "${1}<user>")
        .into_owned();
    redactor.ipv4.replace_all(&text, "<ip>").into_owned()
}

#[cfg(test)]
mod tests {
    use super::{LOG_PLATFORM_ENDPOINT, read_tail, redact};
    use std::io::Write;

    #[test]
    fn endpoint_is_the_platform_submit_route() {
        assert_eq!(LOG_PLATFORM_ENDPOINT, "https://log.camzy.tech/v1/log");
    }

    #[test]
    fn redact_hides_secrets_and_paths() {
        let text = "access_token=abc123secret\npath=C:\\Users\\alice\\AppData\n\
                    home=/home/bob/.local\nip=192.168.1.10\nAuthorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload\n";
        let output = redact(text);
        assert!(!output.contains("abc123secret"));
        assert!(!output.contains("alice"));
        assert!(!output.contains("bob"));
        assert!(!output.contains("192.168.1.10"));
        assert!(!output.contains("eyJhbGciOiJIUzI1NiJ9"));
        assert!(output.contains("access_token"));
        assert!(output.contains("<user>"));
        assert!(output.contains("<ip>"));
    }

    #[tokio::test]
    async fn read_tail_keeps_the_end_of_a_large_file() {
        let dir = std::env::temp_dir()
            .join(format!("chronlink-log-tail-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("launcher.log");
        let mut file = std::fs::File::create(&path).unwrap();
        file.write_all(&vec![b'a'; 4096]).unwrap();
        file.write_all(b"TAIL-MARK").unwrap();
        drop(file);

        let text = read_tail(&path, 16).await.unwrap();
        assert!(text.contains("TAIL-MARK"));
        assert!(text.contains("已省略"));
        std::fs::remove_dir_all(&dir).ok();
    }
}
