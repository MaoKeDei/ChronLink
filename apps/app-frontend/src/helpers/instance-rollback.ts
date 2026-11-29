import { invoke } from '@/helpers/invoke'

/**
 * Rollback points written by the launcher right before each launch: the
 * configuration plus the mod list that was present. Restoring one puts the
 * config back and moves mods added since then into quarantine.
 */
export interface LaunchSnapshot {
    id: string
    createdAt: number
    gameVersion: string
    configFiles: number
    configBytes: number
    mods: number
    modBytes: number
    fingerprint: string
    reused: boolean
}

export interface RestoreReport {
    snapshot: LaunchSnapshot
    restoredConfigFiles: number
    quarantinedMods: string[]
    missingMods: string[]
    quarantineDir: string
}

export async function createLaunchSnapshot(instanceId: string): Promise<LaunchSnapshot> {
    return await invoke<LaunchSnapshot>('plugin:instance|instance_create_launch_snapshot', {
        instanceId,
    })
}

export async function listLaunchSnapshots(instanceId: string): Promise<LaunchSnapshot[]> {
    return await invoke<LaunchSnapshot[]>('plugin:instance|instance_list_launch_snapshots', {
        instanceId,
    })
}

export async function deleteLaunchSnapshot(instanceId: string, snapshotId: string): Promise<void> {
    return await invoke('plugin:instance|instance_delete_launch_snapshot', {
        instanceId,
        snapshotId,
    })
}

export async function restoreLaunchSnapshot(
    instanceId: string,
    snapshotId: string,
): Promise<RestoreReport> {
    return await invoke<RestoreReport>('plugin:instance|instance_restore_launch_snapshot', {
        instanceId,
        snapshotId,
    })
}

export function formatSnapshotSize(bytes: number): string {
    if (bytes <= 0) return '0 B'
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
    return `${bytes} B`
}

export function formatSnapshotTime(createdAt: number): string {
    const date = new Date(createdAt)
    if (Number.isNaN(date.getTime())) return ''
    const pad = (value: number) => String(value).padStart(2, '0')
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
        date.getMinutes(),
    )}`
}
