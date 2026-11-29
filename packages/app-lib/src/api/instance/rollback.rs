//! Launch rollback points.
//!
//! Every launch takes a cheap picture of what actually shapes the game: the
//! `config` directory, `options.txt`, and the list of mod files with their
//! fingerprints. When a launch goes badly, the player can put the configuration
//! back and move mods that were added afterwards into quarantine, which is the
//! difference between "crash again" and "back to the state that worked".

use crate::state::State;
use async_walkdir::WalkDir;
use futures::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const ROLLBACK_DIR: &str = ".chronlink/rollback";
const QUARANTINE_DIR: &str = ".chronlink/rollback/quarantine";
const MAX_SNAPSHOTS: usize = 5;
const SNAPSHOT_FILE: &str = "snapshot.json";
/// A config directory larger than this is not a configuration any more; the
/// snapshot skips it rather than duplicating a player's whole asset library.
const MAX_CONFIG_BYTES: u64 = 256 * 1024 * 1024;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ModEntry {
    pub name: String,
    pub size: u64,
    pub modified_ms: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LaunchSnapshot {
    pub id: String,
    pub created_at: i64,
    pub game_version: String,
    pub config_files: u32,
    pub config_bytes: u64,
    pub mods: u32,
    pub mod_bytes: u64,
    /// Fingerprint of the state that was captured; identical launches reuse it.
    #[serde(default)]
    pub fingerprint: String,
    /// Set when the returned snapshot already existed and nothing was written.
    #[serde(default)]
    pub reused: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RestoreReport {
    pub snapshot: LaunchSnapshot,
    pub restored_config_files: u32,
    /// Mod files that were not in the snapshot and were moved aside.
    pub quarantined_mods: Vec<String>,
    /// Mod files the snapshot expects but the instance no longer has.
    pub missing_mods: Vec<String>,
    pub quarantine_dir: String,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

async fn instance_game_dir(
    instance_id: &str,
) -> crate::Result<(PathBuf, String)> {
    let state = State::get().await?;
    let context =
        crate::state::instances::commands::get_instance_launch_context(
            instance_id,
            &state.pool,
        )
        .await?
        .ok_or_else(|| {
            crate::ErrorKind::OtherError(format!(
                "Tried to snapshot a nonexistent instance {instance_id}"
            ))
            .as_error()
        })?;
    let path = state.directories.instance_game_dir(&context.instance);
    Ok((path, context.applied_content_set.game_version.clone()))
}

async fn mods_manifest(game_dir: &Path) -> Vec<ModEntry> {
    let mods_dir = game_dir.join("mods");
    let mut entries = Vec::new();
    let mut walker = WalkDir::new(&mods_dir);
    while let Some(entry) = walker.next().await {
        let Ok(entry) = entry else { continue };
        if entry.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        let Ok(file_type) = entry.file_type().await else {
            continue;
        };
        if !file_type.is_file() {
            continue;
        }
        let Ok(metadata) = tokio::fs::metadata(entry.path()).await else {
            continue;
        };
        let modified_ms = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as i64)
            .unwrap_or(0);
        entries.push(ModEntry {
            name: entry
                .path()
                .strip_prefix(&mods_dir)
                .unwrap_or(&entry.path())
                .to_string_lossy()
                .replace('\\', "/"),
            size: metadata.len(),
            modified_ms,
        });
    }
    entries.sort_by(|left, right| left.name.cmp(&right.name));
    entries
}

async fn config_manifest(game_dir: &Path) -> (u32, u64) {
    let config_dir = game_dir.join("config");
    let mut files = 0_u32;
    let mut bytes = 0_u64;
    let mut walker = WalkDir::new(&config_dir);
    while let Some(entry) = walker.next().await {
        let Ok(entry) = entry else { continue };
        let Ok(file_type) = entry.file_type().await else {
            continue;
        };
        if !file_type.is_file() {
            continue;
        }
        let Ok(metadata) = tokio::fs::metadata(entry.path()).await else {
            continue;
        };
        files += 1;
        bytes += metadata.len();
    }
    (files, bytes)
}

fn fingerprint(
    mods: &[ModEntry],
    config_files: u32,
    config_bytes: u64,
) -> String {
    let mut hasher = DefaultHasher::new();
    for entry in mods {
        entry.name.hash(&mut hasher);
        entry.size.hash(&mut hasher);
        entry.modified_ms.hash(&mut hasher);
    }
    config_files.hash(&mut hasher);
    config_bytes.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

async fn read_snapshot(dir: &Path) -> Option<LaunchSnapshot> {
    let bytes = tokio::fs::read(dir.join(SNAPSHOT_FILE)).await.ok()?;
    serde_json::from_slice::<LaunchSnapshot>(&bytes).ok()
}

/// Copies a directory tree, creating the destination. Symbolic links are
/// followed as files so a linked config still lands inside the snapshot.
async fn copy_tree(
    source: &Path,
    destination: &Path,
) -> crate::Result<(u32, u64)> {
    let mut files = 0_u32;
    let mut bytes = 0_u64;
    tokio::fs::create_dir_all(destination).await?;
    let mut walker = WalkDir::new(source);
    while let Some(entry) = walker.next().await {
        let Ok(entry) = entry else { continue };
        let relative = entry
            .path()
            .strip_prefix(source)
            .unwrap_or(&entry.path())
            .to_path_buf();
        if relative.as_os_str().is_empty() {
            continue;
        }
        let target = destination.join(&relative);
        let Ok(file_type) = entry.file_type().await else {
            continue;
        };
        if file_type.is_dir() {
            tokio::fs::create_dir_all(&target).await?;
            continue;
        }
        if !file_type.is_file() {
            continue;
        }
        let Ok(metadata) = tokio::fs::metadata(entry.path()).await else {
            continue;
        };
        if bytes + metadata.len() > MAX_CONFIG_BYTES {
            continue;
        }
        if let Some(parent) = target.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        tokio::fs::copy(entry.path(), &target).await?;
        files += 1;
        bytes += metadata.len();
    }
    Ok((files, bytes))
}

async fn remove_tree(path: &Path) -> crate::Result<()> {
    if !tokio::fs::try_exists(path).await.unwrap_or(false) {
        return Ok(());
    }
    let mut walker = WalkDir::new(path);
    let mut directories = Vec::new();
    while let Some(entry) = walker.next().await {
        let Ok(entry) = entry else { continue };
        let Ok(file_type) = entry.file_type().await else {
            continue;
        };
        if file_type.is_dir() {
            directories.push(entry.path().to_path_buf());
        } else {
            let _ = tokio::fs::remove_file(entry.path()).await;
        }
    }
    for directory in directories.into_iter().rev() {
        let _ = tokio::fs::remove_dir(&directory).await;
    }
    let _ = tokio::fs::remove_dir(path).await;
    Ok(())
}

/// Takes (or reuses) a rollback point right before the instance launches.
pub async fn create_launch_snapshot(
    instance_id: &str,
) -> crate::Result<LaunchSnapshot> {
    let (game_dir, game_version) = instance_game_dir(instance_id).await?;
    let root = game_dir.join(ROLLBACK_DIR);
    tokio::fs::create_dir_all(&root).await?;

    let mods = mods_manifest(&game_dir).await;
    let (config_files, config_bytes) = config_manifest(&game_dir).await;
    let print = fingerprint(&mods, config_files, config_bytes);

    // An unchanged instance keeps its existing point; repeated launches in a
    // session must not fill the disk with identical copies.
    let existing = list_snapshots_in(&root).await;
    if let Some(latest) = existing.first()
        && latest.fingerprint == print
    {
        let mut snapshot = latest.clone();
        snapshot.reused = true;
        return Ok(snapshot);
    }

    let created_at = now_ms();
    let id = format!("{created_at}");
    let directory = root.join(&id);
    tokio::fs::create_dir_all(&directory).await?;

    let (copied_files, copied_bytes) =
        copy_tree(&game_dir.join("config"), &directory.join("config")).await?;
    let options = game_dir.join("options.txt");
    if tokio::fs::try_exists(&options).await.unwrap_or(false) {
        let _ = tokio::fs::copy(&options, directory.join("options.txt")).await;
    }

    let mod_bytes: u64 = mods.iter().map(|entry| entry.size).sum();
    let snapshot = LaunchSnapshot {
        id,
        created_at,
        game_version,
        config_files: copied_files,
        config_bytes: copied_bytes,
        mods: mods.len() as u32,
        mod_bytes,
        fingerprint: print,
        reused: false,
    };
    tokio::fs::write(
        directory.join(SNAPSHOT_FILE),
        serde_json::to_vec_pretty(&snapshot)?,
    )
    .await?;
    tokio::fs::write(
        directory.join("mods.json"),
        serde_json::to_vec_pretty(&mods)?,
    )
    .await?;

    prune(&root).await;
    Ok(snapshot)
}

async fn list_snapshots_in(root: &Path) -> Vec<LaunchSnapshot> {
    let Ok(mut entries) = tokio::fs::read_dir(root).await else {
        return Vec::new();
    };
    let mut snapshots = Vec::new();
    while let Ok(Some(entry)) = entries.next_entry().await {
        if !entry
            .file_type()
            .await
            .map(|file_type| file_type.is_dir())
            .unwrap_or(false)
        {
            continue;
        }
        if let Some(snapshot) = read_snapshot(&entry.path()).await {
            snapshots.push(snapshot);
        }
    }
    snapshots.sort_by(|left, right| right.created_at.cmp(&left.created_at));
    snapshots
}

pub async fn list_launch_snapshots(
    instance_id: &str,
) -> crate::Result<Vec<LaunchSnapshot>> {
    let (game_dir, _) = instance_game_dir(instance_id).await?;
    Ok(list_snapshots_in(&game_dir.join(ROLLBACK_DIR)).await)
}

pub async fn delete_launch_snapshot(
    instance_id: &str,
    snapshot_id: &str,
) -> crate::Result<()> {
    if !snapshot_id
        .chars()
        .all(|character| character.is_ascii_digit())
    {
        return Err(crate::ErrorKind::InputError(
            "Rollback point id is not a timestamp".to_string(),
        )
        .as_error());
    }
    let (game_dir, _) = instance_game_dir(instance_id).await?;
    let directory = game_dir.join(ROLLBACK_DIR).join(snapshot_id);
    remove_tree(&directory).await
}

async fn prune(root: &Path) {
    let snapshots = list_snapshots_in(root).await;
    for snapshot in snapshots.into_iter().skip(MAX_SNAPSHOTS) {
        remove_tree(&root.join(&snapshot.id)).await.ok();
    }
}

/// Puts the configuration back, and moves mod files added after the snapshot
/// into quarantine so the instance matches the state that last launched.
pub async fn restore_launch_snapshot(
    instance_id: &str,
    snapshot_id: &str,
) -> crate::Result<RestoreReport> {
    let (game_dir, _) = instance_game_dir(instance_id).await?;
    let directory = game_dir.join(ROLLBACK_DIR).join(snapshot_id);
    let snapshot = read_snapshot(&directory).await.ok_or_else(|| {
        crate::ErrorKind::InputError(format!(
            "Rollback point {snapshot_id} is missing"
        ))
        .as_error()
    })?;

    remove_tree(&game_dir.join("config")).await?;
    let (restored_config_files, _) =
        copy_tree(&directory.join("config"), &game_dir.join("config")).await?;
    let saved_options = directory.join("options.txt");
    if tokio::fs::try_exists(&saved_options).await.unwrap_or(false) {
        let _ =
            tokio::fs::copy(&saved_options, game_dir.join("options.txt")).await;
    }

    let saved_mods: Vec<ModEntry> =
        tokio::fs::read(directory.join("mods.json"))
            .await
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
    let current_mods = mods_manifest(&game_dir).await;

    let quarantine_dir = game_dir.join(QUARANTINE_DIR).join(snapshot_id);
    let mut quarantined_mods = Vec::new();
    for entry in &current_mods {
        if saved_mods
            .iter()
            .any(|saved| saved.name == entry.name && saved.size == entry.size)
        {
            continue;
        }
        // A file of the same name with a different size is a replaced version:
        // it belongs in quarantine too.
        let source = game_dir.join("mods").join(&entry.name);
        let target = quarantine_dir.join(&entry.name);
        if let Some(parent) = target.parent() {
            let _ = tokio::fs::create_dir_all(parent).await;
        }
        if tokio::fs::rename(&source, &target).await.is_ok() {
            quarantined_mods.push(entry.name.clone());
        }
    }
    let missing_mods = saved_mods
        .iter()
        .filter(|saved| {
            !current_mods
                .iter()
                .any(|current| current.name == saved.name)
        })
        .map(|saved| saved.name.clone())
        .collect::<Vec<_>>();

    Ok(RestoreReport {
        snapshot: LaunchSnapshot {
            reused: false,
            ..snapshot
        },
        restored_config_files,
        quarantined_mods,
        missing_mods,
        quarantine_dir: quarantine_dir.to_string_lossy().to_string(),
    })
}
