import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import {
    app,
    output,
    requireFile,
    requireProfile,
    root,
    run,
    sha256,
    version,
} from './desktop-build-utils.mjs'

const { values } = parseArgs({
    options: {
        profile: { type: 'string', default: process.env.CHRONLINK_BUILD_PROFILE || 'release' },
        target: { type: 'string' },
        'installer-only': { type: 'boolean' },
    },
})
const profile = values.profile
if (!values['installer-only'] || process.env.CI) requireProfile(profile)
if (values['installer-only']) {
    // 安装器 UI 是从 NSIS 里释放到 $PLUGINSDIR 再直接执行的独立 exe，
    // 动态链接 MSVC 运行库时，没装 VC++ 运行库的机器会以
    // "找不到 VCRUNTIME140_1.dll" 崩掉，安装流程随即中止。
    // 静态链接 CRT 后该 exe 只依赖系统 DLL，不再需要用户预装运行库。
    // 环境变量 RUSTFLAGS 会覆盖 .cargo/config.toml 的 rustflags，
    // 因此这里要显式带上 Windows 的栈参数。
    const rustflags =
        process.platform === 'win32'
            ? '-C link-args=/STACK:16777220 -C target-feature=+crt-static'
            : undefined
    run(
        'cargo',
        ['build', '--locked', '--profile', profile, '--package', 'chronlink-installer-ui'],
        {
            env: rustflags ? { ...process.env, RUSTFLAGS: rustflags } : process.env,
        },
    )
    // 静态链接是否真的生效，直接看 PE 导入表里的 DLL 名：
    // 只要还留着 VCRUNTIME140 字样，就说明仍旧依赖用户预装运行库。
    if (process.platform === 'win32' && rustflags) {
        const uiBinary = path.join(root, 'target', profile, 'chronlink-installer-ui.exe')
        requireFile(uiBinary)
        const imports = fs.readFileSync(uiBinary, 'latin1')
        if (/VCRUNTIME140|MSVCP140/.test(imports)) {
            // 不在这里硬失败：Windows 打包阶段会把 vcruntime140 / vcruntime140_1 /
            // msvcp140 一起塞进安装器的 $PLUGINSDIR（见 nsis/hooks.nsi 的
            // AxlStageRuntimeDlls），缺文件的机器仍能跑起来。日志里保留警告，
            // 方便后续确认 +crt-static 是否真的生效。
            console.warn(
                'installer UI still imports the MSVC runtime; static CRT linking did not take effect, ' +
                    'falling back to bundling the runtime DLLs into $PLUGINSDIR',
            )
        }
    }
} else {
    const resources = process.env.CHRONLINK_BUILD_RESOURCES
    if (!resources)
        throw new Error('CHRONLINK_BUILD_RESOURCES must point to prepared build resources')
    run(process.execPath, [
        'scripts/chronlink/prepare-build-resources.mjs',
        '--consume',
        '--output',
        resources,
    ])
    const target = values.target
    if (target && !/^[a-z0-9_-]+$/.test(target)) throw new Error('Invalid target triple')
    const targetDirectory = path.join(root, 'target', ...(target ? [target] : []), profile)
    const binary = path.join(
        targetDirectory,
        `ChronLink${process.platform === 'win32' ? '.exe' : ''}`,
    )
    const args = ['tauri', 'build', '--ci', '--no-bundle', '--config', 'tauri-release.conf.json']
    if (target) args.push('--target', target)
    args.push('--', '--locked', '--profile', profile)
    run('pnpm', args, { cwd: app })
    requireFile(binary)
    fs.writeFileSync(
        path.join(targetDirectory, 'chronlink-build.json'),
        `${JSON.stringify(
            {
                schema: 1,
                commit: output('git', ['rev-parse', 'HEAD']),
                version: version(),
                profile,
                target: target || output('rustc', ['-vV']).match(/^host: (.+)$/m)[1],
                binarySha256: sha256(binary),
                resources: JSON.parse(
                    fs.readFileSync(path.join(resources, 'manifest.json'), 'utf8'),
                ).source,
            },
            null,
            2,
        )}\n`,
    )
}
