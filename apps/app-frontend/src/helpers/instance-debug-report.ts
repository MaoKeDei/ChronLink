/**
 * 实例「排查」页的数据组装：把日志、崩溃分析、游戏信息和内容清单收进一个
 * zip，交给用户自己保存或发给别人看。
 *
 * 所有文本在进包之前都会再过一遍脱敏：后端读日志时已经抹掉了账号凭据，
 * 这里再补一层本地路径、用户名和 IP，避免玩家把自家目录结构发到群里。
 */
import { getVersion } from '@tauri-apps/api/app'
import { strToU8, zipSync } from 'fflate'

import { get_projects } from '@/helpers/instance'
import { invoke } from '@/helpers/invoke'
import { get_logs } from '@/helpers/logs'

export type DebugReportInstance = {
    id: string
    name: string
    game_version: string
    loader: string
    loader_version?: string | null
}

export type DebugReportArchive = {
    bytes: Uint8Array
    entryNames: string[]
}

const WINDOWS_USER_PATH = /([A-Za-z]:\\+Users\\+)([^\\/\r\n"']+)/gi
const UNIX_USER_PATH = /(\/(?:home|Users)\/)([^/\s"']+)/g
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
const SECRET_PAIR = /\b(password|passwd|token|secret|api[_-]?key|session(?:id)?)\b\s*[:=]\s*\S+/gi

/// 抹掉路径里的用户名、IPv4 地址和形如 password=... 的键值对。
export function redactDebugText(text: string): string {
    return text
        .replace(WINDOWS_USER_PATH, (_match, prefix: string) => `${prefix}<user>`)
        .replace(UNIX_USER_PATH, (_match, prefix: string) => `${prefix}<user>`)
        .replace(IPV4, '<ip>')
        .replace(SECRET_PAIR, (_match, key: string) => `${key}=<redacted>`)
}

function safeEntryName(name: string): string {
    return name.replace(/[\\/]/g, '_').replace(/^\.+/, '_')
}

/// 已安装内容的清单，按目录分组，供「复制内容清单」和调试包共用。
export async function buildContentList(
    instanceId: string,
    instance: DebugReportInstance,
): Promise<string> {
    let projects: Record<string, { enabled?: boolean }> = {}
    try {
        projects = await get_projects(instanceId, 'cache_only')
    } catch {
        projects = {}
    }

    const groups = new Map<string, string[]>()
    for (const [filename, content] of Object.entries(projects)) {
        const folder = filename.includes('/') ? filename.split('/')[0] : '根目录'
        const list = groups.get(folder) ?? []
        list.push(content?.enabled === false ? `${filename}（已禁用）` : filename)
        groups.set(folder, list)
    }

    const lines = [
        `实例：${instance.name}`,
        `游戏版本：${instance.game_version}`,
        `加载器：${instance.loader}${instance.loader_version ? ` ${instance.loader_version}` : ''}`,
        `已安装内容：${Object.keys(projects).length} 项`,
        '',
    ]

    if (groups.size === 0) {
        lines.push('（读不到已安装内容，可能是实例没有内容或索引尚未生成）')
        return lines.join('\n')
    }

    for (const folder of [...groups.keys()].sort()) {
        lines.push(`${folder}/`)
        for (const entry of groups.get(folder) ?? []) {
            lines.push(`  ${entry}`)
        }
        lines.push('')
    }

    return lines.join('\n')
}

async function collectCrashAnalysis(instanceId: string): Promise<string | null> {
    try {
        const analysis = await invoke('plugin:logs|logs_analyze_crash', { instanceId })
        return redactDebugText(JSON.stringify(analysis, null, 2))
    } catch {
        return null
    }
}

/// 组装调试内容：report.txt + 全部日志 + 崩溃分析（如果有）。zip 和日志平台
/// 上传共用同一份文本，避免两处各拼一遍导致内容不一致。
export async function buildDebugReportFiles(
    instance: DebugReportInstance,
): Promise<Record<string, string>> {
    const files: Record<string, string> = {}

    const contentList = await buildContentList(instance.id, instance)
    const version = await getVersion().catch(() => 'unknown')
    const report = [
        '竹络 ChronLink 实例调试信息',
        `导出时间：${new Date().toISOString()}`,
        `客户端版本：${version}`,
        '',
        contentList,
    ].join('\n')

    files['report.txt'] = redactDebugText(report)

    let logs: Array<{ filename: string; output?: string | null }> = []
    try {
        logs = await get_logs(instance.id, false)
    } catch {
        logs = []
    }

    for (const log of logs) {
        if (!log?.filename || !log.output) continue
        files[`logs/${safeEntryName(log.filename)}`] = redactDebugText(log.output)
    }

    const analysis = await collectCrashAnalysis(instance.id)
    if (analysis) {
        files['crash-analysis.json'] = analysis
    }

    return files
}

/// 组装调试包：把上面的文本打成 zip。
export async function buildDebugReportArchive(
    instance: DebugReportInstance,
): Promise<DebugReportArchive> {
    const texts = await buildDebugReportFiles(instance)
    const files: Record<string, Uint8Array> = {}
    for (const [name, text] of Object.entries(texts)) {
        files[name] = strToU8(text)
    }

    return {
        bytes: zipSync(files, { level: 6 }),
        entryNames: Object.keys(texts),
    }
}

/// 建议的文件名，带上实例名和日期，方便在下载目录里认出来。
export function debugReportFileName(instanceName: string): string {
    const stamp = new Date().toISOString().slice(0, 10)
    const safe = instanceName.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) || 'instance'
    return `${safe}-debug-${stamp}.zip`
}
