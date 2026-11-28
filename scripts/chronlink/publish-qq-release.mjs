import { execFileSync } from 'node:child_process'
import { stripTypeScriptTypes } from 'node:module'
import { setTimeout } from 'node:timers/promises'

import { githubRepository, isMain, releaseVersion, verifyRelease } from './release-utils.mjs'

const MiB = 1024 * 1024
/** QQ 单条文本消息太长会在客户端折叠或被服务端截断，这里留出安全边界。 */
const maxMessageLength = 900

export async function loadAnnouncement(source, tag) {
    const version = releaseVersion(tag)
    const catalog = await import(
        `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`
    )
    const announcement = catalog.getAnnouncementByVersion(version)
    if (!announcement) throw new Error(`No bundled announcement found for release ${version}`)
    return announcement
}

export function updateServerDownloadUrl(tag, filename) {
    return `https://dl.camzy.tech/dist/${encodeURIComponent(releaseVersion(tag))}/${encodeURIComponent(filename)}`
}

export function isWindowsInstaller(asset) {
    return /_modern-setup\.exe$/i.test(asset.name)
}

export function buildQQMessage(release, announcement, { repository } = {}) {
    const tag = release.tag_name
    verifyRelease(release, tag, { published: true })
    if (announcement.version !== releaseVersion(tag))
        throw new Error('Announcement version mismatch')
    if (!Number.isSafeInteger(release.id) || release.id <= 0) throw new Error('Invalid release ID')
    const installers = release.assets.filter(isWindowsInstaller)
    if (!installers.some((asset) => /x64/i.test(asset.name)))
        throw new Error('Release is missing a Windows x64 installer')

    const labels = {
        added: '新增',
        changed: '变更',
        deprecated: '弃用',
        removed: '移除',
        fixed: '修复',
        security: '安全',
    }
    const header = `【竹络 ChronLink ${tag} 已发布】`
    const body = []
    for (const [category, label] of Object.entries(labels)) {
        const changes = announcement.changes?.[category]
        if (!changes?.length) continue
        body.push(`${label}：`)
        for (const change of changes) {
            const text = change?.['zh-CN']?.trim()
            if (text) body.push(`· ${text}`)
        }
        body.push('')
    }
    const notes = announcement.notes?.['zh-CN']?.trim()
    if (notes) body.push(`说明：${notes}`, '')

    const releaseUrl = `https://github.com/${repository}/releases/tag/${encodeURIComponent(tag)}`
    const download = ['下载：']
    for (const asset of installers) {
        if (!Number.isSafeInteger(asset.size) || asset.size <= 0)
            throw new Error(`Invalid installer metadata: ${asset.name}`)
        const arch = /arm64|aarch64/i.test(asset.name) ? 'ARM64' : 'x64'
        download.push(`· Windows ${arch}（${(asset.size / MiB).toFixed(1)} MB）`)
        download.push(`  更新服务器 ${updateServerDownloadUrl(tag, asset.name)}`)
        download.push(`  GitHub ${asset.browser_download_url}`)
    }
    const tail = `${download.join('\n')}\n\n完整更新日志：${releaseUrl}`

    const compose = (lines, omitted) =>
        [header, '', ...lines, omitted ? '…（更新日志较长，完整版见下方链接）' : '', tail]
            .join('\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
    const bodyLines = [...body]
    while (bodyLines.at(-1) === '') bodyLines.pop()
    let omitted = false
    let message = compose(bodyLines, false)
    while (message.length > maxMessageLength && bodyLines.length > 1) {
        bodyLines.pop()
        while (bodyLines.at(-1) === '') bodyLines.pop()
        omitted = true
        message = compose(bodyLines, true)
    }
    return { tag, installers, message, releaseUrl }
}

export class QQApiError extends Error {
    constructor(status, data) {
        const code = data?.code ?? data?.err_code ?? 'unknown'
        const detail = data?.message ?? data?.raw ?? ''
        const trace = data?.trace_id ? ` trace_id=${data.trace_id}` : ''
        super(`QQ API request failed (HTTP ${status}, code ${code})${detail ? `: ${detail}` : ''}${trace}`)
        this.status = status
        this.code = code
        this.data = data
    }
}

/** 官方文档要求的请求头：Bearer 走 QQBot，字符集显式声明 utf-8。 */
async function request(url, { method = 'POST', headers = {}, payload } = {}, fetchImpl = fetch) {
    let response
    try {
        response = await fetchImpl(url, {
            method,
            headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
            body: payload ? JSON.stringify(payload) : undefined,
            signal: AbortSignal.timeout(30000),
        })
    } catch {
        throw new Error('QQ API network request failed')
    }
    const text = await response.text()
    let data = {}
    try {
        data = text ? JSON.parse(text) : {}
    } catch {
        data = { raw: text.slice(0, 200) }
    }
    if (!response.ok) throw new QQApiError(response.status, data)
    return data
}

/** OneBot v11 HTTP：自建 NapCat / LLOneBot / Lagrange 等实现。 */
export async function sendViaOneBot({ baseUrl, token, groupId, message }, fetchImpl = fetch) {
    const url = baseUrl.replace(/\/+$/, '')
    if (!/^https?:\/\//.test(url)) throw new Error('QQ_ONEBOT_URL must be an http(s) URL')
    if (!/^\d{5,12}$/.test(String(groupId))) throw new Error('Invalid QQ_GROUP_ID')
    const data = await request(
        `${url}/send_group_msg`,
        {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            payload: { group_id: Number(groupId), message: [{ type: 'text', data: { text: message } }] },
        },
        fetchImpl,
    )
    if (data.status && data.status !== 'ok') throw new Error(`OneBot reported status ${data.status}`)
    return { mode: 'onebot', messageId: data.data?.message_id }
}

/**
 * QQ 官方机器人（文档 https://bot.qq.com/wiki/develop/api-v2/autogen/api/v2_groups_group_openid_messages.post.html）
 * - 端点 POST /v2/groups/{group_openid}/messages，Bearer 头为 `QQBot <access_token>`
 * - msg_type=0 + content 为纯文本；msg_id 不填即主动消息，填写则为 60 分钟内的被动回复
 * - 同一 msg_id + msg_seq 会判重（40054005），因此每次调用生成新的 msg_seq
 * - 40054010 表示该场景不允许发送 URL，此时退化为不含链接的纯文本再试一次
 */
export async function sendViaOfficial(
    { appId, clientSecret, groupOpenId, message, msgId, apiBase = 'https://api.bot.qq.com' },
    fetchImpl = fetch,
) {
    if (!appId || !clientSecret) throw new Error('QQ_BOT_APP_ID and QQ_BOT_CLIENT_SECRET are required')
    if (!groupOpenId) throw new Error('QQ_GROUP_OPENID is required')
    const tokenData = await request(
        'https://bots.qq.com/app/getAppAccessToken',
        { payload: { appId, clientSecret } },
        fetchImpl,
    )
    const accessToken = tokenData.access_token
    if (!accessToken) throw new Error('QQ access token request returned no token')

    const send = (content) => {
        const payload = { msg_type: 0, content, msg_seq: randomInt(1, 1_000_000) }
        if (msgId) payload.msg_id = msgId
        return request(
            `${apiBase.replace(/\/+$/, '')}/v2/groups/${encodeURIComponent(groupOpenId)}/messages`,
            { headers: { Authorization: `QQBot ${accessToken}` }, payload },
            fetchImpl,
        )
    }
    try {
        const data = await send(message)
        return { mode: 'official', messageId: data.id, passive: Boolean(msgId) }
    } catch (error) {
        if (error instanceof QQApiError && String(error.code) === '40054010')
            return { mode: 'official', messageId: (await send(stripUrls(message))).id, passive: Boolean(msgId), stripped: true }
        throw error
    }
}

function stripUrls(text) {
    return text
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[ \t]+$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

function randomInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1))
}

export function resolveConfig(env = process.env) {
    const onebot = {
        baseUrl: env.QQ_ONEBOT_URL,
        token: env.QQ_ONEBOT_TOKEN,
        groupId: env.QQ_GROUP_ID,
    }
    const official = {
        appId: env.QQ_BOT_APP_ID,
        clientSecret: env.QQ_BOT_CLIENT_SECRET,
        groupOpenId: env.QQ_GROUP_OPENID,
        // 填了 msg_id 就走 60 分钟内的被动回复，避免主动消息每月 4 条的限制。
        msgId: env.QQ_MSG_ID,
        apiBase: env.QQ_API_BASE,
    }
    if (onebot.baseUrl && onebot.groupId) return { mode: 'onebot', onebot }
    if (official.appId && official.clientSecret && official.groupOpenId)
        return { mode: 'official', official }
    return { mode: 'disabled' }
}

export async function publishQQRelease({ message, config = resolveConfig(), fetchImpl = fetch, sleep = setTimeout }) {
    if (config.mode === 'disabled') return { sent: 0, skipped: 1 }
    let lastError
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            if (config.mode === 'onebot')
                return { sent: 1, skipped: 0, ...(await sendViaOneBot({ ...config.onebot, message }, fetchImpl)) }
            return { sent: 1, skipped: 0, ...(await sendViaOfficial({ ...config.official, message }, fetchImpl)) }
        } catch (error) {
            lastError = error
            if (attempt < 2) await sleep(2000 * (attempt + 1))
        }
    }
    throw lastError
}

if (isMain(import.meta.url)) {
    const [tag, mode] = process.argv.slice(2)
    if (!tag || (mode && mode !== '--dry-run'))
        throw new Error('Usage: node publish-qq-release.mjs <tag> [--dry-run]')
    releaseVersion(tag)
    const repository = githubRepository()
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 8 * MiB })
    const ref = `refs/tags/${tag}`
    const announcement = await loadAnnouncement(
        git('show', `${ref}:apps/app-frontend/src/announcements/catalog.ts`),
        tag,
    )
    const gh = (endpoint) =>
        JSON.parse(execFileSync('gh', ['api', endpoint], { encoding: 'utf8', maxBuffer: 8 * MiB }))
    const release = gh(`repos/${repository}/releases/tags/${encodeURIComponent(tag)}`)
    release.assets = []
    for (let page = 1; ; page++) {
        const assets = gh(
            `repos/${repository}/releases/${release.id}/assets?per_page=100&page=${page}`,
        )
        release.assets.push(...assets)
        if (assets.length < 100) break
    }
    const built = buildQQMessage(release, announcement, { repository })
    if (mode === '--dry-run') {
        console.log(JSON.stringify({ message: built.message, installers: built.installers.map((a) => a.name), mode: resolveConfig().mode }, null, 2))
        process.exit(0)
    }
    const config = resolveConfig()
    if (config.mode === 'disabled') {
        console.log('::notice::QQ notifications are disabled. Configure QQ_ONEBOT_URL + QQ_GROUP_ID (or the QQ_BOT_* secrets).')
        process.exit(0)
    }
    const result = await publishQQRelease({ message: built.message, config })
    console.log(`QQ notification sent (${result.mode}, message ${result.messageId ?? 'n/a'})`)
}
