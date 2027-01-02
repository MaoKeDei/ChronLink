use serde::{Deserialize, Serialize};
use tauri::Manager;
use tauri::Runtime;
use tauri_plugin_opener::OpenerExt;
use theseus::{
    handler,
    prelude::{CommandPayload, DirectoryInfo, app_db_backup_dir},
};

use crate::api::{Result, TheseusSerializableError};
use async_zip::tokio::write::ZipFileWriter;
use async_zip::{Compression, ZipEntryBuilder};
use dashmap::DashMap;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use theseus::prelude::canonicalize;
use tokio::io::AsyncWriteExt;
use tokio_util::compat::FuturesAsyncWriteCompatExt;
use url::Url;

/// Saves a PNG of the launcher window and returns where it went.
///
/// Players need this most when something goes wrong and they want to show it:
/// the launcher's own error dialogs, a stuck download, a crash report. Taking
/// the picture inside the app keeps working when the window is not focused and
/// needs no OS-level permission prompt.
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn capture_window_screenshot<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> Result<String> {
    let window = app.get_webview_window("main").ok_or_else(|| {
        TheseusSerializableError::from(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            "The launcher window is not available",
        ))
    })?;

    let target_dir = app
        .path()
        .picture_dir()
        .map(|pictures| pictures.join("ChronLink"))
        .unwrap_or_else(|_| std::env::temp_dir().join("ChronLink"));

    let file_name = format!(
        "ChronLink_{}.png",
        chrono::Local::now().format("%Y%m%d_%H%M%S")
    );
    let path = target_dir.join(file_name);

    #[cfg(windows)]
    {
        let hwnd = window.hwnd().map_err(|error| {
            TheseusSerializableError::from(std::io::Error::other(
                error.to_string(),
            ))
        })?;
        let (width, height, pixels) = windows_capture::capture(hwnd)
            .ok_or_else(|| {
                TheseusSerializableError::from(std::io::Error::other(
                    "Could not read the launcher window pixels",
                ))
            })?;

        tokio::fs::create_dir_all(&target_dir).await?;
        let save_path = path.clone();
        tokio::task::spawn_blocking(move || -> Result<()> {
            let image = image::RgbaImage::from_raw(width, height, pixels)
                .ok_or_else(|| {
                    TheseusSerializableError::from(std::io::Error::other(
                        "The captured frame was not RGBA",
                    ))
                })?;
            image.save(&save_path).map_err(|error| {
                TheseusSerializableError::from(std::io::Error::other(
                    error.to_string(),
                ))
            })?;
            Ok(())
        })
        .await
        .map_err(|error| {
            TheseusSerializableError::from(std::io::Error::other(
                error.to_string(),
            ))
        })??;

        Ok(path.to_string_lossy().into_owned())
    }

    #[cfg(not(windows))]
    {
        let _ = (&window, &target_dir, &path);
        Err(TheseusSerializableError::from(std::io::Error::other(
            "Screenshots are only implemented for Windows",
        )))
    }
}

#[cfg(windows)]
mod windows_capture {
    use std::ffi::c_void;
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, CreateCompatibleBitmap,
        CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC,
        GetDIBits, HGDIOBJ, ReleaseDC, SRCCOPY, SelectObject,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetWindowRect;

    /// Captures the window's own rectangle as RGBA. `GetDIBits` runs on the
    /// memory DC, so the call does not depend on the window being visible
    /// enough to pass an occlusion test, and `biHeight` is negative so rows
    /// come back top-down.
    pub(super) fn capture(hwnd: HWND) -> Option<(u32, u32, Vec<u8>)> {
        unsafe {
            let mut rect = RECT::default();
            GetWindowRect(hwnd, &mut rect).ok()?;
            let width = (rect.right - rect.left).max(1) as u32;
            let height = (rect.bottom - rect.top).max(1) as u32;

            let screen = GetDC(None);
            let memory = CreateCompatibleDC(Some(screen));
            let bitmap =
                CreateCompatibleBitmap(screen, width as i32, height as i32);
            let previous = SelectObject(memory, HGDIOBJ(bitmap.0));
            let blitted = BitBlt(
                memory,
                0,
                0,
                width as i32,
                height as i32,
                Some(screen),
                rect.left,
                rect.top,
                SRCCOPY,
            )
            .is_ok();

            let mut info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width as i32,
                    biHeight: -(height as i32),
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut pixels = vec![0u8; (width * height * 4) as usize];
            let rows = GetDIBits(
                memory,
                bitmap,
                0,
                height,
                Some(pixels.as_mut_ptr() as *mut c_void),
                &mut info,
                DIB_RGB_COLORS,
            );

            SelectObject(memory, previous);
            let _ = DeleteObject(HGDIOBJ(bitmap.0));
            let _ = DeleteDC(memory);
            ReleaseDC(None, screen);

            if !blitted || rows == 0 {
                return None;
            }
            // GDI hands back BGRA; `image` wants RGBA.
            for pixel in pixels.chunks_exact_mut(4) {
                pixel.swap(0, 2);
            }
            Some((width, height, pixels))
        }
    }
}

pub fn init<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("utils")
        .invoke_handler(tauri::generate_handler![
            get_os,
            is_network_metered,
            should_disable_mouseover,
            highlight_in_folder,
            open_path,
            show_launcher_logs_folder,
            export_error_logs,
            export_launcher_logs,
            show_app_db_backups_folder,
            progress_bars_list,
            get_opening_command,
            get_minecraft_news,
            world_explorer_probe,
            world_explorer_install,
            world_explorer_open,
            capture_window_screenshot
        ])
        .build()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(clippy::enum_variant_names)]
pub enum OS {
    Windows,
    Linux,
    MacOS,
}

/// Gets OS
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn get_os() -> OS {
    #[cfg(target_os = "windows")]
    let os = OS::Windows;
    #[cfg(target_os = "linux")]
    let os = OS::Linux;
    #[cfg(target_os = "macos")]
    let os = OS::MacOS;
    os
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn is_network_metered() -> Result<bool> {
    Ok(theseus::prelude::is_network_metered().await?)
}

// Lists active progress bars
// Create a new HashMap with the same keys
// Values provided should not be used directly, as they are not guaranteed to be up-to-date
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn progress_bars_list()
-> Result<DashMap<uuid::Uuid, theseus::LoadingBar>> {
    let res = theseus::EventState::list_progress_bars().await?;
    Ok(res)
}

// disables mouseover and fixes a random crash error only fixed by recent versions of macos
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn should_disable_mouseover() -> bool {
    if cfg!(target_os = "macos") {
        // We try to match version to 12.2 or higher. If unrecognizable to pattern or lower, we default to the css with disabled mouseover for safety
        if let tauri_plugin_os::Version::Semantic(major, minor, _) =
            tauri_plugin_os::version()
            && major >= 12
            && minor >= 3
        {
            // Mac os version is 12.3 or higher, we allow mouseover
            return false;
        }
        true
    } else {
        // Not macos, we allow mouseover
        false
    }
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn highlight_in_folder<R: Runtime>(
    app: tauri::AppHandle<R>,
    path: PathBuf,
) {
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(e) = app.opener().reveal_item_in_dir(path) {
            tracing::error!("Failed to highlight file in folder: {}", e);
        }
    })
    .await
    .ok();
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn open_path<R: Runtime>(app: tauri::AppHandle<R>, path: PathBuf) {
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(e) =
            app.opener().open_path(path.to_string_lossy(), None::<&str>)
        {
            tracing::error!("Failed to open path: {}", e);
        }
    })
    .await
    .ok();
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn show_launcher_logs_folder<R: Runtime>(app: tauri::AppHandle<R>) {
    if let Some(d) = DirectoryInfo::global_handle_if_ready() {
        let path = d.launcher_logs_dir().unwrap_or_default();
        // failure to get folder just opens filesystem
        // (ie: if in debug mode only and launcher_logs never created)
        open_path(app, path).await;
    }
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn export_error_logs(
    output_path: PathBuf,
    error_message: String,
) -> Result<()> {
    let archive = tokio::fs::File::create(&output_path).await?;
    let mut writer = ZipFileWriter::with_tokio(archive);
    let report = format!(
        "竹络 ChronLink error report\nExported at: {}\n\nError:\n{}\n",
        chrono::Local::now().to_rfc3339(),
        error_message
    );

    write_zip_entry(&mut writer, "error.txt", report.as_bytes()).await?;

    if let Some(directories) = DirectoryInfo::global_handle_if_ready()
        && let Some(logs_dir) = directories.launcher_logs_dir()
        && tokio::fs::try_exists(&logs_dir).await?
    {
        let mut entries = tokio::fs::read_dir(&logs_dir).await?;
        while let Some(entry) = entries.next_entry().await? {
            if !entry.file_type().await?.is_file() {
                continue;
            }

            let file_name = entry.file_name().to_string_lossy().to_string();
            // Scratch files from an interrupted log rewrite are not logs.
            if file_name.ends_with(".log.pruning") {
                continue;
            }
            write_zip_file(
                &mut writer,
                &format!("launcher_logs/{file_name}"),
                &entry.path(),
            )
            .await?;
        }
    }

    // 陶瓦把真正的失败原因写在自己的 application.log 里，只在 stdout 里留下
    // 一行路径。没有这份日志，多人游戏出问题时报告只有一串状态变化，看不出
    // 是信令连不上还是房号失效。
    if let Some(log_path) = terracotta_log_path(&error_message)
        && tokio::fs::try_exists(&log_path).await.unwrap_or(false)
    {
        write_zip_file(&mut writer, "terracotta/application.log", &log_path)
            .await?;
    }

    writer.close().await.map_err(zip_error)?;
    Ok(())
}

/// 从陶瓦的标准输出里取出日志目录；Windows 路径原样带反斜杠。
pub(crate) fn terracotta_log_path(error_message: &str) -> Option<PathBuf> {
    const MARKER: &str = "Logs will be saved to ";
    let rest = error_message.split(MARKER).nth(1)?;
    let path = rest.lines().next()?.trim();
    (!path.is_empty()).then(|| PathBuf::from(path))
}

/// Time window included in a launcher log export.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LogExportRange {
    Last30Minutes,
    Last2Hours,
    All,
}

impl LogExportRange {
    fn max_age(self) -> Option<std::time::Duration> {
        match self {
            Self::Last30Minutes => {
                Some(std::time::Duration::from_secs(30 * 60))
            }
            Self::Last2Hours => {
                Some(std::time::Duration::from_secs(2 * 60 * 60))
            }
            Self::All => None,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Last30Minutes => "last 30 minutes",
            Self::Last2Hours => "last 2 hours",
            Self::All => "all sessions",
        }
    }
}

/// Lowest level included in a launcher log export.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LogExportLevel {
    All,
    Debug,
    Info,
}

impl LogExportLevel {
    fn minimum(self) -> Option<&'static str> {
        match self {
            Self::All => None,
            Self::Debug => Some("debug"),
            Self::Info => Some("info"),
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::All => "all levels",
            Self::Debug => "debug and above",
            Self::Info => "info and above",
        }
    }
}

/// Instance log tail included in an export, in bytes.
const LOG_EXPORT_INSTANCE_LOG_TAIL_BYTES: u64 = 512 * 1024;

struct LauncherLogArchive {
    writer: ZipFileWriter<tokio::fs::File>,
    temporary_path: tempfile::TempPath,
    output_path: PathBuf,
}

impl LauncherLogArchive {
    fn new(output_path: &Path) -> Result<Self> {
        let directory = output_path
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
            .unwrap_or_else(|| Path::new("."));
        let archive = tempfile::Builder::new()
            .prefix(".chronlink-log-export-")
            .tempfile_in(directory)?;
        let (file, temporary_path) = archive.into_parts();

        Ok(Self {
            writer: ZipFileWriter::with_tokio(tokio::fs::File::from_std(file)),
            temporary_path,
            output_path: output_path.to_path_buf(),
        })
    }

    async fn finish(self) -> Result<()> {
        let Self {
            writer,
            temporary_path,
            output_path,
        } = self;
        let mut archive = writer.close().await.map_err(zip_error)?.into_inner();
        archive.flush().await?;
        drop(archive);
        temporary_path
            .persist(output_path)
            .map_err(|error| error.error)?;
        Ok(())
    }
}

/// Export launcher logs (filtered by time range and level) plus optional
/// system information, the most recent instance log, and a crash analysis
/// summary and fresh network connection tests into a ZIP archive.
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn export_launcher_logs(
    output_path: PathBuf,
    range: LogExportRange,
    level: LogExportLevel,
    include_system_info: bool,
    include_instance_logs: bool,
    include_crash_analysis: bool,
    include_network_connections: bool,
) -> Result<()> {
    // Censoring needs the app state (credentials, IPs). Without it an export
    // would silently ship secrets, so fail rather than degrade.
    let state = theseus::State::get().await?;
    let mut archive = LauncherLogArchive::new(&output_path)?;
    let mut writer = &mut archive.writer;

    let (exported_logs, skipped_logs) =
        write_exported_logs(writer, range, level, &state).await?;

    let mut manifest = format!(
        "竹络 ChronLink log export\n\
         Exported at: {}\n\
         App version: {}\n\
         Time range: {}\n\
         Level filter: {}\n\
         System information: {}\n\
         Recent instance log: {}\n\
         Crash analysis: {}\n\
         Network connections: {}\n\
         Log files: {exported_logs}\n\n\
         Access tokens and Minecraft tokens are replaced with placeholders.\n\
         IP addresses are hidden in logs and preserved in network connection reports.\n",
        chrono::Local::now().to_rfc3339(),
        env!("CARGO_PKG_VERSION"),
        range.label(),
        level.label(),
        if include_system_info {
            "included"
        } else {
            "omitted"
        },
        if include_instance_logs {
            "included"
        } else {
            "omitted"
        },
        if include_crash_analysis {
            "included"
        } else {
            "omitted"
        },
        if include_network_connections {
            "included (fresh tests and current-session download diagnostics)"
        } else {
            "omitted"
        },
    );
    if !skipped_logs.is_empty() {
        manifest.push_str("\nSkipped unreadable log files:\n");
        for name in &skipped_logs {
            manifest.push_str(&format!("- {name}\n"));
        }
    }
    write_zip_entry(writer, "manifest.txt", manifest.as_bytes()).await?;

    if include_system_info {
        let environment = build_environment_report();
        let environment = censor_export_text(environment, &state).await?;
        write_zip_entry(
            writer,
            "system-information.txt",
            environment.as_bytes(),
        )
        .await?;
    }

    let recent_instance = if include_instance_logs || include_crash_analysis {
        newest_instance_log(&state).await
    } else {
        None
    };

    if include_instance_logs
        && let Some((instance_id, path)) = recent_instance.as_ref()
    {
        let tail = read_file_tail(path, LOG_EXPORT_INSTANCE_LOG_TAIL_BYTES)?;
        let tail = censor_export_text(tail, &state).await?;
        write_zip_entry(
            writer,
            &format!("minecraft/{instance_id}/latest.log"),
            tail.as_bytes(),
        )
        .await?;
    }

    if include_crash_analysis
        && let Some((instance_id, _)) = recent_instance.as_ref()
        && let Ok(analysis) = theseus::logs::analyze_crash(instance_id).await
        && (analysis.crashed || !analysis.findings.is_empty())
        && let Ok(report) = serde_json::to_vec_pretty(&analysis)
    {
        // The analysis carries raw log text and Windows event messages, so it
        // goes through the same censoring as the exported logs.
        let report = censor_export_text(
            String::from_utf8_lossy(&report).into_owned(),
            &state,
        )
        .await?;
        write_zip_entry(
            writer,
            &format!("minecraft/{instance_id}/crash-analysis.json"),
            report.as_bytes(),
        )
        .await?;
    }

    if include_network_connections {
        let report = build_network_report(|target| {
            theseus::test_network_connection(
                target,
                theseus::NetworkTestMode::Launcher,
            )
        })
        .await;
        let report = serde_json::to_string_pretty(&report)
            .map_err(theseus::Error::from)?;
        let report =
            theseus::install::censor_shared_credentials(report, &state).await?;
        write_zip_entry(writer, "network-connections.json", report.as_bytes())
            .await?;

        let downloads = theseus::export_download_diagnostics(None);
        let downloads = serde_json::to_string_pretty(&downloads)
            .map_err(theseus::Error::from)?;
        let downloads =
            theseus::install::censor_shared_credentials(downloads, &state)
                .await?;
        write_zip_entry(
            writer,
            "download-connections.json",
            downloads.as_bytes(),
        )
        .await?;
    }

    archive.finish().await
}

async fn build_network_report<F, Fut>(mut probe: F) -> serde_json::Value
where
    F: FnMut(theseus::NetworkTestTarget) -> Fut,
    Fut: std::future::Future<
            Output = theseus::Result<theseus::NetworkTestResult>,
        >,
{
    use theseus::NetworkTestTarget;

    let generated_at = chrono::Utc::now().to_rfc3339();
    let mut tests = Vec::new();
    // Keep the download sample from competing with other probes for bandwidth.
    for target in [
        NetworkTestTarget::CurseforgeApi,
        NetworkTestTarget::ModrinthApi,
        NetworkTestTarget::ModrinthCdn,
        NetworkTestTarget::MojangApi,
        NetworkTestTarget::MinecraftServices,
    ] {
        tests.push(match probe(target).await {
            Ok(result) => serde_json::json!({
                "target": target,
                "state": "done",
                "result": result,
            }),
            // Configuration errors may contain proxy credentials; retain only a safe code.
            Err(_) => serde_json::json!({
                "target": target,
                "state": "failed",
                "error": "request",
            }),
        });
    }

    serde_json::json!({
        "schema_version": 1,
        "generated_at": generated_at,
        "tests": tests,
    })
}

#[cfg(test)]
mod launcher_log_archive_tests {
    use super::*;
    use std::io::Read;

    const PREVIOUS_EXPORT: &[u8] = b"previous export";

    fn assert_destination(path: &Path, existed: bool) {
        if existed {
            assert_eq!(std::fs::read(path).unwrap(), PREVIOUS_EXPORT);
        } else {
            assert!(!path.exists());
        }
    }

    fn assert_directory_entries(directory: &Path, expected: usize) {
        assert_eq!(std::fs::read_dir(directory).unwrap().count(), expected);
    }

    #[tokio::test]
    async fn publishes_readable_zip_after_finishing() {
        for existed in [false, true] {
            let directory = tempfile::tempdir().unwrap();
            let output_path = directory.path().join("logs.zip");
            if existed {
                std::fs::write(&output_path, PREVIOUS_EXPORT).unwrap();
            }
            let mut archive = LauncherLogArchive::new(&output_path).unwrap();
            write_zip_entry(&mut archive.writer, "manifest.txt", b"complete")
                .await
                .unwrap();
            assert_destination(&output_path, existed);

            archive.finish().await.unwrap();

            let file = std::fs::File::open(&output_path).unwrap();
            let mut zip = zip::ZipArchive::new(file).unwrap();
            assert_eq!(zip.len(), 1);
            let mut contents = String::new();
            zip.by_name("manifest.txt")
                .unwrap()
                .read_to_string(&mut contents)
                .unwrap();
            assert_eq!(contents, "complete");
            assert_directory_entries(directory.path(), 1);
        }
    }

    #[tokio::test]
    async fn failures_leave_destination_untouched_and_remove_temporary_file() {
        for existed in [false, true] {
            for after_entry in [false, true] {
                let directory = tempfile::tempdir().unwrap();
                let output_path = directory.path().join("logs.zip");
                if existed {
                    std::fs::write(&output_path, PREVIOUS_EXPORT).unwrap();
                }
                let result: Result<()> = async {
                    let mut archive = LauncherLogArchive::new(&output_path)?;
                    if after_entry {
                        write_zip_entry(
                            &mut archive.writer,
                            "manifest.txt",
                            b"partial export",
                        )
                        .await?;
                    }
                    Err(std::io::Error::other("redaction failed").into())
                }
                .await;

                assert!(result.is_err());
                assert_destination(&output_path, existed);
                assert_directory_entries(
                    directory.path(),
                    usize::from(existed),
                );
            }
        }
    }

    #[tokio::test]
    async fn cancellation_after_a_write_removes_temporary_file() {
        for existed in [false, true] {
            let directory = tempfile::tempdir().unwrap();
            let output_path = directory.path().join("logs.zip");
            if existed {
                std::fs::write(&output_path, PREVIOUS_EXPORT).unwrap();
            }
            let (ready, started) = tokio::sync::oneshot::channel();
            let mut export = Box::pin(async {
                let mut archive = LauncherLogArchive::new(&output_path)?;
                write_zip_entry(
                    &mut archive.writer,
                    "manifest.txt",
                    b"partial export",
                )
                .await?;
                ready.send(()).unwrap();
                std::future::pending::<()>().await;
                archive.finish().await
            });
            tokio::select! {
                result = &mut export => panic!("export ended early: {result:?}"),
                result = started => result.unwrap(),
            }

            drop(export);

            assert_destination(&output_path, existed);
            assert_directory_entries(directory.path(), usize::from(existed));
        }
    }

    #[tokio::test]
    async fn publish_failure_removes_temporary_file() {
        let directory = tempfile::tempdir().unwrap();
        let output_path = directory.path().join("logs.zip");
        std::fs::create_dir(&output_path).unwrap();
        let previous = output_path.join("previous.txt");
        std::fs::write(&previous, PREVIOUS_EXPORT).unwrap();
        let mut archive = LauncherLogArchive::new(&output_path).unwrap();
        write_zip_entry(&mut archive.writer, "manifest.txt", b"complete")
            .await
            .unwrap();

        assert!(archive.finish().await.is_err());

        assert_eq!(std::fs::read(previous).unwrap(), PREVIOUS_EXPORT);
        assert_directory_entries(directory.path(), 1);
    }
}

#[cfg(test)]
mod network_export_tests {
    use super::*;

    #[tokio::test]
    async fn exports_fresh_results_and_continues_after_setup_failure() {
        let mut attempts = Vec::new();
        for _ in 0..2 {
            let report = build_network_report(|target| {
                attempts.push(serde_json::to_value(target).unwrap());
                async move {
                    if matches!(target, theseus::NetworkTestTarget::ModrinthApi)
                    {
                        return Err(theseus::ErrorKind::InputError(
                            "proxy https://user:secret@localhost".to_string(),
                        )
                        .as_error());
                    }
                    Ok(theseus::NetworkTestResult {
                        target,
                        mode: theseus::NetworkTestMode::Launcher,
                        tested_at: "2026-10-19T00:00:00Z".to_string(),
                        launcher_version: "test".to_string(),
                        platform: "test".to_string(),
                        url: "https://example.com".to_string(),
                        proxy_mode: "none".to_string(),
                        dns_mode: "system".to_string(),
                        tls_verification: true,
                        resolved_ips: vec!["192.0.2.1".to_string()],
                        dns_ms: 1,
                        dns_error: None,
                        peer_ip: Some("192.0.2.1".to_string()),
                        status: Some(200),
                        response_ms: Some(2),
                        total_ms: 3,
                        http_version: Some("HTTP/2.0".to_string()),
                        server: None,
                        served_by: None,
                        cache: None,
                        bytes_received: 0,
                        sample_ms: None,
                        sample_mib_per_second: None,
                        error: None,
                    })
                }
            })
            .await;

            assert_eq!(report["schema_version"], 1);
            assert_eq!(report["tests"].as_array().unwrap().len(), 5);
            assert_eq!(report["tests"][0]["result"]["status"], 200);
            assert_eq!(report["tests"][0]["result"]["dns_ms"], 1);
            assert_eq!(report["tests"][0]["result"]["mode"], "launcher");
            assert_eq!(report["tests"][1]["state"], "failed");
            assert_eq!(report["tests"][1]["error"], "request");
            assert_eq!(report["tests"][4]["state"], "done");
            assert!(!report.to_string().contains("secret"));
        }
        assert_eq!(
            attempts,
            [
                "curseforge_api",
                "modrinth_api",
                "modrinth_cdn",
                "mojang_api",
                "minecraft_services",
            ]
            .repeat(2)
            .into_iter()
            .map(serde_json::Value::from)
            .collect::<Vec<_>>()
        );
    }
}

/// Writes the matching launcher logs and reports how many were written plus
/// the names of any files that could not be read.
async fn write_exported_logs(
    writer: &mut ZipFileWriter<tokio::fs::File>,
    range: LogExportRange,
    level: LogExportLevel,
    state: &theseus::State,
) -> Result<(usize, Vec<String>)> {
    let Some(directories) = DirectoryInfo::global_handle_if_ready() else {
        return Ok((0, Vec::new()));
    };
    let Some(logs_dir) = directories.launcher_logs_dir() else {
        return Ok((0, Vec::new()));
    };
    if !tokio::fs::try_exists(&logs_dir).await? {
        return Ok((0, Vec::new()));
    }

    let mut entries = tokio::fs::read_dir(&logs_dir).await?;
    let mut paths = Vec::new();
    while let Some(entry) = entries.next_entry().await? {
        let path = entry.path();
        let is_session_log =
            path.file_name().and_then(|name| name.to_str()).is_some_and(
                |name| name.starts_with("session_") && name.ends_with(".log"),
            );
        if is_session_log && entry.file_type().await?.is_file() {
            paths.push(path);
        }
    }
    paths.sort();

    let mut exported = 0;
    let mut skipped = Vec::new();
    for path in paths {
        let file_name = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| "session.log".to_string());

        // A single unreadable file must not lose the whole report.
        let Ok(contents) = tokio::fs::read(&path).await else {
            skipped.push(file_name);
            continue;
        };
        let filtered = theseus::filter_log_contents(
            &contents,
            range.max_age(),
            level.minimum(),
        );
        let text = String::from_utf8_lossy(&filtered).into_owned();
        let censored = censor_export_text(text, state).await?;
        write_zip_entry(
            writer,
            &format!("launcher_logs/{file_name}"),
            censored.as_bytes(),
        )
        .await?;
        exported += 1;
    }

    Ok((exported, skipped))
}

/// Replaces credentials and IP addresses with placeholders. Censoring failures
/// propagate so an export never ships unredacted content.
async fn censor_export_text(
    text: String,
    state: &theseus::State,
) -> Result<String> {
    Ok(theseus::install::censor_shared_text(text, state).await?)
}

fn build_environment_report() -> String {
    format!(
        "竹络 ChronLink environment\n\
         App version: {}\n\
         Operating system: {}\n\
         Architecture: {}\n",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        std::env::consts::ARCH,
    )
}

/// The instance whose log was written most recently, if any.
async fn newest_instance_log(
    state: &theseus::State,
) -> Option<(String, PathBuf)> {
    let instances_dir = state.directories.instances_dir();
    let mut entries = tokio::fs::read_dir(&instances_dir).await.ok()?;
    let mut newest: Option<(std::time::SystemTime, String, PathBuf)> = None;

    while let Some(entry) = entries.next_entry().await.ok()? {
        if !entry.file_type().await.ok()?.is_dir() {
            continue;
        }
        let log_path = entry.path().join("logs").join("latest.log");
        let Ok(metadata) = tokio::fs::metadata(&log_path).await else {
            continue;
        };
        let Ok(modified) = metadata.modified() else {
            continue;
        };
        let is_newer = newest
            .as_ref()
            .is_none_or(|(newest_modified, ..)| modified > *newest_modified);
        if is_newer {
            let id = entry.file_name().to_string_lossy().into_owned();
            newest = Some((modified, id, log_path));
        }
    }

    newest.map(|(_, id, path)| (id, path))
}

fn read_file_tail(path: &Path, max_bytes: u64) -> Result<String> {
    use std::io::{Read, Seek, SeekFrom};

    let mut file = std::fs::File::open(path)?;
    let length = file.metadata()?.len();
    if length > max_bytes {
        file.seek(SeekFrom::Start(length - max_bytes))?;
    }

    let mut contents = Vec::new();
    file.read_to_end(&mut contents)?;
    Ok(String::from_utf8_lossy(&contents).into_owned())
}

async fn write_zip_file(
    writer: &mut ZipFileWriter<tokio::fs::File>,
    filename: &str,
    path: &Path,
) -> Result<()> {
    let mut stream = writer
        .write_entry_stream(
            ZipEntryBuilder::new(
                filename.to_string().into(),
                Compression::Deflate,
            )
            .build(),
        )
        .await
        .map_err(zip_error)?
        .compat_write();
    let mut source = tokio::fs::File::open(path).await?;
    tokio::io::copy(&mut source, &mut stream).await?;
    stream.into_inner().close().await.map_err(zip_error)?;
    Ok(())
}

pub(crate) async fn write_zip_entry(
    writer: &mut ZipFileWriter<tokio::fs::File>,
    filename: &str,
    contents: &[u8],
) -> Result<()> {
    writer
        .write_entry_whole(
            ZipEntryBuilder::new(
                filename.to_string().into(),
                Compression::Deflate,
            ),
            contents,
        )
        .await
        .map_err(zip_error)?;
    Ok(())
}

pub(crate) fn zip_error(
    error: async_zip::error::ZipError,
) -> TheseusSerializableError {
    theseus::Error::from(theseus::ErrorKind::OtherError(format!(
        "Failed to create ZIP archive: {error}"
    )))
    .into()
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn show_app_db_backups_folder<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> Result<()> {
    let path = app_db_backup_dir()?;
    tokio::fs::create_dir_all(&path).await?;
    open_path(app, path).await;
    Ok(())
}

// Get opening command
// For example, if a user clicks on an .mrpack to open the app.
// This should be called once and only when the app is done booting up and ready to receive a command
// Returns a Command struct- see events.js
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
#[cfg(target_os = "macos")]
pub async fn get_opening_command(
    state: tauri::State<'_, crate::macos::deep_link::InitialPayload>,
) -> Result<Option<CommandPayload>> {
    let payload = state.payload.lock().await;
    let cmd_arg = std::env::args_os()
        .nth(1)
        .map(|path| path.to_string_lossy().to_string());

    return if let Some(payload) = payload.as_ref() {
        tracing::info!("opening command {}", command_log_label(payload));

        Ok(Some(handler::parse_command(payload).await?))
    } else if let Some(cmd_arg) = cmd_arg {
        tracing::info!("opening command received");

        Ok(Some(handler::parse_command(&cmd_arg).await?))
    } else {
        Ok(None)
    };
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
#[cfg(not(target_os = "macos"))]
pub async fn get_opening_command() -> Result<Option<CommandPayload>> {
    // Tauri is not CLI, we use arguments as path to file to call
    let cmd_arg = std::env::args_os().nth(1);

    tracing::info!("opening command received");

    let cmd_arg = cmd_arg.map(|path| path.to_string_lossy().to_string());
    if let Some(cmd) = cmd_arg {
        tracing::debug!("Opening command: {}", command_log_label(&cmd));
        return Ok(Some(handler::parse_command(&cmd).await?));
    }
    Ok(None)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn get_minecraft_news(
    limit: Option<usize>,
) -> Result<Vec<theseus::minecraft_news::MinecraftNewsItem>> {
    Ok(
        theseus::minecraft_news::get_minecraft_news(limit.unwrap_or(12))
            .await?,
    )
}

pub(crate) fn command_log_label(command: &str) -> &str {
    if theseus::third_party_accounts::is_callback_candidate(command)
        || serde_json::from_str::<Vec<String>>(command).is_ok_and(|commands| {
            commands.iter().any(|command| {
                theseus::third_party_accounts::is_callback_candidate(command)
            })
        })
    {
        "[OAuth callback]"
    } else {
        command
    }
}

// Both protocol callbacks and file-opening commands arrive through this path.
pub async fn handle_command(command: String) -> Result<()> {
    let mut first_error = None;
    for command in command_strings(command) {
        tracing::info!("handle command: {}", command_log_label(&command));
        if let Err(error) =
            theseus::handler::parse_and_emit_command(&command).await
        {
            first_error.get_or_insert(error);
        }
    }
    if let Some(error) = first_error {
        return Err(error.into());
    }
    Ok(())
}

pub(crate) fn command_strings(command: String) -> Vec<String> {
    serde_json::from_str::<Vec<String>>(&command)
        .unwrap_or_else(|_| vec![command])
}

#[cfg(test)]
mod command_tests {
    use super::*;

    #[test]
    fn opening_events_preserve_every_command_in_order() {
        assert_eq!(
            command_strings("chronlink://browse/mod".into()),
            ["chronlink://browse/mod"]
        );
        assert_eq!(
            command_strings(
                r#"["chronlink://browse/mod","example.mrpack"]"#.into()
            ),
            ["chronlink://browse/mod", "example.mrpack"]
        );
        assert!(command_strings("[]".into()).is_empty());
    }
}

// Remove when (and if) https://github.com/tauri-apps/tauri/issues/12022 is implemented
pub(crate) fn tauri_convert_file_src(path: &Path) -> Result<Url> {
    #[cfg(any(windows, target_os = "android"))]
    const BASE: &str = "http://asset.localhost/";
    #[cfg(not(any(windows, target_os = "android")))]
    const BASE: &str = "asset://localhost/";

    macro_rules! theseus_try {
        ($test:expr) => {
            match $test {
                Ok(val) => val,
                Err(e) => {
                    return Err(TheseusSerializableError::Theseus(e.into()))
                }
            }
        };
    }

    let path = theseus_try!(canonicalize(path));
    let path = path.to_string_lossy();
    let encoded = urlencoding::encode(&path);

    Ok(theseus_try!(Url::parse(&format!("{BASE}{encoded}"))))
}

// ---------------------------------------------------------------------------
// MC World Explorer (external world viewer) integration
// ---------------------------------------------------------------------------

fn world_explorer_exe_matches(path: &Path) -> bool {
    let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
        return false;
    };
    let stem = stem.to_lowercase();
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
        && ((stem.contains("world") && stem.contains("explorer"))
            || stem == "mcwe")
}

fn world_explorer_scan_dir(dir: &Path, depth: u8) -> Option<PathBuf> {
    if depth == 0 {
        return None;
    }
    let entries = std::fs::read_dir(dir).ok()?;
    let mut nested = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if world_explorer_exe_matches(&path) {
                return Some(path);
            }
        } else if path.is_dir() {
            nested.push(path);
        }
    }
    for dir in nested {
        if let Some(found) = world_explorer_scan_dir(&dir, depth - 1) {
            return Some(found);
        }
    }
    None
}

fn world_explorer_lookup_dir(dir: &Path) -> Option<PathBuf> {
    if dir.is_file() {
        return world_explorer_exe_matches(dir).then_some(dir.to_path_buf());
    }
    if !dir.is_dir() {
        return None;
    }
    world_explorer_scan_dir(dir, 3)
}

fn world_explorer_candidates(hint: Option<&str>) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(hint) = hint {
        let trimmed = hint.trim();
        if !trimmed.is_empty() {
            candidates.push(PathBuf::from(trimmed));
        }
    }
    if let Ok(from_env) = std::env::var("MC_WORLD_EXPLORER_PATH") {
        if !from_env.trim().is_empty() {
            candidates.push(PathBuf::from(from_env));
        }
    }
    // Copies shipped inside the launcher directory take precedence over the
    // machine-wide installs below.
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("tools").join("ChronLink-World-Explorer"));
            candidates.push(dir.join("tools").join("MC-World-Explorer"));
            candidates.push(dir.join("ChronLink-World-Explorer"));
            candidates.push(dir.join("MC-World-Explorer"));
        }
    }

    #[cfg(target_os = "windows")]
    {
        let roots = [
            "LOCALAPPDATA",
            "APPDATA",
            "USERPROFILE",
            "ProgramFiles",
            "ProgramFiles(x86)",
        ];
        for env in roots {
            let Ok(base) = std::env::var(env) else {
                continue;
            };
            if base.trim().is_empty() {
                continue;
            }
            let base = PathBuf::from(base);
            for name in [
                "MC World Explorer",
                "MC-World-Explorer",
                "mc-world-explorer",
                "MCWorldExplorer",
            ] {
                candidates.push(base.join(name));
            }
            if env == "LOCALAPPDATA" {
                for name in [
                    "MC World Explorer",
                    "MC-World-Explorer",
                    "mc-world-explorer",
                ] {
                    candidates.push(base.join("Programs").join(name));
                }
            }
            if env == "USERPROFILE" {
                for sub in ["Downloads", "Desktop", "Documents"] {
                    let sub = base.join(sub);
                    let Ok(entries) = std::fs::read_dir(&sub) else {
                        continue;
                    };
                    for entry in entries.flatten() {
                        let name =
                            entry.file_name().to_string_lossy().to_lowercase();
                        if name.contains("mc-world-explorer")
                            || name.contains("world explorer")
                        {
                            candidates.push(entry.path());
                        }
                    }
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        let home = std::env::var("HOME").unwrap_or_default();
        if !home.is_empty() {
            for sub in [
                "Downloads",
                "Desktop",
                "Documents",
                ".local/bin",
                ".local/share",
            ] {
                candidates.push(PathBuf::from(&home).join(sub));
            }
        }
        candidates.push(PathBuf::from("/opt/mc-world-explorer"));
        candidates.push(PathBuf::from("/usr/local/bin/mc-world-explorer"));
    }

    candidates
}

fn world_explorer_locate(hint: Option<&str>) -> Option<PathBuf> {
    world_explorer_candidates(hint)
        .iter()
        .find_map(|candidate| world_explorer_lookup_dir(candidate))
}

fn world_explorer_settings_path(executable: &Path) -> PathBuf {
    let root = executable
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_default();
    // The portable build keeps its data under `<root>/config`; some layouts use
    // `<root>/app/config` (bundled JRE layout).
    let nested = root.join("app").join("config").join("settings.properties");
    if nested.exists() {
        return nested;
    }
    root.join("config").join("settings.properties")
}

fn world_explorer_escape(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len());
    if value.starts_with(' ') {
        escaped.push('\\');
    }
    for ch in value.chars() {
        match ch {
            '\\' => escaped.push_str("\\\\"),
            '\n' => escaped.push_str("\\n"),
            '\r' => escaped.push_str("\\r"),
            _ => escaped.push(ch),
        }
    }
    escaped
}

/// Point MC World Explorer's saves root at `saves_dir` when the user has not
/// configured one yet. Returns false when the editor keeps its own root.
fn world_explorer_apply_saves_root(
    executable: &Path,
    saves_dir: &Path,
) -> bool {
    let settings = world_explorer_settings_path(executable);
    let target = saves_dir.to_string_lossy().to_string();
    let existing = std::fs::read_to_string(&settings).ok();
    let current = existing.as_ref().and_then(|text| {
        text.lines()
            .find_map(|line| {
                line.strip_prefix("custom_saves_path=").map(str::trim)
            })
            .map(world_explorer_unescape)
            .filter(|value| !value.is_empty())
    });
    if let Some(current) = current {
        return current == target;
    }

    let mut updated = existing.unwrap_or_else(|| {
        "first_run_completed=false\ncheck_updates_on_startup=true\n".to_string()
    });
    if let Some(position) = updated
        .lines()
        .position(|line| line.starts_with("custom_saves_path="))
    {
        let mut lines: Vec<String> =
            updated.lines().map(str::to_string).collect();
        lines[position] =
            format!("custom_saves_path={}", world_explorer_escape(&target));
        updated = lines.join("\n");
        updated.push('\n');
    } else {
        if !updated.ends_with('\n') {
            updated.push('\n');
        }
        updated.push_str(&format!(
            "custom_saves_path={}\n",
            world_explorer_escape(&target)
        ));
    }

    if let Some(parent) = settings.parent() {
        if std::fs::create_dir_all(parent).is_err() {
            return false;
        }
    }
    std::fs::write(&settings, updated).is_ok()
}

fn world_explorer_unescape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut chars = value.chars();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            match chars.next() {
                Some('\\') => out.push('\\'),
                Some('n') => out.push('\n'),
                Some('r') => out.push('\r'),
                Some(other) => out.push(other),
                None => {}
            }
        } else {
            out.push(ch);
        }
    }
    out
}

const WORLD_EXPLORER_ARCHIVE_SHA256: &str =
    "51b22e29598b136110f893146a1bd1f54e30d3626e6723fb396d49e98190eb77";

fn world_explorer_local_dir<R: Runtime>(
    app: &tauri::AppHandle<R>,
) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join("tools").join("ChronLink-World-Explorer"))
}

fn world_explorer_locate_for<R: Runtime>(
    app: &tauri::AppHandle<R>,
    hint: Option<&str>,
) -> Option<PathBuf> {
    if let Some(dir) = world_explorer_local_dir(app) {
        if let Some(found) = world_explorer_lookup_dir(&dir) {
            return Some(found);
        }
    }
    world_explorer_locate(hint)
}

/// Return the detected MC World Explorer executable path, if any.
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub fn world_explorer_probe<R: Runtime>(
    app: tauri::AppHandle<R>,
    hint: Option<String>,
) -> Option<String> {
    world_explorer_locate_for(&app, hint.as_deref())
        .map(|path| path.to_string_lossy().to_string())
}

/// Extract the downloaded MC World Explorer archive into the launcher data
/// directory and return the executable path inside it.
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn world_explorer_install<R: Runtime>(
    app: tauri::AppHandle<R>,
    archive_path: PathBuf,
) -> Option<String> {
    let target = world_explorer_local_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = std::fs::read(&archive_path).ok()?;
        let digest = format!("{:x}", Sha256::digest(&bytes));
        if digest != WORLD_EXPLORER_ARCHIVE_SHA256 {
            tracing::error!(
                "MC World Explorer archive checksum mismatch: {}",
                digest
            );
            return None;
        }
        let mut cursor = std::io::Cursor::new(&bytes);
        let mut archive = zip::ZipArchive::new(&mut cursor).ok()?;
        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).ok()?;
            let Some(relative) = entry.enclosed_name() else {
                continue;
            };
            let output = target.join(relative);
            if entry.is_dir() {
                std::fs::create_dir_all(&output).ok()?;
                continue;
            }
            if let Some(parent) = output.parent() {
                std::fs::create_dir_all(parent).ok()?;
            }
            let mut created = std::fs::File::create(&output).ok()?;
            let mut entry_bytes = Vec::new();
            entry.read_to_end(&mut entry_bytes).ok()?;
            std::io::Write::write_all(&mut created, &entry_bytes).ok()?;
        }
        world_explorer_lookup_dir(&target)
            .map(|path| path.to_string_lossy().to_string())
    })
    .await
    .ok()
    .flatten()
}

/// Launch MC World Explorer with `saves_dir` as its saves root.
/// `Some(true)` = launched and the saves root was aligned, `Some(false)` =
/// launched but the editor keeps its own saves root, `None` = not installed.
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn world_explorer_open<R: Runtime>(
    app: tauri::AppHandle<R>,
    saves_dir: PathBuf,
    executable: Option<PathBuf>,
) -> Option<bool> {
    let fallback = world_explorer_locate_for(&app, None);
    tauri::async_runtime::spawn_blocking(move || {
        let executable =
            match executable.filter(|path| path.is_file()).or(fallback) {
                Some(executable) => executable,
                None => return None,
            };
        let aligned = saves_dir.is_dir()
            && world_explorer_apply_saves_root(&executable, &saves_dir);
        let mut command = std::process::Command::new(&executable);
        if let Some(parent) = executable.parent() {
            command.current_dir(parent);
        }
        match command.spawn() {
            Ok(_) => Some(aligned),
            Err(error) => {
                tracing::error!(
                    "Failed to launch MC World Explorer: {}",
                    error
                );
                None
            }
        }
    })
    .await
    .ok()
    .flatten()
}
