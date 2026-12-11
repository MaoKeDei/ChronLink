use std::{
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, Runtime};

use crate::api::Result;

const TOOL_DIR: &str = "MC-World-Explorer";
const ZIP_URL: &str = "https://github.com/MaoKeDei/MC-World-Explorer/releases/download/v0.8.1/MC-World-Explorer-0.8.1-windows-x64.zip";
const SHA_URL: &str = "https://github.com/MaoKeDei/MC-World-Explorer/releases/download/v0.8.1/MC-World-Explorer-0.8.1-windows-x64.zip.sha256";
const TOOL_EXE: &str = "MC World Explorer.exe";
/// 随安装包分发的离线包，相对资源目录；命中它就不再联网下载
const BUNDLED_ZIP: &str =
    "resources/mcwe/MC-World-Explorer-0.8.1-windows-x64.zip";
const BUNDLED_SHA: &str =
    "4ca31718e4479c725f53d032a2c3e2404cf9739c093d48037cfcea9f551727f6";

pub fn init<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("worldexplorer")
        .invoke_handler(tauri::generate_handler![
            worldview_status,
            worldview_open,
        ])
        .build()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldExplorerStatus {
    pub available: bool,
    pub path: Option<String>,
    pub platform: String,
    /// 世界查看器没有“直接打开某个存档”的命令行参数，只能打开工具后在存档库里选
    pub supports_world_argument: bool,
    pub can_provision: bool,
}

fn fail(msg: impl Into<String>) -> crate::api::TheseusSerializableError {
    theseus::Error::from(theseus::ErrorKind::FSError(msg.into())).into()
}

fn candidate_roots<R: Runtime>(app: &AppHandle<R>) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        roots.push(resource_dir.join("tools").join(TOOL_DIR));
        roots.push(resource_dir.join(TOOL_DIR));
    }
    if let Ok(data_dir) = app.path().app_data_dir() {
        roots.push(data_dir.join("tools").join(TOOL_DIR));
    }
    roots
}

fn resolve_launcher<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    for root in candidate_roots(app) {
        let exe = root.join(TOOL_EXE);
        if exe.is_file() {
            return Some(exe);
        }
        // 部分安装包解压后多一层同名目录
        let nested = root.join(TOOL_DIR).join(TOOL_EXE);
        if nested.is_file() {
            return Some(nested);
        }
    }
    None
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn worldview_status<R: Runtime>(
    app: AppHandle<R>,
) -> Result<WorldExplorerStatus> {
    let path = resolve_launcher(&app);
    Ok(WorldExplorerStatus {
        available: path.is_some(),
        path: path.map(|p| p.display().to_string()),
        platform: std::env::consts::OS.to_string(),
        supports_world_argument: false,
        can_provision: cfg!(target_os = "windows")
            || bundled_zip(&app).is_some(),
    })
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn worldview_open<R: Runtime>(
    app: AppHandle<R>,
    instance_id: String,
    world: Option<String>,
) -> Result<()> {
    let exe = match resolve_launcher(&app) {
        Some(exe) => exe,
        None => provision(&app).await?,
    };

    // 查看器没有“直接打开某个存档”的命令行参数，但它会读 config/settings.properties
    // 里的 custom_saves_path。把本次实例的 saves 目录写进去，打开后存档库就落在这里。
    let saves = theseus::instance::get_full_path(&instance_id)
        .await
        .map(|p| p.join("saves"))
        .ok()
        .filter(|p| p.is_dir());
    if let Some(saves) = saves {
        if let Some(parent) = exe.parent() {
            let _ = point_custom_saves(parent, &saves);
        }
    }
    let _ = world;
    launch_detached(&exe)
}

/// 只改 custom_saves_path 这一行，其余属性原样保留
fn point_custom_saves(app_root: &Path, saves: &Path) -> std::io::Result<()> {
    let config_dir = app_root.join("config");
    std::fs::create_dir_all(&config_dir)?;
    let file = config_dir.join("settings.properties");
    let existing = std::fs::read_to_string(&file).unwrap_or_default();
    let key = "custom_saves_path";
    let value = saves.to_string_lossy().replace('\\', "\\\\");
    let mut out: Vec<String> = Vec::new();
    let mut replaced = false;
    for line in existing.lines() {
        if line.trim_start().starts_with(&format!("{key}=")) {
            if !replaced {
                out.push(format!("{key}={value}"));
                replaced = true;
            }
        } else {
            out.push(line.to_string());
        }
    }
    if !replaced {
        out.push(format!("{key}={value}"));
    }
    let mut text = out.join("\n");
    if !text.ends_with('\n') {
        text.push('\n');
    }
    std::fs::write(file, text)
}

fn bundled_zip<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    let path = app.path().resource_dir().ok()?.join(BUNDLED_ZIP);
    path.is_file().then_some(path)
}

/// 优先用安装包自带的离线包，校验固定摘要后解压，全程不联网
async fn extract_bundle<R: Runtime>(
    app: &AppHandle<R>,
    zip: &Path,
) -> Result<PathBuf> {
    let dest = app
        .path()
        .app_data_dir()
        .map_err(|e| fail(format!("无法定位应用数据目录：{e}")))?
        .join("tools")
        .join(TOOL_DIR);
    if dest.join(TOOL_EXE).is_file() {
        return Ok(dest.join(TOOL_EXE));
    }
    let bytes =
        std::fs::read(zip).map_err(|e| fail(format!("读取离线包失败：{e}")))?;
    let actual = format!("{:x}", Sha256::digest(&bytes));
    if actual != BUNDLED_SHA {
        return Err(fail(format!(
            "离线包校验失败（期望 {BUNDLED_SHA}，实际 {actual}），已放弃安装"
        )));
    }
    let dest_clone = dest.clone();
    tauri::async_runtime::spawn_blocking(move || {
        extract_zip(&bytes, &dest_clone)
    })
    .await
    .map_err(|e| fail(format!("解压任务失败：{e}")))?
    .map_err(|e| fail(format!("解压世界查看器失败：{e}")))?;
    Ok(dest.join(TOOL_EXE))
}

async fn provision<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf> {
    if !cfg!(target_os = "windows") {
        return Err(fail(format!(
            "世界查看器目前只随 Windows 版分发（当前平台 {}）",
            std::env::consts::OS
        )));
    }
    if let Some(zip) = bundled_zip(app) {
        return extract_bundle(app, &zip).await;
    }
    let dest = app
        .path()
        .app_data_dir()
        .map_err(|e| fail(format!("无法定位应用数据目录：{e}")))?
        .join("tools")
        .join(TOOL_DIR);
    let exe = dest.join(TOOL_EXE);

    let client = tauri_plugin_http::reqwest::Client::builder()
        .user_agent("ChronLink-WorldExplorer")
        .build()
        .map_err(|e| fail(format!("初始化下载器失败：{e}")))?;

    let sha_text = client
        .get(SHA_URL)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| fail(format!("下载校验文件失败：{e}")))?
        .text()
        .await
        .map_err(|e| fail(format!("读取校验文件失败：{e}")))?;
    let expected = sha_text
        .split_whitespace()
        .next()
        .map(|s| s.to_ascii_lowercase())
        .ok_or_else(|| fail("校验文件格式异常"))?;

    let bytes = client
        .get(ZIP_URL)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| fail(format!("下载世界查看器失败：{e}")))?
        .bytes()
        .await
        .map_err(|e| fail(format!("读取下载内容失败：{e}")))?;

    let actual = format!("{:x}", Sha256::digest(&bytes));
    if actual != expected {
        return Err(fail(format!(
            "世界查看器校验失败（期望 {expected}，实际 {actual}），已放弃安装"
        )));
    }

    let zip_bytes = bytes.to_vec();
    let dest_clone = dest.clone();
    tauri::async_runtime::spawn_blocking(move || {
        extract_zip(&zip_bytes, &dest_clone)
    })
    .await
    .map_err(|e| fail(format!("解压任务失败：{e}")))?
    .map_err(|e| fail(format!("解压世界查看器失败：{e}")))?;

    if exe.is_file() {
        Ok(exe)
    } else {
        Err(fail(format!(
            "解压完成但没找到 {TOOL_EXE}，请检查安装包内容"
        )))
    }
}

fn extract_zip(bytes: &[u8], dest: &Path) -> std::io::Result<()> {
    use std::io::Read;
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes))
        .map_err(|e| std::io::Error::other(format!("打开压缩包失败：{e}")))?;
    std::fs::create_dir_all(dest)?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| {
            std::io::Error::other(format!("读取压缩包条目失败：{e}"))
        })?;
        // 压缩包内路径是 `MC World Explorer\xxx`，统一成 / 并去掉顶层目录
        let raw = entry
            .name()
            .map_err(|e| {
                std::io::Error::other(format!("读取压缩包条目名失败：{e}"))
            })?
            .replace('\\', "/");
        let rel = raw
            .strip_prefix("MC World Explorer/")
            .or_else(|| raw.strip_prefix("MC-World-Explorer/"))
            .unwrap_or(&raw);
        if rel.is_empty() || rel.contains("..") {
            continue;
        }
        let out = dest.join(rel);
        if entry.is_dir() {
            std::fs::create_dir_all(&out)?;
            continue;
        }
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut file = std::fs::File::create(&out)?;
        let mut buf = Vec::new();
        entry
            .read_to_end(&mut buf)
            .map_err(|e| std::io::Error::other(format!("解压条目失败：{e}")))?;
        std::io::Write::write_all(&mut file, &buf)?;
    }
    Ok(())
}

fn launch_detached(exe: &Path) -> Result<()> {
    let mut command = Command::new(exe);
    command
        .current_dir(exe.parent().unwrap_or_else(|| Path::new(".")))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP：不随启动器退出
        command.creation_flags(0x0000_0008 | 0x0000_0200);
    }
    command
        .spawn()
        .map(|_| ())
        .map_err(|e| fail(format!("启动世界查看器失败：{e}")))
}
