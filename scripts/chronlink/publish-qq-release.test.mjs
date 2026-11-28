import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
    buildQQMessage,
    resolveConfig,
    sendViaOfficial,
    sendViaOneBot,
} from './publish-qq-release.mjs'

process.env.GITHUB_REPOSITORY = 'MaoKeDei/ChronLink'

const installer = {
    id: 1,
    name: 'ChronLink_1.11.2_x64_modern-setup.exe',
    size: 12 * 1024 * 1024,
    browser_download_url:
        'https://github.com/MaoKeDei/ChronLink/releases/download/v1.11.2/ChronLink_1.11.2_x64_modern-setup.exe',
}

function fixture(changes = { fixed: [{ 'zh-CN': '修复品牌图损坏', 'en-US': 'Fixed brand image' }] }) {
    return {
        release: {
            id: 42,
            tag_name: 'v1.11.2',
            draft: false,
            published_at: '2026-11-28T00:00:00Z',
            assets: [installer],
        },
        announcement: { version: '1.11.2', changes, notes: null },
    }
}

test('builds a Chinese QQ message with installer links', () => {
    const { release, announcement } = fixture()
    const built = buildQQMessage(release, announcement, { repository: 'MaoKeDei/ChronLink' })
    assert.match(built.message, /竹络 ChronLink v1\.11\.2 已发布/)
    assert.match(built.message, /修复：\n· 修复品牌图损坏/)
    assert.match(built.message, /Windows x64（12\.0 MB）/)
    assert.match(
        built.message,
        /https:\/\/dl\.camzy\.tech\/dist\/1\.11\.2\/ChronLink_1\.11\.2_x64_modern-setup\.exe/,
    )
    assert.ok(built.message.length <= 900, `message too long: ${built.message.length}`)
})

test('truncates a long changelog but keeps the download links', () => {
    const changes = {
        fixed: Array.from({ length: 40 }, (_, index) => ({
            'zh-CN': `修复条目 ${index} `.repeat(3).trim(),
            'en-US': `Fixed ${index}`,
        })),
    }
    const { release, announcement } = fixture(changes)
    const built = buildQQMessage(release, announcement, { repository: 'MaoKeDei/ChronLink' })
    assert.ok(built.message.length <= 900, `message too long: ${built.message.length}`)
    assert.match(built.message, /完整更新日志/)
    assert.match(built.message, /releases\/download/)
})

test('rejects a release without a Windows x64 installer', () => {
    const { release, announcement } = fixture()
    release.assets = [
        {
            ...installer,
            name: 'ChronLink_1.11.2_arm64_modern-setup.exe',
            browser_download_url:
                'https://github.com/MaoKeDei/ChronLink/releases/download/v1.11.2/ChronLink_1.11.2_arm64_modern-setup.exe',
        },
    ]
    assert.throws(() => buildQQMessage(release, announcement, { repository: 'MaoKeDei/ChronLink' }), /Windows x64/)
})

test('resolveConfig picks onebot, official, then disabled', () => {
    assert.equal(resolveConfig({}).mode, 'disabled')
    assert.equal(resolveConfig({ QQ_ONEBOT_URL: 'https://bot.local', QQ_GROUP_ID: '123456' }).mode, 'onebot')
    assert.equal(
        resolveConfig({
            QQ_BOT_APP_ID: 'app',
            QQ_BOT_CLIENT_SECRET: 'secret',
            QQ_GROUP_OPENID: 'openid',
        }).mode,
        'official',
    )
})

test('sendViaOneBot posts an empty-string-segment-free text message', async () => {
    const calls = []
    const fetchImpl = async (url, init) => {
        calls.push({ url, init })
        return new Response(JSON.stringify({ status: 'ok', data: { message_id: 7 } }), { status: 200 })
    }
    const result = await sendViaOneBot(
        { baseUrl: 'https://bot.local/', token: 't', groupId: '123456789', message: 'hello' },
        fetchImpl,
    )
    assert.equal(result.messageId, 7)
    assert.equal(calls[0].url, 'https://bot.local/send_group_msg')
    assert.equal(calls[0].init.headers.Authorization, 'Bearer t')
    assert.deepEqual(JSON.parse(calls[0].init.body).message, [{ type: 'text', data: { text: 'hello' } }])
})

test('sendViaOfficial follows the documented v2 request shape', async () => {
    const calls = []
    const fetchImpl = async (url, init) => {
        calls.push({ url, init })
        if (url.includes('getAppAccessToken'))
            return new Response(JSON.stringify({ access_token: 'acc', expires_in: 7200 }), { status: 200 })
        return new Response(JSON.stringify({ id: 'msg-1', timestamp: '2026-11-28T16:00:00+08:00' }), { status: 200 })
    }
    const result = await sendViaOfficial(
        { appId: 'app', clientSecret: 'secret', groupOpenId: 'openid-1', message: 'hi', msgId: 'ROBOT1.0_x' },
        fetchImpl,
    )
    assert.equal(result.messageId, 'msg-1')
    assert.equal(result.passive, true)
    assert.deepEqual(
        calls.map((call) => call.url),
        [
            'https://bots.qq.com/app/getAppAccessToken',
            'https://api.bot.qq.com/v2/groups/openid-1/messages',
        ],
    )
    const sent = JSON.parse(calls[1].init.body)
    assert.equal(sent.msg_type, 0)
    assert.equal(sent.content, 'hi')
    assert.equal(sent.msg_id, 'ROBOT1.0_x')
    assert.ok(Number.isInteger(sent.msg_seq) && sent.msg_seq > 0)
    assert.equal(calls[1].init.headers.Authorization, 'QQBot acc')
    assert.match(calls[1].init.headers['Content-Type'], /charset=utf-8/)
})

test('sendViaOfficial retries without URLs when the group forbids them', async () => {
    const contents = []
    let sent = 0
    const fetchImpl = async (url, init) => {
        if (url.includes('getAppAccessToken'))
            return new Response(JSON.stringify({ access_token: 'acc' }), { status: 200 })
        const body = JSON.parse(init.body)
        contents.push(body.content)
        sent++
        if (sent === 1)
            return new Response(JSON.stringify({ code: 40054010, message: '不允许发送URL' }), { status: 400 })
        return new Response(JSON.stringify({ id: 'msg-2' }), { status: 200 })
    }
    const result = await sendViaOfficial(
        { appId: 'app', clientSecret: 'secret', groupOpenId: 'group-1', message: '下载 https://example.com/a.exe' },
        fetchImpl,
    )
    assert.equal(result.stripped, true)
    assert.ok(contents[1].includes('下载'))
    assert.ok(!contents[1].includes('https://'))
})
