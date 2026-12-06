use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tauri::{AppHandle, Runtime};

use crate::api::Result;

const SECTOR: usize = 4096;
const HEADER: usize = 2 * SECTOR;
const CHUNKS_PER_REGION: usize = 32 * 32;

pub fn init<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("worldtrim")
        .invoke_handler(tauri::generate_handler![
            world_trim_list,
            world_trim_scan,
            world_trim_apply,
            world_trim_restore,
        ])
        .build()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimWorld {
    pub name: String,
    pub size_bytes: u64,
    pub chunk_count: u64,
    pub last_modified: u64,
    pub has_region: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgeBuckets {
    pub fresh_7d: u64,
    pub stale_30d: u64,
    pub stale_90d: u64,
    pub stale_1y: u64,
    pub older: u64,
    pub unknown: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionStat {
    pub region: String,
    pub chunks: u64,
    pub matched: u64,
    pub bytes: u64,
    pub matched_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimScan {
    pub world: String,
    pub world_path: String,
    pub older_than_days: f64,
    pub cutoff: u64,
    pub total_chunks: u64,
    pub matched_chunks: u64,
    pub total_bytes: u64,
    pub matched_bytes: u64,
    pub ratio: f64,
    pub risk: bool,
    pub buckets: AgeBuckets,
    pub regions: Vec<RegionStat>,
    pub region_count: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimApplyResult {
    pub backup_dir: String,
    pub backup_files: u64,
    pub regions_trimmed: u64,
    pub chunks_removed: u64,
    pub bytes_freed: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimRestoreResult {
    pub restored_files: u64,
}

#[derive(Debug, Clone)]
struct ChunkEntry {
    index: usize,
    sector: usize,
    sectors: usize,
    timestamp: u32,
}

#[derive(Debug)]
struct RegionFile {
    chunks: Vec<ChunkEntry>,
    size: u64,
}

fn fail(msg: impl Into<String>) -> crate::api::TheseusSerializableError {
    theseus::Error::from(theseus::ErrorKind::FSError(msg.into())).into()
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn parse_region_name(path: &Path) -> Option<(i32, i32)> {
    let name = path.file_name()?.to_str()?;
    let parts: Vec<&str> = name.split('.').collect();
    if parts.len() != 4 || parts[0] != "r" || parts[3] != "mca" {
        return None;
    }
    Some((parts[1].parse().ok()?, parts[2].parse().ok()?))
}

fn read_region(path: &Path) -> Result<RegionFile> {
    let data = fs::read(path)?;
    if data.len() < HEADER {
        return Err(fail(format!("region 文件过短：{}", path.display())));
    }
    let (rx, rz) = parse_region_name(path).unwrap_or((0, 0));
    let mut chunks = Vec::new();
    for i in 0..CHUNKS_PER_REGION {
        let raw = u32::from_be_bytes([
            data[i * 4],
            data[i * 4 + 1],
            data[i * 4 + 2],
            data[i * 4 + 3],
        ]);
        if raw == 0 {
            continue;
        }
        let sector = (raw >> 8) as usize;
        let sectors = (raw & 0xFF) as usize;
        if sector < 2 || sectors == 0 {
            continue;
        }
        if (sector + sectors) * SECTOR > data.len() {
            // 截断或损坏的条目，跳过
            continue;
        }
        let ts_off = SECTOR + i * 4;
        let timestamp = u32::from_be_bytes([
            data[ts_off],
            data[ts_off + 1],
            data[ts_off + 2],
            data[ts_off + 3],
        ]);
        let _ = (rx, rz);
        chunks.push(ChunkEntry {
            index: i,
            sector,
            sectors,
            timestamp,
        });
    }
    Ok(RegionFile {
        chunks,
        size: data.len() as u64,
    })
}

fn region_paths(world: &Path) -> Result<Vec<PathBuf>> {
    let dir = world.join("region");
    if !dir.is_dir() {
        return Err(fail(format!("找不到 region 目录：{}", dir.display())));
    }
    let mut out: Vec<PathBuf> = fs::read_dir(&dir)?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| parse_region_name(p).is_some())
        .collect();
    out.sort();
    Ok(out)
}

fn dir_size(path: &Path) -> u64 {
    let rd = match fs::read_dir(path) {
        Ok(rd) => rd,
        Err(_) => return 0,
    };
    rd.filter_map(|e| e.ok())
        .map(|e| match e.metadata() {
            Ok(m) if m.is_file() => m.len(),
            _ => 0,
        })
        .sum()
}

fn scan(world: &Path, older_than_days: f64) -> Result<TrimScan> {
    let cutoff_f = now_secs() as f64 - older_than_days * 86400.0;
    let cutoff = if cutoff_f < 0.0 { 0 } else { cutoff_f as u64 };
    let now = now_secs();

    let mut total_chunks = 0u64;
    let mut matched_chunks = 0u64;
    let mut total_bytes = 0u64;
    let mut matched_bytes = 0u64;
    let mut buckets = AgeBuckets {
        fresh_7d: 0,
        stale_30d: 0,
        stale_90d: 0,
        stale_1y: 0,
        older: 0,
        unknown: 0,
    };
    let mut regions = Vec::new();

    for path in region_paths(world)? {
        let rf = read_region(&path)?;
        total_bytes += rf.size;
        total_chunks += rf.chunks.len() as u64;
        let mut region_matched = 0u64;
        let mut region_matched_bytes = 0u64;
        for c in &rf.chunks {
            if c.timestamp != 0 && (c.timestamp as u64) < cutoff {
                region_matched += 1;
                region_matched_bytes += (c.sectors * SECTOR) as u64;
            }
            if c.timestamp == 0 {
                buckets.unknown += 1;
                continue;
            }
            let age = now.saturating_sub(c.timestamp as u64);
            if age < 7 * 86400 {
                buckets.fresh_7d += 1;
            } else if age < 30 * 86400 {
                buckets.stale_30d += 1;
            } else if age < 90 * 86400 {
                buckets.stale_90d += 1;
            } else if age < 365 * 86400 {
                buckets.stale_1y += 1;
            } else {
                buckets.older += 1;
            }
        }
        matched_chunks += region_matched;
        matched_bytes += region_matched_bytes;
        if region_matched > 0 {
            regions.push(RegionStat {
                region: path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string(),
                chunks: rf.chunks.len() as u64,
                matched: region_matched,
                bytes: rf.size,
                matched_bytes: region_matched_bytes,
            });
        }
    }

    regions.sort_by(|a, b| b.matched_bytes.cmp(&a.matched_bytes));
    let region_count = regions.len() as u64;
    regions.truncate(20);

    let ratio = if total_chunks > 0 {
        matched_chunks as f64 / total_chunks as f64
    } else {
        0.0
    };

    Ok(TrimScan {
        world: world
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string(),
        world_path: world.display().to_string(),
        older_than_days,
        cutoff,
        total_chunks,
        matched_chunks,
        total_bytes,
        matched_bytes,
        ratio,
        // 超过一半的区块都会被删掉时，前端必须走强确认
        risk: ratio > 0.5,
        buckets,
        regions,
        region_count,
    })
}

/// 把保留下来的区块按顺序重排，返回新文件内容
fn rebuilt_region_bytes(path: &Path, keep: &[ChunkEntry]) -> Result<Vec<u8>> {
    let data = fs::read(path)?;
    let mut header = vec![0u8; HEADER];
    let mut body: Vec<u8> = Vec::new();
    let mut next_sector = 2usize;
    for c in keep {
        let start = c.sector * SECTOR;
        let end = start + c.sectors * SECTOR;
        body.extend_from_slice(&data[start..end]);
        let raw = ((next_sector as u32) << 8) | (c.sectors as u32 & 0xFF);
        header[c.index * 4..c.index * 4 + 4]
            .copy_from_slice(&raw.to_be_bytes());
        header[SECTOR + c.index * 4..SECTOR + c.index * 4 + 4]
            .copy_from_slice(&c.timestamp.to_be_bytes());
        next_sector += c.sectors;
    }
    let mut out = header;
    out.extend_from_slice(&body);
    if out.len() % SECTOR != 0 {
        out.resize(out.len() + (SECTOR - out.len() % SECTOR), 0);
    }
    Ok(out)
}

fn count_chunks_in_bytes(data: &[u8]) -> usize {
    if data.len() < HEADER {
        return 0;
    }
    (0..CHUNKS_PER_REGION)
        .filter(|i| {
            let raw = u32::from_be_bytes([
                data[i * 4],
                data[i * 4 + 1],
                data[i * 4 + 2],
                data[i * 4 + 3],
            ]);
            let sector = (raw >> 8) as usize;
            let sectors = (raw & 0xFF) as usize;
            raw != 0
                && sector >= 2
                && sectors > 0
                && (sector + sectors) * SECTOR <= data.len()
        })
        .count()
}

fn copy_file(src: &Path, dst: &Path) -> Result<()> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::copy(src, dst)?;
    Ok(())
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn world_trim_list<R: Runtime>(
    _app: AppHandle<R>,
    instance_id: String,
) -> Result<Vec<TrimWorld>> {
    let instance = theseus::instance::get_full_path(&instance_id).await?;
    let saves = instance.join("saves");
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(&saves) {
        for entry in rd.filter_map(|e| e.ok()) {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let region = path.join("region");
            if !region.is_dir() {
                continue;
            }
            let mut chunk_count = 0u64;
            for rp in region_paths(&path).unwrap_or_default() {
                if let Ok(rf) = read_region(&rp) {
                    chunk_count += rf.chunks.len() as u64;
                }
            }
            let last_modified = fs::metadata(&path)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            out.push(TrimWorld {
                name: path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string(),
                size_bytes: dir_size(&region),
                chunk_count,
                last_modified,
                has_region: true,
            });
        }
    }
    out.sort_by(|a, b| b.last_modified.cmp(&a.last_modified));
    Ok(out)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn world_trim_scan<R: Runtime>(
    _app: AppHandle<R>,
    instance_id: String,
    world: String,
    older_than_days: f64,
) -> Result<TrimScan> {
    if !(0.0..=3650.0).contains(&older_than_days) {
        return Err(fail("天数超出允许范围（0-3650）".to_string()));
    }
    let instance = theseus::instance::get_full_path(&instance_id).await?;
    let world_path = safe_world_path(&instance, &world)?;
    scan(&world_path, older_than_days)
}

fn safe_world_path(instance: &Path, world: &str) -> Result<PathBuf> {
    if world.contains('/') || world.contains('\\') || world.contains("..") {
        return Err(fail("非法的世界名称".to_string()));
    }
    let path = instance.join("saves").join(world);
    if !path.join("region").is_dir() {
        return Err(fail(format!("世界不存在或没有 region 目录：{world}")));
    }
    Ok(path)
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn world_trim_apply<R: Runtime>(
    _app: AppHandle<R>,
    instance_id: String,
    world: String,
    older_than_days: f64,
    confirm_name: String,
) -> Result<TrimApplyResult> {
    if confirm_name != world {
        return Err(fail("确认名称与所选世界不一致，操作已取消".to_string()));
    }
    // 世界正在被游戏占用时不能改 region 文件
    let running = theseus::process::get_by_instance_id(&instance_id).await?;
    if !running.is_empty() {
        return Err(fail("该实例正在运行，请先退出游戏再清理世界".to_string()));
    }

    let instance = theseus::instance::get_full_path(&instance_id).await?;
    let world_path = safe_world_path(&instance, &world)?;
    let pre = scan(&world_path, older_than_days)?;
    if pre.matched_chunks == 0 {
        return Err(fail("没有符合条件的区块，未做任何修改".to_string()));
    }

    // 1) 备份：region + entities + poi + level.dat
    let stamp = now_secs();
    let backup_dir = instance
        .join(".trim-backups")
        .join(format!("{}-{}", world, stamp));
    let mut backup_files = 0u64;
    for sub in ["region", "entities", "poi"] {
        let dir = world_path.join(sub);
        if !dir.is_dir() {
            continue;
        }
        if let Ok(rd) = fs::read_dir(&dir) {
            for entry in rd.filter_map(|e| e.ok()) {
                let p = entry.path();
                if p.is_file() {
                    let dst = backup_dir
                        .join(sub)
                        .join(p.file_name().unwrap_or_default());
                    copy_file(&p, &dst)?;
                    backup_files += 1;
                }
            }
        }
    }
    let level = world_path.join("level.dat");
    if level.is_file() {
        copy_file(&level, &backup_dir.join("level.dat"))?;
        backup_files += 1;
    }
    if backup_files == 0 {
        return Err(fail("备份失败：没有可备份的文件".to_string()));
    }

    // 2) 逐 region 重排；先写 .tmp，校验通过再原子替换
    let cutoff = pre.cutoff;
    let mut regions_trimmed = 0u64;
    let mut chunks_removed = 0u64;
    let mut bytes_freed = 0u64;

    for path in region_paths(&world_path)? {
        let rf = read_region(&path)?;
        let keep: Vec<ChunkEntry> = rf
            .chunks
            .iter()
            .filter(|c| !(c.timestamp != 0 && (c.timestamp as u64) < cutoff))
            .cloned()
            .collect();
        if keep.len() == rf.chunks.len() {
            continue;
        }
        let old_size = rf.size;
        let new_bytes = rebuilt_region_bytes(&path, &keep)?;
        if count_chunks_in_bytes(&new_bytes) != keep.len() {
            return Err(fail(format!(
                "重排后校验失败，已中止（原文件未改动）：{}",
                path.display()
            )));
        }
        let tmp = path.with_file_name(format!(
            "{}.tmp",
            path.file_name().unwrap_or_default().to_string_lossy()
        ));
        fs::write(&tmp, &new_bytes)?;
        fs::rename(&tmp, &path)?;
        regions_trimmed += 1;
        chunks_removed += (rf.chunks.len() - keep.len()) as u64;
        bytes_freed += old_size.saturating_sub(new_bytes.len() as u64);
    }

    Ok(TrimApplyResult {
        backup_dir: backup_dir.display().to_string(),
        backup_files,
        regions_trimmed,
        chunks_removed,
        bytes_freed,
    })
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn world_trim_restore<R: Runtime>(
    _app: AppHandle<R>,
    instance_id: String,
    backup_dir: String,
) -> Result<TrimRestoreResult> {
    let instance = theseus::instance::get_full_path(&instance_id).await?;
    let dir = PathBuf::from(&backup_dir);
    // 只允许还原本实例自己的备份目录，避免任意路径写入
    let backups_root = instance.join(".trim-backups");
    if !dir.starts_with(&backups_root) {
        return Err(fail("备份目录不在本实例范围内".to_string()));
    }
    if !dir.join("region").is_dir() {
        return Err(fail("备份目录无效".to_string()));
    }
    let world_guess = dir
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();
    // 备份目录名为 `<world>-<epoch>`，世界名可能含 `-`，从右侧去掉时间戳
    let world_name =
        world_guess
            .rsplit_once('-')
            .map(|(a, _)| a.to_string())
            .ok_or_else(|| fail("备份目录名无法解析世界名".to_string()))?;
    let saves = instance.join("saves");
    let world_path = saves.join(&world_name);
    if !world_path.is_dir() {
        return Err(fail(format!("原世界目录不存在：{world_name}")));
    }

    let mut restored = 0u64;
    for sub in ["region", "entities", "poi"] {
        let src_dir = dir.join(sub);
        if !src_dir.is_dir() {
            continue;
        }
        if let Ok(rd) = fs::read_dir(&src_dir) {
            for entry in rd.filter_map(|e| e.ok()) {
                let p = entry.path();
                if p.is_file() {
                    let dst = world_path
                        .join(sub)
                        .join(p.file_name().unwrap_or_default());
                    copy_file(&p, &dst)?;
                    restored += 1;
                }
            }
        }
    }
    let level = dir.join("level.dat");
    if level.is_file() {
        copy_file(&level, &world_path.join("level.dat"))?;
        restored += 1;
    }
    Ok(TrimRestoreResult {
        restored_files: restored,
    })
}
