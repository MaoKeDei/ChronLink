// 把陶瓦联机（Terracotta）的官方二进制作为内置资源备好。
//
// 许可：Terracotta 采用 AGPL-3.0-or-later，并允许“以打包方式包含未经修改的
// 二进制形式而不链接”被使用而不传染；因此这里原样分发官方产物，不动一行源码，
// 同时随包附上 LICENSE 与源码地址。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { app, root, sha256 } from './desktop-build-utils.mjs'

/** 固定版本，升级时同步更新这里和下面的哈希 */
export const TERRACOTTA_VERSION = '0.4.2'

const PINNED_SHA256 = {
    'windows-x86_64': '07ebe139e3ca5f74576e58b1a96efe59abdfbe148d3f1a49bfdca8b6f70745f0',
}

const GITEE = 'https://gitee.com/burningtnt/Terracotta/releases/download'
const GITHUB = 'https://github.com/burningtnt/Terracotta/releases/download'
const LICENSE_URL = 'https://raw.githubusercontent.com/burningtnt/Terracotta/master/LICENSE'
const SOURCE_URL = 'https://github.com/burningtnt/Terracotta'

export function terracottaPlatformKey() {
    const { platform, arch } = process
    if (platform === 'win32') return arch === 'arm64' ? 'windows-arm64' : 'windows-x86_64'
    if (platform === 'darwin') return arch === 'arm64' ? 'macos-arm64' : 'macos-x86_64'
    if (platform === 'linux') return arch === 'arm64' ? 'linux-arm64' : 'linux-x86_64'
    throw new Error(`unsupported platform for terracotta: ${platform}/${arch}`)
}

async function download(url) {
    const response = await fetch(url, { redirect: 'follow' })
    if (!response.ok) throw new Error(`${response.status} ${url}`)
    return Buffer.from(await response.arrayBuffer())
}

function extractTarGz(archive) {
    // Node 没有内置 tar，用系统 tar（Windows runner 自带 bsdtar）。
    const workdir = fs.mkdtempSync(path.join(root, 'target/terracotta-extract-'))
    const archiveFile = path.join(workdir, 'pkg.tar.gz')
    fs.writeFileSync(archiveFile, archive)
    const outDir = path.join(workdir, 'out')
    fs.mkdirSync(outDir, { recursive: true })
    // Windows 上如果传绝对路径（D:\\...），Git Bash 的 GNU tar 会把盘符当成远程主机。
    // 改成在 workdir 里用相对文件名解包，bsdtar / GNU tar 都适用。
    const result = spawnSync('tar', ['-xzf', path.basename(archiveFile), '-C', path.basename(outDir)], {
        encoding: 'utf8',
        cwd: workdir,
    })
    if (result.status !== 0)
        throw new Error(`tar failed (${result.status}): ${result.stderr ?? ''}`)
    return { outDir, files: fs.readdirSync(outDir), workdir }
}

/**
 * 确保 apps/app/resources/terracotta 下存在二进制、版本文件与许可说明。
 * 已存在且版本一致时直接返回，不重复下载。
 */
export async function ensureTerracottaResource({ force = false } = {}) {
    const platform = terracottaPlatformKey()
    const targetDir = path.join(app, 'resources/terracotta')
    const binaryName = platform.startsWith('windows') ? 'terracotta.exe' : 'terracotta'
    const binary = path.join(targetDir, binaryName)
    const versionFile = path.join(targetDir, 'version.txt')
    const cacheDir = path.join(root, 'target/terracotta-cache')
    const cacheArchive = path.join(cacheDir, `terracotta-${TERRACOTTA_VERSION}-${platform}.tar.gz`)
    fs.mkdirSync(targetDir, { recursive: true })
    fs.mkdirSync(cacheDir, { recursive: true })

    if (
        !force &&
        fs.existsSync(binary) &&
        fs.existsSync(versionFile) &&
        fs.readFileSync(versionFile, 'utf8').trim() === TERRACOTTA_VERSION
    ) {
        console.log(`[terracotta] resource up to date (${TERRACOTTA_VERSION}, ${platform})`)
        return { binary, version: TERRACOTTA_VERSION, platform }
    }

    const artifact = `terracotta-${TERRACOTTA_VERSION}-${platform}-pkg.tar.gz`
    let archive
    if (fs.existsSync(cacheArchive)) {
        archive = fs.readFileSync(cacheArchive)
    } else {
        const urls = [
            `${GITEE}/v${TERRACOTTA_VERSION}/${artifact}`,
            `${GITHUB}/v${TERRACOTTA_VERSION}/${artifact}`,
        ]
        let lastError
        for (const url of urls) {
            try {
                archive = await download(url)
                break
            } catch (error) {
                lastError = error
            }
        }
        if (!archive) throw new Error(`could not download terracotta: ${lastError}`)
        fs.writeFileSync(cacheArchive, archive)
    }

    const digest = createHash('sha256').update(archive).digest('hex')
    const expected = PINNED_SHA256[platform]
    if (expected && digest !== expected) {
        throw new Error(`terracotta ${platform} hash mismatch: expected ${expected}, got ${digest}`)
    }
    console.log(`[terracotta] ${platform} ${TERRACOTTA_VERSION} sha256 ${digest}`)

    const { outDir, files, workdir } = extractTarGz(archive)
    try {
        for (const file of files) {
            const lower = file.toLowerCase()
            const isMainBinary =
                lower.endsWith('.exe') || lower === 'terracotta' || lower.startsWith('terracotta-')
            const destination = isMainBinary ? binary : path.join(targetDir, file)
            fs.copyFileSync(path.join(outDir, file), destination)
            if (!isMainBinary) console.log(`[terracotta] staged ${file}`)
        }
    } finally {
        fs.rmSync(workdir, { recursive: true, force: true })
    }
    fs.writeFileSync(versionFile, `${TERRACOTTA_VERSION}\n`)

    // 许可与版权信息：AGPL 要求随分发提供许可证与源码获取方式。
    const licenseFile = path.join(targetDir, 'LICENSE.txt')
    if (force || !fs.existsSync(licenseFile)) {
        try {
            fs.writeFileSync(licenseFile, await download(LICENSE_URL))
        } catch (error) {
            console.warn(`[terracotta] could not fetch LICENSE: ${error}`)
        }
    }
    fs.writeFileSync(
        path.join(targetDir, 'THIRD-PARTY-NOTICES.txt'),
        [
            'Terracotta | 陶瓦联机',
            `版本：${TERRACOTTA_VERSION}（${platform}，官方未修改二进制）`,
            '作者：Burning_TNT',
            `源码：${SOURCE_URL}`,
            '许可：GNU Affero General Public License v3.0 or later（见同目录 LICENSE.txt）',
            '',
            '本程序以「打包包含未经修改的二进制形式、不与本项目链接」的方式分发，',
            '依据 Terracotta 的 AGPL 例外条款；相关版权归原作者所有。',
            '',
        ].join('\n'),
    )
    if (!fs.existsSync(binary))
        throw new Error(`terracotta binary missing after extract: ${binary}`)
    console.log(`[terracotta] bundled into ${binary} (${sha256(binary)})`)
    return { binary, version: TERRACOTTA_VERSION, platform }
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const { values } = parseArgs({
        options: { force: { type: 'boolean', default: false } },
    })
    await ensureTerracottaResource({ force: values.force })
}
