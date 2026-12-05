/**
 * 新手 AI 伙伴的前端状态：启动次数、是否已被用户关掉自动打开、已完成的
 * 引导步骤，以及和 Rust 侧 `ai_companion_*` 命令的对接。
 *
 * 判断逻辑刻意保守：只有当用户几乎没有实例、或启动次数很少时才自动弹出
 * 一次；老玩家永远只在主动点击时才看到它。
 */
import { list } from '@/helpers/instance'
import { invoke, isTauri } from '@/helpers/invoke'
import { get_java_versions } from '@/helpers/jre'

const STORAGE_KEY = 'chronlink-companion-v1'

/** 引导宿主广播当前步骤，伙伴据此显示对应的提示。 */
export const COMPANION_OOBE_EVENT = 'chronlink-oobe-step'

export interface CompanionOobeContext {
    /** 当前引导步骤 id；null 表示引导界面已关闭。 */
    stepId: string | null
}
const MAX_AUTO_OPEN_LAUNCHES = 3

/** 新手模式全程带教；熟练模式不弹任何提示，但入口还在。 */
export type CompanionMode = 'novice' | 'pro'

export interface CompanionPrefs {
    /** 记录到过多少“不同一次”的启动（同一会话只加一次）。 */
    launches: number
    /** 用户选择“我已熟悉，别再自动打开”。 */
    autoOpenDisabled: boolean
    /** 已经走过的引导步骤 id。 */
    completedSteps: string[]
    /** 自动弹出过的次数，用来保证只打扰一次。 */
    autoOpened: number
    /** 引导流程里选定的模式；null 表示还没问过。 */
    mode: CompanionMode | null
}

export interface CompanionModelInfo {
    provider_id: string
    provider_name: string
    model_id: string
    model_name: string
}

export interface CompanionChatMessage {
    role: 'user' | 'assistant'
    content: string
}

export type CompanionTopicId = 'java' | 'instance' | 'modpack' | 'multiplayer' | 'crash' | 'update'

export interface CompanionTopic {
    id: CompanionTopicId
    /** 提问里的关键字，命中后直接给本地标准答案。 */
    keywords: string[]
    /** 命中后跳转的页面，可空。 */
    route?: string
}

/** 本地话题库：内容放在 i18n 里（`companion.topic.<id>.answer`）。 */
export const COMPANION_TOPICS: CompanionTopic[] = [
    {
        id: 'java',
        keywords: ['java', 'jdk', '运行环境', '脚本', '找不到 java'],
        route: '/settings/environment',
    },
    {
        id: 'instance',
        keywords: ['创建', '实例', '新建', '下载游戏', '装游戏', '游戏版本'],
        route: '/',
    },
    {
        id: 'modpack',
        keywords: ['整合包', 'mod', '模组', '光影', '资源包'],
        route: '/browse/modpack',
    },
    {
        id: 'multiplayer',
        keywords: ['联机', '房间', '邀请码', '陶瓦', 'terracotta', '朋友'],
        route: '/multiplayer',
    },
    {
        id: 'crash',
        keywords: ['崩溃', '报错', '闪退', '日志', '打不开'],
    },
    {
        id: 'update',
        keywords: ['更新', '升级', '新版本', '版本号'],
    },
]

function emptyPrefs(): CompanionPrefs {
    return {
        launches: 0,
        autoOpenDisabled: false,
        completedSteps: [],
        autoOpened: 0,
        mode: null,
    }
}

function parsePrefs(raw: string | null): CompanionPrefs {
    if (!raw) return emptyPrefs()
    try {
        const value = JSON.parse(raw) as Partial<CompanionPrefs>
        return {
            launches: Number.isFinite(value.launches) ? Number(value.launches) : 0,
            autoOpenDisabled: value.autoOpenDisabled === true,
            completedSteps: Array.isArray(value.completedSteps)
                ? value.completedSteps.filter((id): id is string => typeof id === 'string')
                : [],
            autoOpened: Number.isFinite(value.autoOpened) ? Number(value.autoOpened) : 0,
            mode: value.mode === 'novice' || value.mode === 'pro' ? value.mode : null,
        }
    } catch {
        return emptyPrefs()
    }
}

function companionStorage(): Storage | null {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null
    } catch {
        return null
    }
}

export function loadCompanionPrefs(): CompanionPrefs {
    return parsePrefs(companionStorage()?.getItem(STORAGE_KEY) ?? null)
}

export function saveCompanionPrefs(prefs: CompanionPrefs): void {
    try {
        companionStorage()?.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
        // 存不下就算了，伙伴本身的可用性不依赖这条记录。
    }
}

export function getCompanionMode(): CompanionMode | null {
    return loadCompanionPrefs().mode
}

/**
 * 引导流程记录的答案。选熟练模式就是“别来打扰我”，直接关掉自动弹出；
 * 选新手模式会让伙伴在引导过程中一路跟随。
 */
export function setCompanionMode(mode: CompanionMode): CompanionPrefs {
    const prefs = loadCompanionPrefs()
    prefs.mode = mode
    if (mode === 'pro') prefs.autoOpenDisabled = true
    saveCompanionPrefs(prefs)
    return prefs
}

export function recordCompanionLaunch(): CompanionPrefs {
    const prefs = loadCompanionPrefs()
    prefs.launches += 1
    saveCompanionPrefs(prefs)
    return prefs
}

export function disableCompanionAutoOpen(): CompanionPrefs {
    const prefs = loadCompanionPrefs()
    prefs.autoOpenDisabled = true
    saveCompanionPrefs(prefs)
    return prefs
}

export function toggleCompanionStep(id: string): CompanionPrefs {
    const prefs = loadCompanionPrefs()
    if (prefs.completedSteps.includes(id)) {
        prefs.completedSteps = prefs.completedSteps.filter((step) => step !== id)
        saveCompanionPrefs(prefs)
        return prefs
    }
    return markCompanionStepDone(id)
}

export function markCompanionStepDone(id: string): CompanionPrefs {
    const prefs = loadCompanionPrefs()
    if (!prefs.completedSteps.includes(id)) {
        prefs.completedSteps.push(id)
        saveCompanionPrefs(prefs)
    }
    return prefs
}

/** 是否应该主动弹出：用户明确关过就永远不弹，且只弹一次。 */
export function shouldAutoOpenCompanion(prefs: CompanionPrefs, instanceCount: number): boolean {
    if (prefs.mode === 'pro') return false
    if (prefs.autoOpenDisabled || prefs.completedSteps.length > 0) return false
    if (prefs.autoOpened >= 1) return false
    return instanceCount === 0 || prefs.launches <= MAX_AUTO_OPEN_LAUNCHES
}

export function noteCompanionAutoOpened(): CompanionPrefs {
    const prefs = loadCompanionPrefs()
    prefs.autoOpened += 1
    saveCompanionPrefs(prefs)
    return prefs
}

export function matchCompanionTopic(question: string): CompanionTopic | null {
    const text = question.toLowerCase()
    let best: { topic: CompanionTopic; score: number } | null = null
    for (const topic of COMPANION_TOPICS) {
        const score = topic.keywords.filter((keyword) =>
            text.includes(keyword.toLowerCase()),
        ).length
        if (score > 0 && (!best || score > best.score)) best = { topic, score }
    }
    return best?.topic ?? null
}

export async function getCompanionModel(): Promise<CompanionModelInfo | null> {
    try {
        return await invoke<CompanionModelInfo | null>('plugin:ai|ai_companion_availability')
    } catch {
        return null
    }
}

export async function askCompanion(
    history: CompanionChatMessage[],
    context: string,
    lang: string,
): Promise<string> {
    return await invoke<string>('plugin:ai|ai_companion_ask', { history, context, lang })
}

/** 给模型的启动器现状，只读，不含任何账号信息。 */
export async function buildCompanionContext(extra: string[] = []): Promise<string> {
    const lines: string[] = []
    try {
        const instances = await list()
        lines.push(`已安装实例：${instances.length} 个`)
        if (instances.length > 0) {
            const names = instances.slice(0, 5).map((instance) => instance.name)
            lines.push(`实例名：${names.join('、')}`)
        }
    } catch {
        // 读不到就不写，模型不需要它也能回答通用问题。
    }
    try {
        const javaVersions = await get_java_versions()
        lines.push(`已检测 Java：${Array.isArray(javaVersions) ? javaVersions.length : 0} 个`)
    } catch {
        // 忽略
    }
    lines.push(`操作系统：${typeof navigator !== 'undefined' ? navigator.platform : '未知'}`)
    lines.push(`界面语言：${typeof navigator !== 'undefined' ? navigator.language : '未知'}`)
    lines.push(...extra)
    return lines.join('\n')
}

/** 竹络账号是否已登录（登录后才有云端 AI 额度）。 */
export async function miaokeCloudAvailable(): Promise<boolean> {
    if (!isTauri()) return false
    try {
        const profile = await invoke<{ signedIn?: boolean }>('plugin:miaoke|miaoke_account')
        return Boolean(profile?.signedIn)
    } catch {
        return false
    }
}

/** 没有本地模型时，用竹络账号的云端额度回答。 */
export async function askMiaokeCloud(prompt: string): Promise<string> {
    const reply = await invoke<{ answer: string }>('plugin:miaoke|miaoke_ai_chat', { prompt })
    return reply.answer
}
