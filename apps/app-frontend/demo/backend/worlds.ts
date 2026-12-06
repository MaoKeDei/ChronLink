import type { DisplayStatus, ServerWorld, WorldWithInstance } from '@/helpers/worlds'

import recorded from '../data/remote-servers.json'
import { byId } from './instances'
import { desktopOnly } from './settings'
import type { Handlers } from './types'

const icons = import.meta.glob<string>('../assets/servers/*.png', {
    eager: true,
    query: '?url',
    import: 'default',
})

const servers: (ServerWorld & WorldWithInstance)[] = recorded.map((entry, index) => ({
    instance_id: entry.instance_id,
    name: entry.name,
    address: entry.address,
    index,
    type: 'server',
    display_status: 'favorite',
    pack_status: 'prompt',
    icon: entry.icon ? icons[`../assets/servers/${entry.icon}`] : undefined,
}))

let pinnedOrder = servers.map((entry) => entry.address)

export function isRecordedRemoteServer(address: string) {
    return servers.some((entry) => entry.address === address)
}

export function pinRemoteServers(addresses: string[]) {
    pinnedOrder = addresses.filter(isRecordedRemoteServer)
    for (const entry of servers)
        entry.display_status = pinnedOrder.includes(entry.address) ? 'favorite' : 'normal'
}

// ——— 区块清理（demo 数据，仅用于网页演示） ———
const trimWorlds = [
    {
        name: '喵喵主世界',
        sizeBytes: 412 * 1024 * 1024,
        chunkCount: 41280,
        lastModified: 1765000000,
        hasRegion: true,
    },
    {
        name: '空岛生存',
        sizeBytes: 96 * 1024 * 1024,
        chunkCount: 9120,
        lastModified: 1764400000,
        hasRegion: true,
    },
]
const trimScan = (world: string, olderThanDays: number) => {
    const total = world === '空岛生存' ? 9120 : 41280
    const matched = world === '空岛生存' ? 2180 : 14260
    const totalBytes = world === '空岛生存' ? 96 * 1024 * 1024 : 412 * 1024 * 1024
    return {
        world,
        worldPath: `/saves/${world}`,
        olderThanDays,
        cutoff: 1765000000 - olderThanDays * 86400,
        totalChunks: total,
        matchedChunks: matched,
        totalBytes,
        matchedBytes: Math.round((totalBytes * matched) / total),
        ratio: matched / total,
        risk: matched / total > 0.5,
        buckets: {
            fresh7d: 820,
            stale30d: 1400,
            stale90d: 2600,
            stale1y: 4200,
            older: matched - 4220,
            unknown: 60,
        },
        regions: [
            {
                region: 'r.0.-1.mca',
                chunks: 1024,
                matched: 612,
                bytes: 9_800_000,
                matchedBytes: 5_900_000,
            },
        ],
        regionCount: 18,
    }
}

export const worldTrimHandlers: Handlers = {
    'plugin:worldtrim|world_trim_list': () => trimWorlds,
    'plugin:worldtrim|world_trim_scan': ({ world, olderThanDays }) =>
        trimScan(String(world), Number(olderThanDays)),
    'plugin:worldtrim|world_trim_apply': ({ world, olderThanDays, confirmName }) => {
        if (confirmName !== world) throw new Error('确认名称不一致')
        const scan = trimScan(String(world), Number(olderThanDays))
        return {
            backupDir: `/instance/.trim-backups/${world}-1765000000`,
            backupFiles: 19,
            regionsTrimmed: 18,
            chunksRemoved: scan.matchedChunks,
            bytesFreed: scan.matchedBytes,
        }
    },
    'plugin:worldtrim|world_trim_restore': () => ({ restoredFiles: 19 }),
    'plugin:worldexplorer|world_explorer_status': () => ({
        available: true,
        path: 'C:/Program Files/竹络/tools/MC-World-Explorer/MC World Explorer.exe',
        platform: 'windows',
        supportsWorldArgument: false,
    }),
    'plugin:worldexplorer|world_explorer_open': ({ instanceId, world }) => {
        console.info('[demo] open world explorer', instanceId, world)
    },
}

export const worldHandlers: Handlers = {
    'plugin:worlds|get_favorite_worlds': () =>
        servers
            .filter((entry) => entry.display_status === 'favorite' && byId(entry.instance_id))
            .sort((a, b) => pinnedOrder.indexOf(a.address) - pinnedOrder.indexOf(b.address)),
    'plugin:worlds|get_recent_worlds': () => [],
    'plugin:worlds|get_instance_worlds': ({ instanceId }) =>
        servers.filter((entry) => entry.instance_id === instanceId && byId(entry.instance_id)),
    'plugin:worlds|get_server_status': ({ address }) => {
        const entry = recorded.find((entry) => entry.address === address)
        if (!entry) throw desktopOnly()
        return {
            ...entry.status,
            favicon: entry.icon ? icons[`../assets/servers/${entry.icon}`] : undefined,
        }
    },
    'plugin:worlds|set_world_display_status': ({ instance, worldType, worldId, displayStatus }) => {
        const entry = servers.find(
            (entry) => entry.instance_id === instance && entry.address === worldId,
        )
        if (
            worldType !== 'server' ||
            !entry ||
            !['normal', 'hidden', 'favorite'].includes(String(displayStatus))
        )
            throw desktopOnly()
        entry.display_status = displayStatus as DisplayStatus
        if (displayStatus === 'favorite' && !pinnedOrder.includes(entry.address))
            pinnedOrder.push(entry.address)
    },
    'plugin:worlds|start_join_server': () => {
        throw desktopOnly()
    },
}
