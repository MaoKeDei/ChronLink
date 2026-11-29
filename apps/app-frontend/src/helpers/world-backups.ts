import { readDir, remove, stat } from '@tauri-apps/plugin-fs'

import { backup_world } from '@/helpers/worlds'

/**
 * World backups live next to the instance as `backups/<timestamp>_<world>.zip`.
 * The backend command that writes them has existed for a while but had no UI,
 * so nothing ever listed or cleaned them up.
 */
export const WORLD_BACKUP_KEEP = 10
export const WORLD_BACKUP_DIR = 'backups'

const BACKUP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})_(.+)$/

export interface WorldBackup {
    path: string
    filename: string
    world: string
    size: number
    modified: Date
}

function joinPath(base: string, child: string): string {
    const separator = base.includes('\\') ? '\\' : '/'
    return base.endsWith(separator) ? `${base}${child}` : `${base}${separator}${child}`
}

function parseBackup(filename: string): { world: string; modified: Date } | null {
    if (!filename.endsWith('.zip')) return null
    const match = BACKUP_PATTERN.exec(filename.slice(0, -4))
    if (!match) return null
    const [, year, month, day, hour, minute, second, world] = match
    const modified = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        Number(second),
    )
    if (Number.isNaN(modified.getTime()) || !world) return null
    return { world, modified }
}

/** Every backup zip in the instance's `backups` directory, newest first. */
export async function listWorldBackups(instancePath: string): Promise<WorldBackup[]> {
    const directory = joinPath(instancePath, WORLD_BACKUP_DIR)
    let entries
    try {
        entries = await readDir(directory)
    } catch {
        // No backups yet, or the instance directory moved: both mean "nothing to list".
        return []
    }
    const backups: WorldBackup[] = []
    for (const entry of entries) {
        if (!entry.name || entry.isDirectory) continue
        const parsed = parseBackup(entry.name)
        if (!parsed) continue
        const path = joinPath(directory, entry.name)
        try {
            const info = await stat(path)
            backups.push({
                path,
                filename: entry.name,
                world: parsed.world,
                size: info.size,
                modified: info.mtime ?? parsed.modified,
            })
        } catch {
            // A file that vanished between readDir and stat simply drops out.
        }
    }
    return backups.sort((left, right) => right.modified.getTime() - left.modified.getTime())
}

export async function createWorldBackup(instanceId: string, world: string): Promise<number> {
    return backup_world(instanceId, world)
}

export async function deleteWorldBackup(path: string): Promise<void> {
    await remove(path)
}

/**
 * Keeps the newest `keep` backups for one world and deletes the rest.
 * Returns the deleted files so the caller can report what it cleaned.
 */
export async function pruneWorldBackups(
    instancePath: string,
    world: string,
    keep: number = WORLD_BACKUP_KEEP,
): Promise<string[]> {
    const backups = (await listWorldBackups(instancePath)).filter(
        (backup) => backup.world === world,
    )
    const surplus = backups.slice(keep)
    const deleted: string[] = []
    for (const backup of surplus) {
        try {
            await deleteWorldBackup(backup.path)
            deleted.push(backup.filename)
        } catch {
            // Failing to prune must never fail the backup that triggered it.
        }
    }
    return deleted
}

/** Deletes backups older than `days` across every world. */
export async function deleteOldWorldBackups(
    instancePath: string,
    days: number,
    now = Date.now(),
): Promise<string[]> {
    const cutoff = now - days * 24 * 60 * 60 * 1000
    const expired = (await listWorldBackups(instancePath)).filter(
        (backup) => backup.modified.getTime() < cutoff,
    )
    const deleted: string[] = []
    for (const backup of expired) {
        try {
            await deleteWorldBackup(backup.path)
            deleted.push(backup.filename)
        } catch {
            // Ignore individual failures; the list refresh shows what is left.
        }
    }
    return deleted
}

export function totalBackupSize(backups: WorldBackup[]): number {
    return backups.reduce((sum, backup) => sum + (backup.size || 0), 0)
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    const units = ['KB', 'MB', 'GB', 'TB']
    let value = bytes / 1024
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit += 1
    }
    return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`
}
