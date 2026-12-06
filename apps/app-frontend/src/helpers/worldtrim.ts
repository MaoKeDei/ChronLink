import { invoke } from '@/helpers/invoke'

export interface TrimWorld {
    name: string
    sizeBytes: number
    chunkCount: number
    lastModified: number
    hasRegion: boolean
}

export interface AgeBuckets {
    fresh7d: number
    stale30d: number
    stale90d: number
    stale1y: number
    older: number
    unknown: number
}

export interface RegionStat {
    region: string
    chunks: number
    matched: number
    bytes: number
    matchedBytes: number
}

export interface TrimScan {
    world: string
    worldPath: string
    olderThanDays: number
    cutoff: number
    totalChunks: number
    matchedChunks: number
    totalBytes: number
    matchedBytes: number
    ratio: number
    risk: boolean
    buckets: AgeBuckets
    regions: RegionStat[]
    regionCount: number
}

export interface TrimApplyResult {
    backupDir: string
    backupFiles: number
    regionsTrimmed: number
    chunksRemoved: number
    bytesFreed: number
}

export interface TrimRestoreResult {
    restoredFiles: number
}

export function listTrimWorlds(instanceId: string): Promise<TrimWorld[]> {
    return invoke('plugin:worldtrim|world_trim_list', { instanceId })
}

export function scanWorldTrim(
    instanceId: string,
    world: string,
    olderThanDays: number,
): Promise<TrimScan> {
    return invoke('plugin:worldtrim|world_trim_scan', { instanceId, world, olderThanDays })
}

export function applyWorldTrim(
    instanceId: string,
    world: string,
    olderThanDays: number,
    confirmName: string,
): Promise<TrimApplyResult> {
    return invoke('plugin:worldtrim|world_trim_apply', {
        instanceId,
        world,
        olderThanDays,
        confirmName,
    })
}

export function restoreWorldTrim(
    instanceId: string,
    backupDir: string,
): Promise<TrimRestoreResult> {
    return invoke('plugin:worldtrim|world_trim_restore', { instanceId, backupDir })
}

export interface WorldExplorerStatus {
    available: boolean
    path?: string
    platform: string
    supportsWorldArgument: boolean
    canProvision: boolean
}

export function worldExplorerStatus(): Promise<WorldExplorerStatus> {
    return invoke('plugin:worldexplorer|world_explorer_status')
}

export function openWorldExplorer(instanceId: string, world?: string): Promise<void> {
    return invoke('plugin:worldexplorer|world_explorer_open', { instanceId, world })
}
