/**
 * Camzy update server — drop-in replacement for the ChronLink update server.
 *
 * Serves:
 *   GET /health
 *   GET /latest            Tauri v2 updater manifest (channel via X-ChronLink-Channel or ?channel)
 *   GET /api/versions      full version catalog for the launcher
 *   GET /api/versions/:v   single version record (publish script reconciliation)
 *   POST /api/webhook/release  HMAC-signed release webhook (WEBHOOK_SECRET)
 *
 * Catalog source of truth lives in GitHub (raw), R2 or any URL reachable through
 * CATALOG_URL. The catalog is public JSON, so the worker only renders it; no D1.
 */

interface Env {
    CATALOG_URL: string
    ANNOUNCEMENTS_URL?: string
    CATALOG_TTL_SECONDS?: string
    WEBHOOK_SECRET?: string
}

interface PlatformEntry {
    signature: string
    url: string
    sha256?: string
    size?: number
}

interface Artifact {
    kind: string
    variant?: string | null
    platform: string
    architecture: string
    relative_path: string
    sha256?: string | null
    size: number
    signature?: string | null
}

interface CatalogVersion {
    version: string
    channel: 'release' | 'beta'
    pub_date: string
    notes: string
    force_update?: boolean
    platforms?: Record<string, PlatformEntry>
    artifacts: Artifact[]
}

interface Catalog {
    schema: 1
    generated_at: string
    versions: CatalogVersion[]
}

const JSON_CORS: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,HEAD,OPTIONS',
    'Access-Control-Allow-Headers':
        'Accept,X-ChronLink-Channel,X-ChronLink-Platform,X-ChronLink-Version,X-Axolotl-Channel,X-Axolotl-Platform,X-Axolotl-Version,Content-Type',
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...JSON_CORS,
            ...extra,
        },
    })
}

function error(code: string, status: number) {
    return json({ error: { code } }, status, { 'Cache-Control': 'no-store' })
}

const CATALOG_SCHEMA = 1
let memo: { at: number; value: Catalog } | undefined
let lastGood: Catalog | undefined

// 与 Serv00 launcher_v2.php 保持同一套备用源。2026-12-12 在国内真机网络下对 v1.12.2
// 发布包实测可达，按首字节延迟从快到慢；挂掉的节点只在更新源健康面板显示不可用。
// 发布包完整性由启动器 sha256 校验兜底，代理无法替换产物。
const OFFICIAL_CDN = 'https://dl.camzy.tech'
const PRIMARY_CDN = 'https://chronlink-dl.camzy.uno'
const GH_PROXY_PREFIXES = [
    'https://ghproxy.imciel.com/',
    'https://ggg.clwap.dpdns.org/',
    'https://gh.noki.icu/',
    'https://github.tianrld.top/',
    'https://gh.monlor.com/',
    'https://github-proxy.lixxing.top/',
    'https://g.blfrp.cn/',
    'https://gh.chjina.com/',
    'https://gh.39.al/',
    'https://gh.996986.xyz/',
    'https://github.boringhex.top/',
    'https://github.cnxiaobai.com/',
    'https://fastgit.cc/',
    'https://ghfast.top/',
    'https://ghproxy.mirror.skybyte.me/',
    'https://gh.idayer.com/',
]

function assetBasename(url: string): string {
    const path = (() => {
        try {
            return new URL(url).pathname
        } catch {
            return ''
        }
    })()
    return path.split('/').pop() ?? ''
}

/**
 * Rewrites the primary CDN to the Cloudflare R2 domain and builds the fallback
 * mirror list (cloud mirrors, public GitHub proxies, GitHub direct) to match
 * the Serv00 update contract. Mirrors are deduplicated by the caller.
 */
function buildPlatformMirrors(
    entry: CatalogVersion,
    platforms: Record<string, PlatformEntry>,
): { platforms: Record<string, PlatformEntry>; mirrors: string[] } {
    const mirrors: string[] = []
    const out: Record<string, PlatformEntry> = {}
    for (const [key, slot] of Object.entries(platforms)) {
        const slotUrl = String(slot.url ?? '')
        const isCloud = slotUrl.startsWith(OFFICIAL_CDN)
        const rewritten: PlatformEntry = { ...slot }
        if (isCloud) {
            rewritten.url = PRIMARY_CDN + slotUrl.slice(OFFICIAL_CDN.length)
        }
        out[key] = rewritten

        const assetName = assetBasename(slotUrl)
        if (!assetName || assetName.includes('..')) continue
        const releaseUrl =
            `https://github.com/MaoKeDei/ChronLink/releases/download/` +
            `${encodeURIComponent(`v${entry.version}`)}/${encodeURIComponent(assetName)}`
        if (isCloud) {
            const assetPath = (() => {
                try {
                    return new URL(slotUrl).pathname
                } catch {
                    return ''
                }
            })()
            mirrors.push(`https://dl.camzy.uno${assetPath}`)
            mirrors.push(`https://chronlink-dl.camzy.uno${assetPath}`)
        }
        for (const prefix of GH_PROXY_PREFIXES) mirrors.push(`${prefix}${releaseUrl}`)
        mirrors.push(releaseUrl)
    }
    return { platforms: out, mirrors: [...new Set(mirrors)] }
}

async function loadCatalog(env: Env): Promise<Catalog> {
    const ttl = Number(env.CATALOG_TTL_SECONDS ?? '60') || 60
    const now = Date.now()
    if (memo && now - memo.at < ttl * 1000) return memo.value

    const response = await fetch(env.CATALOG_URL, {
        headers: { Accept: 'application/json', 'User-Agent': 'camzy-update-server' },
        cf: { cacheTtl: ttl, cacheEverything: true },
    })
    if (!response.ok) {
        if (lastGood) return lastGood
        throw new Error(`catalog_fetch_failed:${response.status}`)
    }
    const parsed = (await response.json()) as Catalog
    if (!parsed || parsed.schema !== CATALOG_SCHEMA || !Array.isArray(parsed.versions))
        throw new Error('catalog_schema_invalid')

    const value: Catalog = {
        schema: CATALOG_SCHEMA,
        generated_at: parsed.generated_at ?? '',
        versions: parsed.versions.filter(
            (entry) =>
                typeof entry?.version === 'string' &&
                Array.isArray(entry.artifacts) &&
                (entry.channel === 'release' || entry.channel === 'beta'),
        ),
    }
    memo = { at: now, value }
    lastGood = value
    return value
}

function channelOf(request: Request, url: URL): 'release' | 'beta' {
    const raw = (
        request.headers.get('x-chronlink-channel') ??
        request.headers.get('x-axolotl-channel') ??
        url.searchParams.get('channel') ??
        'release'
    ).toLowerCase()
    return raw === 'beta' ? 'beta' : 'release'
}

function normalizePlatform(raw: string | null): string | null {
    if (!raw) return null
    const value = raw.trim().toLowerCase()
    return /^(windows|linux|darwin|macos)-(x86_64|aarch64|universal)$/.test(value)
        ? value.replace(/^macos-/, 'darwin-')
        : null
}

interface Announcement {
    id: string
    title: string
    summary?: string
    content: string
    type: 'modal' | 'notification'
    priority?: string
    starts_at?: string | null
    ends_at?: string | null
    published_at?: string
    action_label?: string | null
    action_url?: string | null
    channels?: Array<'release' | 'beta'>
    min_version?: string | null
}

interface AnnouncementDoc {
    announcements: Announcement[]
}

let annMemo: { at: number; value: Announcement[] } | undefined

async function announcements(env: Env, url: URL): Promise<Response> {
    if (!env.ANNOUNCEMENTS_URL) return error('announcements_disabled', 404)

    const now = Date.now()
    const ttl = Number(env.CATALOG_TTL_SECONDS ?? '60') || 60
    if (!annMemo || now - annMemo.at >= ttl * 1000) {
        const response = await fetch(env.ANNOUNCEMENTS_URL, {
            headers: { Accept: 'application/json', 'User-Agent': 'camzy-update-server' },
            cf: { cacheTtl: ttl, cacheEverything: true },
        })
        if (!response.ok) return error('announcements_unavailable', 502)
        const doc = (await response.json()) as AnnouncementDoc
        if (!doc || !Array.isArray(doc.announcements)) return error('announcements_invalid', 502)
        annMemo = { at: now, value: doc.announcements.filter((item) => item && item.id && item.title) }
    }

    const channel = (url.searchParams.get('channel') ?? 'stable') === 'beta' ? 'beta' : 'release'
    const current = now
    const visible = annMemo.value.filter((item) => {
        if (item.channels && !item.channels.includes(channel)) return false
        if (item.starts_at && Date.parse(item.starts_at) > current) return false
        if (item.ends_at && Date.parse(item.ends_at) < current) return false
        return true
    })

    return json({ announcements: visible }, 200, { 'Cache-Control': 'public, max-age=60' })
}

function pickLatest(
    catalog: Catalog,
    channel: 'release' | 'beta',
    platform: string | null,
): CatalogVersion | undefined {
    const ordered = [...catalog.versions].sort(
        (a, b) => Date.parse(b.pub_date || '') - Date.parse(a.pub_date || ''),
    )
    return ordered.find((entry) => {
        if (entry.channel !== channel) return false
        if (!platform) return true
        return Boolean(entry.platforms?.[platform]?.url && entry.platforms[platform]?.signature)
    })
}

async function hmacHex(secret: string, message: string): Promise<string> {
    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    )
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
    return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function hexEqual(a: string, b: string): boolean {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
    let diff = 0
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
    return diff === 0
}

async function webhook(request: Request, env: Env): Promise<Response> {
    if (!env.WEBHOOK_SECRET) return error('webhook_not_configured', 503)

    const timestamp = request.headers.get('x-webhook-timestamp')
    const signature = (request.headers.get('x-webhook-signature') ?? '').replace(/^sha256=/, '')
    const body = await request.text()

    if (!timestamp || !signature) return error('webhook_signature_missing', 401)

    const nowSeconds = Math.floor(Date.now() / 1000)
    if (Math.abs(nowSeconds - Number(timestamp)) > 300) return error('webhook_timestamp_out_of_range', 401)

    const expected = await hmacHex(env.WEBHOOK_SECRET, `${timestamp}.${body}`)
    if (!hexEqual(expected, signature)) return error('webhook_signature_invalid', 401)

    let payload: { catalog?: { version?: string }; version?: string }
    try {
        payload = JSON.parse(body) as { catalog?: { version?: string }; version?: string }
    } catch {
        return error('invalid_json', 400)
    }

    const version = payload?.catalog?.version ?? payload?.version
    if (typeof version !== 'string' || !version) return error('version_missing', 400)

    return json(
        { ok: true, version, received_at: new Date().toISOString() },
        202,
        { 'Cache-Control': 'no-store' },
    )
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url)
        const path = url.pathname.replace(/\/+$/, '') || '/'

        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: JSON_CORS })

        if (path === '/api/webhook/release') {
            if (request.method !== 'POST') return error('method_not_allowed', 405)
            return webhook(request, env)
        }

        if (request.method !== 'GET' && request.method !== 'HEAD')
            return error('method_not_allowed', 405)

        if (path === '/health') return json({ status: 'ok', schema: CATALOG_SCHEMA }, 200, {
            'Cache-Control': 'no-store',
        })

        if (path === '/api/public/announcements') return announcements(env, url)

        let catalog: Catalog
        try {
            catalog = await loadCatalog(env)
        } catch (cause) {
            return error(String((cause as Error).message || 'catalog_unavailable'), 502)
        }

        if (path === '/latest') {
            const channel = channelOf(request, url)
            const platform = normalizePlatform(
                request.headers.get('x-chronlink-platform') ?? request.headers.get('x-axolotl-platform'),
            )
            const entry = pickLatest(catalog, channel, platform)
            if (!entry) return new Response(null, { status: 204, headers: JSON_CORS })
            const rawPlatforms: Record<string, PlatformEntry> = {}
            if (platform) {
                rawPlatforms[platform] = entry.platforms![platform]
            } else {
                for (const [key, value] of Object.entries(entry.platforms ?? {})) rawPlatforms[key] = value
            }
            const { platforms: platforms, mirrors } = buildPlatformMirrors(entry, rawPlatforms)
            return json(
                {
                    version: entry.version,
                    notes: entry.notes ?? '',
                    pub_date: entry.pub_date,
                    platforms,
                    mirrors,
                },
                200,
                { 'Cache-Control': 'public, max-age=60' },
            )
        }

        if (path === '/api/versions') {
            return json(
                {
                    versions: catalog.versions.map((entry) => ({
                        version: entry.version,
                        artifacts: entry.artifacts,
                    })),
                },
                200,
                { 'Cache-Control': 'public, max-age=60' },
            )
        }

        const single = path.match(/^\/api\/versions\/(.+)$/)
        if (single) {
            const version = decodeURIComponent(single[1])
            const entry = catalog.versions.find((candidate) => candidate.version === version)
            if (!entry) return error('version_not_found', 404)
            return json(
                {
                    version: entry.version,
                    status: 'published',
                    channel: entry.channel,
                    notes: entry.notes,
                    force_update: Boolean(entry.force_update),
                    published_at: entry.pub_date,
                    artifacts: entry.artifacts.map((artifact) => ({
                        filename: artifact.relative_path.split('/').pop(),
                        size: artifact.size,
                        sha256: artifact.sha256 ?? null,
                    })),
                },
                200,
                { 'Cache-Control': 'public, max-age=60' },
            )
        }

        return error('not_found', 404)
    },
}
