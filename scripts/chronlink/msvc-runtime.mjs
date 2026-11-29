// 定位本机 MSVC 运行库（vcruntime140 / vcruntime140_1 / msvcp140）的目录，
// 供 NSIS 把它们和 ChronLinkInstallerUI.exe 一起放进 $PLUGINSDIR。
//
// 背景：installer-ui 一旦动态链接到 MSVC 运行库，没装 VC++ 运行库的机器
// 会直接弹「找不到 VCRUNTIME140_1.dll」并中止安装。仅靠 +crt-static 不够稳
// （桌面 CI 只有 ubuntu job，Windows 侧从未被验证），所以需要这层兜底。
import fs from 'node:fs'
import path from 'node:path'

const RUNTIME_DLLS = ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll']

/** 在候选目录里挑一个至少含 vcruntime140.dll 的目录，返回找到的文件名集合 */
function inspect(candidate) {
    if (!candidate || !fs.existsSync(candidate)) return null
    try {
        const entries = fs.readdirSync(candidate)
        const found = RUNTIME_DLLS.filter((name) =>
            entries.some((entry) => entry.toLowerCase() === name),
        )
        // vcruntime140.dll 是硬需求；_1 / msvcp140 有就带上
        if (!found.includes('vcruntime140.dll')) return null
        return { dir: candidate, found }
    } catch {
        return null
    }
}

function execQuiet(file, args) {
    try {
        // eslint-disable-next-line no-undef
        const { execFileSync } = require('node:child_process')
        return execFileSync(file, args, { encoding: 'utf8', timeout: 60_000 })
    } catch {
        return ''
    }
}

/** 从 Visual Studio 安装目录的 VC\Redist\MSVC\* 里找最新的 x64 CRT 目录 */
function fromVisualStudio() {
    const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
    const candidates = []
    const vswhere = path.join(programFilesX86, 'Microsoft Visual Studio\\Installer\\vswhere.exe')
    const installRoots = []
    if (fs.existsSync(vswhere)) {
        const out = execQuiet(vswhere, [
            '-latest',
            '-products',
            '*',
            '-requires',
            'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
            '-property',
            'installationPath',
            '-format',
            'value',
        ])
        for (const line of out.split(/\r?\n/)) if (line.trim()) installRoots.push(line.trim())
    }
    for (const root of [
        ...installRoots,
        ...[
            'C:\\Program Files\\Microsoft Visual Studio\\2022\\Enterprise',
            'C:\\Program Files\\Microsoft Visual Studio\\2022\\Professional',
            'C:\\Program Files\\Microsoft Visual Studio\\2022\\Community',
            'C:\\Program Files\\Microsoft Visual Studio\\2022\\BuildTools',
            'C:\\Program Files (x86)\\Microsoft Visual Studio\\2019\\BuildTools',
        ],
    ]) {
        const redist = path.join(root, 'VC\\Redist\\MSVC')
        if (!fs.existsSync(redist)) continue
        for (const version of fs.readdirSync(redist)) {
            for (const flavour of fs.readdirSync(path.join(redist, version))) {
                if (!/^Microsoft\.VC14\d\.CRT$/i.test(flavour)) continue
                candidates.push(path.join(redist, version, flavour, 'x64'))
            }
        }
    }
    return candidates
}

/** Windows SDK 里也随包带一份 UCRT/CRT 的 x64 redist（Visual Studio 未装 redist 时的备选） */
function fromSdkRedist() {
    const kits = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
    const root = path.join(kits, 'Windows Kits\\10\\Redist\\ucrt')
    const candidates = []
    if (!fs.existsSync(root)) return candidates
    for (const version of fs.readdirSync(root)) candidates.push(path.join(root, version, 'x64'))
    return candidates
}

function fromRustToolchain() {
    // rustup 的 MSVC 工具链不带运行库；这里只是留个位置，方便以后自定义分发
    return []
}

function fromSystem32() {
    return [path.join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32')]
}

/**
 * @returns {{dir: string, found: string[]} | null} 找到的运行库目录
 */
export function findMsvcRuntimeDir() {
    if (process.platform !== 'win32') return null
    const ordered = [
        process.env.CHRONLINK_CRT_DLL_DIR,
        ...fromVisualStudio(),
        ...fromSdkRedist(),
        ...fromRustToolchain(),
        ...fromSystem32(),
    ]
    for (const candidate of ordered) {
        const hit = inspect(candidate)
        if (hit) return hit
    }
    return null
}

/** 从已知目录直接读 DLL 字节，用于架构校验 */
export function readRuntimeDlls(directory) {
    return RUNTIME_DLLS.flatMap((name) => {
        const file = path.join(directory, name)
        return fs.existsSync(file) ? [{ name, path: file, bytes: fs.readFileSync(file) }] : []
    })
}

export { RUNTIME_DLLS }
