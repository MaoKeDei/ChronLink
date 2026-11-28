import { appDataDir, join } from '@tauri-apps/api/path'
import { mkdir, writeFile } from '@tauri-apps/plugin-fs'

import { invoke } from '@/helpers/invoke'

const EXECUTABLE_STORAGE_KEY = 'chronlink-world-explorer-executable'
export const WORLD_EXPLORER_RELEASES_URL =
    'https://github.com/MaoKeDei/MC-World-Explorer/releases/latest'
/** 云端清单，发布工具新版本时只改这里，启动器不再写死版本号。 */
export const WORLD_EXPLORER_MANIFEST_URL =
    'https://dl.camzy.tech/tools/world-explorer/latest.json'
const WORLD_EXPLORER_FALLBACK_VERSION = '0.8.1'
export const WORLD_EXPLORER_ARCHIVE_URL = archiveUrl(WORLD_EXPLORER_FALLBACK_VERSION)
const ARCHIVE_NAME = 'mc-world-explorer.zip'

export interface WorldExplorerRelease {
    version: string
    url: string
    sha256?: string
}

function archiveUrl(version: string) {
    return `https://dl.camzy.tech/tools/world-explorer/${version}/ChronLink-World-Explorer-${version}-win64.zip`
}

let cachedRelease: WorldExplorerRelease | null = null

/** 读取云端 latest.json；失败时回落到当前随包版本。 */
export async function worldExplorerRelease(): Promise<WorldExplorerRelease> {
    if (cachedRelease) return cachedRelease
    const fallback: WorldExplorerRelease = {
        version: WORLD_EXPLORER_FALLBACK_VERSION,
        url: WORLD_EXPLORER_ARCHIVE_URL,
    }
    try {
        const { fetch: httpFetch } = await import('@tauri-apps/plugin-http')
        const response = await httpFetch(WORLD_EXPLORER_MANIFEST_URL, {
            method: 'GET',
            connectTimeout: 8000,
        })
        if (!response.ok) return fallback
        const data = (await response.json()) as Partial<WorldExplorerRelease>
        if (!data.version || !data.url) return fallback
        cachedRelease = {
            version: data.version,
            url: data.url,
            sha256: data.sha256,
        }
        return cachedRelease
    } catch {
        return fallback
    }
}

/** 直接打开查看器（不指定存档目录），用于实验室卡片。 */
export async function openWorldExplorerStandalone(
    executable?: string | null,
): Promise<WorldExplorerLaunchResult> {
    return openInWorldExplorer('', executable)
}

export type WorldExplorerLaunchResult = 'aligned' | 'launched' | 'missing'

export function storedWorldExplorerPath(): string | null {
    try {
        const value = localStorage.getItem(EXECUTABLE_STORAGE_KEY)
        return value && value.trim() ? value : null
    } catch {
        return null
    }
}

export function rememberWorldExplorerPath(path: string) {
    try {
        localStorage.setItem(EXECUTABLE_STORAGE_KEY, path)
    } catch {
        // Storage is best-effort; detection still works without a hint.
    }
}

/** Detected MC World Explorer executable, or null when it is not installed. */
export async function probeWorldExplorer(): Promise<string | null> {
    const detected = await invoke<string | null>('plugin:utils|world_explorer_probe', {
        hint: storedWorldExplorerPath(),
    }).catch(() => null)
    if (detected) rememberWorldExplorerPath(detected)
    return detected ?? null
}

/**
 * Download our mirrored archive and unpack it into the launcher data folder.
 * Returns the installed executable path, or null when the download or the
 * extraction failed.
 */
export async function installWorldExplorer(): Promise<string | null> {
    const { fetch: httpFetch } = await import('@tauri-apps/plugin-http')
    const release = await worldExplorerRelease()
    const response = await httpFetch(release.url, { method: 'GET' })
    if (!response.ok) {
        throw new Error(`MC World Explorer download failed (${response.status})`)
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    const dataDir = await appDataDir()
    const toolsDir = await join(dataDir, 'tools')
    await mkdir(await join(toolsDir, 'ChronLink-World-Explorer'), { recursive: true })
    const archivePath = await join(toolsDir, ARCHIVE_NAME)
    await writeFile(archivePath, bytes)
    const installed = await invoke<string | null>('plugin:utils|world_explorer_install', {
        archivePath,
    })
    if (installed) rememberWorldExplorerPath(installed)
    return installed ?? null
}

/**
 * Launch MC World Explorer so that it lists the worlds of `savesDir`.
 * Returns 'missing' when no executable could be found.
 */
export async function openInWorldExplorer(
    savesDir: string,
    executable?: string | null,
): Promise<WorldExplorerLaunchResult> {
    const hint = executable ?? storedWorldExplorerPath()
    const result = await invoke<boolean | null>('plugin:utils|world_explorer_open', {
        savesDir,
        executable: hint,
    }).catch(() => null)
    if (result === null || result === undefined) return 'missing'
    return result ? 'aligned' : 'launched'
}
