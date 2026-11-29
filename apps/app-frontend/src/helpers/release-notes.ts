import { fetch as tauriFetch } from '@tauri-apps/plugin-http'

/**
 * Release notes come from the same repository the updater installs from, so
 * "what changed" always matches the artifact a player is offered. The list is
 * cached briefly because GitHub's unauthenticated quota is small and a settings
 * page can be opened several times in a row.
 */
export const RELEASE_NOTES_ENDPOINT =
    'https://api.github.com/repos/MaoKeDei/ChronLink-releases/releases?per_page=12'

const CACHE_KEY = 'chronlink:release-notes:v1'
const CACHE_TTL_MS = 30 * 60 * 1000

export interface ReleaseNote {
    version: string
    title: string
    publishedAt: string
    url: string
    prerelease: boolean
    body: string
}

export type ReleaseBlockKind = 'heading' | 'bullet' | 'text'

export interface ReleaseBlock {
    kind: ReleaseBlockKind
    text: string
}

interface CachedReleaseNotes {
    at: number
    notes: ReleaseNote[]
}

/** `v1.11.5` and `1.11.5` are the same version. */
export function normalizeVersion(version: string): string {
    return version.trim().replace(/^v/i, '')
}

function splitVersion(version: string): { numbers: number[]; prerelease: string } {
    const [core, ...rest] = normalizeVersion(version).split('-')
    const numbers = core.split('.').map((part) => {
        const value = Number.parseInt(part, 10)
        return Number.isFinite(value) ? value : 0
    })
    return { numbers, prerelease: rest.join('-') }
}

function comparePrerelease(left: string, right: string): number {
    // A release outranks any prerelease of the same core version.
    if (!left && !right) return 0
    if (!left) return 1
    if (!right) return -1
    const leftParts = left.split('.')
    const rightParts = right.split('.')
    for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index++) {
        const a = leftParts[index] ?? ''
        const b = rightParts[index] ?? ''
        if (a === b) continue
        if (!a) return -1
        if (!b) return 1
        const aNumber = Number.parseInt(a, 10)
        const bNumber = Number.parseInt(b, 10)
        if (Number.isFinite(aNumber) && Number.isFinite(bNumber) && aNumber !== bNumber) {
            return aNumber - bNumber
        }
        return a < b ? -1 : 1
    }
    return 0
}

/** Positive when `left` is newer than `right`. */
export function compareVersions(left: string, right: string): number {
    const a = splitVersion(left)
    const b = splitVersion(right)
    for (let index = 0; index < Math.max(a.numbers.length, b.numbers.length); index++) {
        const x = a.numbers[index] ?? 0
        const y = b.numbers[index] ?? 0
        if (x !== y) return x - y
    }
    return comparePrerelease(a.prerelease, b.prerelease)
}

function readCache(): ReleaseNote[] | null {
    try {
        const raw = localStorage.getItem(CACHE_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw) as CachedReleaseNotes
        if (!Array.isArray(parsed.notes) || Date.now() - parsed.at > CACHE_TTL_MS) return null
        return parsed.notes
    } catch {
        return null
    }
}

function writeCache(notes: ReleaseNote[]): void {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), notes }))
    } catch {
        // Storage can be full or disabled; the panel simply refetches next time.
    }
}

interface RawRelease {
    tag_name?: string
    name?: string
    body?: string
    html_url?: string
    published_at?: string
    draft?: boolean
    prerelease?: boolean
}

/** Reads the published releases, newest first. Never returns drafts. */
export async function fetchReleaseNotes(options?: { force?: boolean }): Promise<ReleaseNote[]> {
    if (!options?.force) {
        const cached = readCache()
        if (cached) return cached
    }
    const response = await tauriFetch(RELEASE_NOTES_ENDPOINT, {
        headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'ChronLink-Launcher',
        },
    })
    if (!response.ok) {
        throw new Error(`发布说明接口返回 HTTP ${response.status}`)
    }
    const payload = (await response.json()) as RawRelease[]
    const notes: ReleaseNote[] = payload
        .filter((release) => !release.draft && release.tag_name)
        .map((release) => ({
            version: normalizeVersion(release.tag_name ?? ''),
            title: (release.name ?? '').trim() || normalizeVersion(release.tag_name ?? ''),
            publishedAt: release.published_at ?? '',
            url: release.html_url ?? '',
            prerelease: !!release.prerelease,
            body: release.body ?? '',
        }))
        .filter((note) => note.version)
        .sort((left, right) => compareVersions(right.version, left.version))
    writeCache(notes)
    return notes
}

const LINK_PATTERN = /\[([^\]]+)\]\(([^)]+)\)/g

function cleanInline(text: string): string {
    return text
        .replace(/<!--.*?-->/g, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(LINK_PATTERN, '$1')
        .replace(/[*_~]+/g, '')
        .replace(/`+/g, '')
        .replace(/^\s*>\s*/, '')
        .trim()
}

/**
 * Turns a release body into flat blocks instead of shipping a Markdown
 * renderer: release notes here are headings, bullets and short paragraphs.
 */
export function parseReleaseBody(body: string): ReleaseBlock[] {
    const blocks: ReleaseBlock[] = []
    for (const rawLine of body.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('<!--')) continue
        if (/^#{1,6}\s/.test(line)) {
            const text = cleanInline(line.replace(/^#{1,6}\s+/, ''))
            if (text) blocks.push({ kind: 'heading', text })
            continue
        }
        const bullet = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line)
        if (bullet) {
            const text = cleanInline(bullet[1])
            if (text) blocks.push({ kind: 'bullet', text })
            continue
        }
        if (/^[<|]/.test(line)) continue
        const text = cleanInline(line)
        if (text) blocks.push({ kind: 'text', text })
    }
    return blocks
}

/** Releases strictly newer than `current` and no newer than `latest`. */
export function releasesSince(
    notes: ReleaseNote[],
    current: string,
    latest: string,
): ReleaseNote[] {
    return notes.filter(
        (note) =>
            compareVersions(note.version, current) > 0 &&
            compareVersions(note.version, latest) <= 0,
    )
}

export function isNewerThan(version: string, current: string): boolean {
    return compareVersions(version, current) > 0
}
