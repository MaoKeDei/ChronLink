import { fetch as tauriFetch } from '@tauri-apps/plugin-http'

/**
 * How much of each artifact we pull to measure the link. Small enough to stay
 * invisible on a metered connection, big enough to tell a warm edge from a
 * satellite hop.
 */
export const UPDATE_SOURCE_PROBE_BYTES = 256 * 1024

/** A source that has not delivered the sample by then is reported as unreachable. */
export const UPDATE_SOURCE_PROBE_TIMEOUT_MS = 12_000

export const UPDATE_LATEST_ENDPOINT = 'https://user.camzy.tech/launcher/v2/latest'

export type UpdateSourceStatus = 'ok' | 'slow' | 'failed'

export type UpdateSourceKind = 'preferred' | 'mirror' | 'github' | 'origin' | 'unknown'

export interface UpdateSourceProbe {
    url: string
    label: string
    kind: UpdateSourceKind
    status: UpdateSourceStatus
    latencyMs?: number
    speedKib?: number
    detail?: string
}

export interface UpdateArtifactDescriptor {
    url: string
    size: number
    version?: string
}

export interface UpdateSourceList {
    version?: string
    artifact: UpdateArtifactDescriptor | null
    sources: string[]
}

const SOURCE_LABELS: Record<string, { label: string; kind: UpdateSourceKind }> = {
    'dl.camzy.uno': { label: '优选镜像', kind: 'preferred' },
    'chronlink-dl.camzy.uno': { label: 'Cloudflare R2', kind: 'mirror' },
    'dl.camzy.tech': { label: '源站直连', kind: 'origin' },
    'gh-proxy.com': { label: 'GitHub 加速', kind: 'github' },
    'github.com': { label: 'GitHub 直链', kind: 'github' },
}

function describeSource(url: string): { label: string; kind: UpdateSourceKind } {
    try {
        const host = new URL(url).hostname
        for (const [prefix, description] of Object.entries(SOURCE_LABELS)) {
            if (host === prefix || host.startsWith(`${prefix}`)) return description
        }
        // 公共 GitHub 代理：URL 里嵌着本仓库 Release 直链，但域名不是 github.com。
        // 服务端会按实测维护一批前缀，这里按路径特征归类为「GitHub 加速」，避免把域名裸显示出来。
        if (
            host !== 'github.com' &&
            url.includes('/github.com/MaoKeDei/ChronLink/releases/download/')
        ) {
            return { label: 'GitHub 加速（镜像）', kind: 'github' }
        }
        return { label: host, kind: 'unknown' }
    } catch {
        return { label: url, kind: 'unknown' }
    }
}

export function sourceLabel(url: string): string {
    return describeSource(url).label
}

export function sourceKind(url: string): UpdateSourceKind {
    return describeSource(url).kind
}

interface LatestPayload {
    version?: string
    platforms?: Record<string, { url?: string; size?: number } | undefined> | null
    mirrors?: string[] | null
}

function pickArtifact(payload: LatestPayload): UpdateArtifactDescriptor | null {
    const platforms = payload.platforms ?? {}
    const entries = Object.entries(platforms).filter(
        (entry): entry is [string, { url?: string; size?: number }] => {
            const platform = entry[1]
            return !!platform?.url && typeof platform.size === 'number' && platform.size > 0
        },
    )
    // Prefer the current platform when the manifest lists more than one.
    const platform = entries.find(([name]) => name === tauriPlatformGuess()) ?? entries[0]
    if (!platform) return null
    const [, artifact] = platform
    return { url: artifact.url!, size: artifact.size! }
}

function tauriPlatformGuess(): string {
    const arch = typeof navigator === 'undefined' ? 'x86_64' : detectArch()
    const os = typeof navigator === 'undefined' ? 'windows' : detectOs()
    return `${os}-${arch}`
}

function detectArch(): string {
    const agent = navigator.userAgent.toLowerCase()
    if (agent.includes('arm64') || agent.includes('aarch64')) return 'aarch64'
    return 'x86_64'
}

function detectOs(): string {
    const agent = navigator.userAgent.toLowerCase()
    if (agent.includes('mac os')) return 'darwin'
    if (agent.includes('linux')) return 'linux'
    return 'windows'
}

/**
 * Reads the update manifest and returns the candidate source list in the order
 * the updater tries them: the artifact's own URL first, then every mirror.
 */
export async function loadUpdateSources(channel?: string): Promise<UpdateSourceList> {
    const url = channel ? `${UPDATE_LATEST_ENDPOINT}?channel=${channel}` : UPDATE_LATEST_ENDPOINT
    const response = await tauriFetch(url, {
        headers: {
            'X-ChronLink-Platform': tauriPlatformGuess(),
        },
    })
    if (!response.ok) {
        throw new Error(`Update manifest responded with ${response.status}`)
    }
    const payload = (await response.json()) as LatestPayload
    const artifact = pickArtifact(payload)
    const sources: string[] = []
    const push = (candidate?: string | null) => {
        if (candidate && !sources.includes(candidate)) sources.push(candidate)
    }
    push(artifact?.url)
    for (const mirror of payload.mirrors ?? []) push(mirror)
    if (!sources.length) throw new Error('Update manifest lists no download sources')
    return { version: payload.version, artifact, sources }
}

function classify(elapsedMs: number, speedKib: number): UpdateSourceStatus {
    if (elapsedMs > UPDATE_SOURCE_PROBE_TIMEOUT_MS || speedKib < 30) return 'failed'
    if (elapsedMs > 6_000 || speedKib < 300) return 'slow'
    return 'ok'
}

/**
 * Measures one source with a ranged sample request. Never throws: a failed
 * probe is a result, because the whole point is to show which links are dead.
 */
export async function probeUpdateSource(
    url: string,
    options: { size: number; sampleBytes?: number; timeoutMs?: number },
): Promise<UpdateSourceProbe> {
    const { size } = options
    const sample = Math.min(size, options.sampleBytes ?? UPDATE_SOURCE_PROBE_BYTES)
    const timeoutMs = options.timeoutMs ?? UPDATE_SOURCE_PROBE_TIMEOUT_MS
    const base: UpdateSourceProbe = {
        url,
        label: sourceLabel(url),
        kind: sourceKind(url),
        status: 'failed',
    }
    if (size <= 0) {
        return { ...base, detail: '清单缺少文件大小，无法测速' }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const started = performance.now()
    try {
        const response = await tauriFetch(url, {
            signal: controller.signal,
            headers: {
                Range: `bytes=0-${sample - 1}`,
                'Accept-Encoding': 'identity',
            },
        })
        const latencyMs = Math.round(performance.now() - started)
        if (response.status !== 206 && response.status !== 200) {
            return { ...base, latencyMs, detail: `HTTP ${response.status}` }
        }
        const body = await response.arrayBuffer()
        const elapsed = performance.now() - started
        const received = body.byteLength
        if (received < sample) {
            return {
                ...base,
                latencyMs,
                detail: `只收到 ${received} / ${sample} 字节`,
            }
        }
        const speedKib = Math.round(received / 1024 / Math.max(elapsed / 1000, 0.05))
        return {
            ...base,
            latencyMs,
            speedKib,
            status: classify(elapsed, speedKib),
        }
    } catch (error) {
        const latencyMs = Math.round(performance.now() - started)
        const message =
            error instanceof Error && error.name === 'AbortError'
                ? `超过 ${Math.round(timeoutMs / 1000)} 秒未完成`
                : String(error instanceof Error ? error.message : error)
        return { ...base, latencyMs, detail: message }
    } finally {
        clearTimeout(timer)
    }
}

export async function probeUpdateSources(
    list: UpdateSourceList,
    options?: { sampleBytes?: number; timeoutMs?: number },
): Promise<UpdateSourceProbe[]> {
    if (!list.artifact) {
        return list.sources.map((url) => ({
            url,
            label: sourceLabel(url),
            kind: sourceKind(url),
            status: 'failed' as const,
            detail: '清单缺少文件大小，无法测速',
        }))
    }
    const size = list.artifact.size
    return Promise.all(
        list.sources.map((url) =>
            probeUpdateSource(url, {
                size,
                sampleBytes: options?.sampleBytes,
                timeoutMs: options?.timeoutMs,
            }),
        ),
    )
}

export function fastestProbe(probes: UpdateSourceProbe[]): UpdateSourceProbe | undefined {
    const usable = probes.filter((probe) => probe.status !== 'failed' && probe.speedKib)
    if (!usable.length) return undefined
    return usable.reduce((best, probe) => (probe.speedKib! > (best.speedKib ?? 0) ? probe : best))
}
