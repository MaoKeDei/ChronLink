/**
 * Pre-launch checks. Everything here is local: the JVM the launcher would use,
 * the heap it would ask for, and the content the instance would actually load.
 * A launch is only interrupted when continuing would change the outcome the
 * player expects — a mismatched JVM, a vanilla instance full of mods, or a heap
 * larger than the machine can give.
 */

export type PreflightLevel = 'ok' | 'warn' | 'block'

export interface PreflightFacts {
    instanceId: string
    instanceName: string
    gameVersion: string
    loader: string
    /** Major version of the JVM the launch would use, when it could be resolved. */
    javaMajor: number | null
    javaLabel?: string | null
    modCount: number
    allocatedMb: number
    totalMb: number
    availableMb: number
}

export interface PreflightIssue {
    id: string
    level: Exclude<PreflightLevel, 'ok'>
    title: string
    detail: string
}

export interface PreflightResult {
    level: PreflightLevel
    issues: PreflightIssue[]
}

/** Thrown when the player closes the pre-launch dialog without confirming. */
export class PreflightDeclinedError extends Error {
    readonly preflight = true as const

    constructor() {
        super('Launch cancelled at the pre-launch check')
        this.name = 'PreflightDeclinedError'
    }
}

export function isPreflightDeclined(error: unknown): error is PreflightDeclinedError {
    return (
        typeof error === 'object' &&
        error !== null &&
        (error as { name?: string }).name === 'PreflightDeclinedError'
    )
}

function parseGameVersion(version: string): { major: number; minor: number; patch: number } | null {
    const match = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(version.trim())
    if (!match) return null
    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3] ?? 0),
    }
}

/**
 * The Java major version a Minecraft release needs. Snapshot versions such as
 * `24w14a` and unknown formats resolve to `null` so the check stays quiet
 * instead of guessing.
 */
export function requiredJavaMajor(gameVersion: string): number | null {
    const parsed = parseGameVersion(gameVersion)
    if (!parsed) return null
    if (parsed.major !== 1) return null
    const { minor, patch } = parsed
    if (minor >= 21) return 21
    if (minor === 20) return patch >= 5 ? 21 : 17
    if (minor === 19) return patch >= 4 ? 21 : 17
    if (minor === 18) return 17
    if (minor === 17) return 16
    return 8
}

const MODDED_LOADERS = new Set([
    'fabric',
    'quilt',
    'forge',
    'neoforge',
    'cleanroom',
    'legacy_fabric',
    'liteloader',
])

export function isModdedLoader(loader: string): boolean {
    return MODDED_LOADERS.has(loader.toLowerCase())
}

export function evaluatePreflight(facts: PreflightFacts): PreflightResult {
    const issues: PreflightIssue[] = []

    // ── JVM ────────────────────────────────────────────────────────
    const required = requiredJavaMajor(facts.gameVersion)
    if (required !== null && facts.javaMajor !== null) {
        if (facts.javaMajor < required) {
            issues.push({
                id: 'java-too-old',
                level: 'block',
                title: `Java ${facts.javaMajor} 带不动 Minecraft ${facts.gameVersion}`,
                detail: `这个版本需要 Java ${required} 或更高，启动会直接失败。到「设置 → Java 与性能」换一个 Java ${required}。`,
            })
        } else if (facts.javaMajor > required + 4) {
            issues.push({
                id: 'java-too-new',
                level: 'block',
                title: `Java ${facts.javaMajor} 对 Minecraft ${facts.gameVersion} 太新`,
                detail: `这个版本只为 Java ${required} 准备，用 Java ${facts.javaMajor} 通常会报 UnsupportedClassVersionError。换 Java ${required} 再启动。`,
            })
        }
    }

    // ── 内存 ───────────────────────────────────────────────────────
    if (facts.allocatedMb > facts.totalMb && facts.totalMb > 0) {
        issues.push({
            id: 'memory-over-total',
            level: 'block',
            title: `分配内存 ${facts.allocatedMb} MB 超过了本机 ${facts.totalMb} MB`,
            detail: 'JVM 会直接启动失败。把分配内存调小，或改成自动分配。',
        })
    } else if (facts.allocatedMb > facts.availableMb * 0.9 && facts.availableMb > 0) {
        issues.push({
            id: 'memory-over-available',
            level: 'warn',
            title: `当前可用内存只剩 ${facts.availableMb} MB`,
            detail: `分配了 ${facts.allocatedMb} MB，启动后系统可能开始换页，游戏会频繁卡顿甚至被系统杀掉。先关掉一些程序，或降低分配内存。`,
        })
    }
    if (facts.allocatedMb > 0 && facts.allocatedMb < 2048) {
        issues.push({
            id: 'memory-low',
            level: isModdedLoader(facts.loader) ? 'warn' : 'warn',
            title: `只分配了 ${facts.allocatedMb} MB 内存`,
            detail: isModdedLoader(facts.loader)
                ? '整合包和大量模组很容易把这点内存耗尽，报 OutOfMemory 时先加内存。'
                : '原版能跑，但加载区块和光影会明显吃力。建议至少 2048 MB。',
        })
    }

    // ── 内容 ───────────────────────────────────────────────────────
    if (facts.modCount > 0 && !isModdedLoader(facts.loader)) {
        issues.push({
            id: 'vanilla-with-mods',
            level: 'block',
            title: `原版实例里有 ${facts.modCount} 个模组`,
            detail: '原版不会加载 mods 目录里的任何东西，等于白装。要么换成 Fabric/Forge 实例，要么把这些模组删掉。',
        })
    }
    if (
        facts.modCount > 0 &&
        isModdedLoader(facts.loader) &&
        facts.allocatedMb > 0 &&
        facts.allocatedMb < 4096
    ) {
        const suggested = Math.min(facts.totalMb, Math.max(4096, 4096 + facts.modCount * 20))
        if (suggested > facts.allocatedMb) {
            issues.push({
                id: 'memory-modded-small',
                level: 'warn',
                title: `${facts.modCount} 个模组配 ${facts.allocatedMb} MB 内存`,
                detail: `这类实例建议至少 ${suggested} MB，否则启动慢、加载世界时容易崩。`,
            })
        }
    }

    const level: PreflightLevel = issues.some((issue) => issue.level === 'block')
        ? 'block'
        : issues.length
          ? 'warn'
          : 'ok'
    return { level, issues }
}

type PreflightPrompt = (result: PreflightResult, facts: PreflightFacts) => Promise<boolean>

let prompt: PreflightPrompt | null = null

/** The shell owns the dialog; the launcher core only asks whether to continue. */
export function registerPreflightPrompt(handler: PreflightPrompt | null): void {
    prompt = handler
}

/**
 * Returns `true` when the launch may continue. Without a registered dialog
 * (tests, headless tooling) nothing is interrupted.
 */
export async function confirmPreflight(
    result: PreflightResult,
    facts: PreflightFacts,
): Promise<boolean> {
    if (result.level === 'ok' || !result.issues.length) return true
    if (!prompt) return true
    return await prompt(result, facts)
}
