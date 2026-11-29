export type AnnouncementLocale = 'en-US' | 'zh-CN'

export type AnnouncementChangeType =
    'added' | 'changed' | 'deprecated' | 'removed' | 'fixed' | 'security'

export type LocalizedAnnouncementText = Readonly<Record<AnnouncementLocale, string>>

export type AnnouncementChange = LocalizedAnnouncementText

export type LauncherAnnouncement = {
    readonly id: string
    readonly version: string
    readonly publishedAt: string
    readonly title: LocalizedAnnouncementText
    readonly changes: Readonly<
        Partial<Record<AnnouncementChangeType, readonly AnnouncementChange[]>>
    >
    readonly notes?: LocalizedAnnouncementText
    readonly externalUrl?: string
}

export const ANNOUNCEMENT_CHANGE_TYPES: readonly AnnouncementChangeType[] = [
    'added',
    'changed',
    'deprecated',
    'removed',
    'fixed',
    'security',
]

export const launcherAnnouncements: readonly LauncherAnnouncement[] = [
    {
        id: 'launcher-1.12.0',
        version: '1.12.0',
        publishedAt: '2026-11-29',
        title: {
            'en-US': '竹络 ChronLink 1.12.0',
            'zh-CN': '竹络 ChronLink 1.12.0',
        },
        changes: {
            fixed: [
                {
                    'en-US':
                        'The Windows installer no longer needs the Microsoft Visual C++ runtime. Machines without it used to fail with "VCRUNTIME140_1.dll was not found" before the installer window even opened.',
                    'zh-CN':
                        'Windows 安装器不再依赖微软 VC++ 运行库。此前没装运行库的机器会在安装界面出现前就报「找不到 VCRUNTIME140_1.dll」并退出。',
                },
                {
                    'en-US':
                        'The release workflow can notify the update server again: the Cloudflare rule that skipped the challenge only covered the managed ruleset, so GitHub Actions still got a verification page.',
                    'zh-CN':
                        '发版流程可以正常通知更新服务器了：此前 Cloudflare 的放行规则只覆盖了托管规则集，GitHub Actions 仍会被拦在验证页。',
                },
            ],
            added: [
                {
                    'en-US':
                        'Before a launch, a pre-flight check lists blocking problems (wrong Java, memory beyond what the machine has) and warnings (too little memory for the mod count), with a shortcut to the Java and performance settings.',
                    'zh-CN':
                        '启动前会先做一次预检：区分「必须处理」（Java 版本不对、分配内存超过本机）和「注意」（模组多却内存偏小），并可一键跳到 Java 与性能设置。',
                },
                {
                    'en-US':
                        'Every launch saves a rollback point (config files plus the mod list). After a crash the dialog can restore it and moves mods added since then into quarantine.',
                    'zh-CN':
                        '每次启动都会留下一个回滚点（配置文件加模组列表）。崩溃弹窗里可以直接恢复，之后新增的模组会被移入隔离区，不会直接删掉。',
                },
                {
                    'en-US':
                        'Settings → Updates shows the release notes for every version between yours and the newest one, and says how many versions you are behind.',
                    'zh-CN':
                        '设置 → 更新新增「版本更新说明」：列出你的版本到最新版本之间每一版的改动，并直接告诉你落后了几个版本。',
                },
                {
                    'en-US':
                        'Terracotta multiplayer is built in. Open the Player → Multiplayer page, host by starting your world and opening it to LAN, then share the room code; guests type the code and the room appears in their server list. The official binary ships with the installer, so no extra download is needed.',
                    'zh-CN':
                        '内置陶瓦联机（Terracotta）。打开「玩家 → 多人联机」页：房主进入存档并「对局域网开放」后点创建房间拿到邀请码；加入方输入邀请码即可。官方二进制已随安装包一起发布，不用再额外下载。',
                },
                {
                    'en-US':
                        'New players get an AI companion: a small panel at the bottom right walks through Java, creating an instance, modpacks and multiplayer, answers free-form questions with the AI model configured in settings, and six common questions work without any model. It opens itself once for someone with no instances, and a "I know my way around, stop opening this" button silences it for good, so experienced players are never nagged.',
                    'zh-CN':
                        '新增「AI 伙伴」：右下角一个小面板带新手走完 Java、创建实例、整合包、联机四步，自由提问交给设置里已启用的 AI 模型回答，六个常见问题不装模型也能看。对一个实例都没有的新用户只自动弹出一次，点「我熟悉了，别再自动打开」就永久静音，老玩家不会被反复打扰。',
                },
                {
                    'en-US':
                        'Setup now opens with one question: new here, or know your way around? Newcomers pick the guided mode, and the AI companion follows the whole setup, explaining account, import, Java and appearance step by step, then stays in the bottom-right corner for later problems. Experienced players pick the familiar mode and the companion never appears unless they open it themselves.',
                    'zh-CN':
                        '引导流程一开始会先问一句：新手还是老玩家？选「我是新手」，AI 伙伴会跟着整段设置，把账户、导入、Java、外观每一步解释清楚，之后常驻右下角随时答疑；选「我熟悉这套」则完全不出现，除非自己点开。之后想改，设置 → 关于 → 重看引导 会再问一次。',
                },
                {
                    'en-US':
                        'Terracotta is bundled as the unmodified official binary (AGPL-3.0, by Burning_TNT); the licence text, the version we ship and the source link sit in the app resources and the multiplayer page names the author.',
                    'zh-CN':
                        '陶瓦联机以官方未经修改的二进制形式随包分发（AGPL-3.0，作者 Burning_TNT）；许可证全文、随包版本号与源码地址放在应用资源目录，联机页也会标出作者与源码链接。',
                },
            ],
        },
    },
    {
        id: 'launcher-1.11.5',
        version: '1.11.5',
        publishedAt: '2026-11-29',
        title: {
            'en-US': '竹络 ChronLink 1.11.5',
            'zh-CN': '竹络 ChronLink 1.11.5',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'Settings → Updates now measures every download source (latency and throughput) and shows which one is fastest, so a broken mirror is visible before an update needs it.',
                    'zh-CN':
                        '设置 → 更新新增「下载源健康」：实测每个下载源的延迟与吞吐，直接标出当前最快的一条，镜像出问题在更新之前就能看见。',
                },
                {
                    'en-US':
                        'The instance log page has a crash diagnosis card: it reads the newest crash report and launch log, names the likely cause, the mods mentioned in the error, and what changed since the last successful launch.',
                    'zh-CN':
                        '实例日志页新增崩溃诊断卡片：读取最新崩溃报告和启动日志，给出最可能的原因、报错点名的模组，以及上次成功启动后的文件变更。',
                },
                {
                    'en-US':
                        'Worlds can be backed up from the Worlds tab. Backups are listed with time and size, can be deleted individually, and the newest 10 per world are kept automatically.',
                    'zh-CN':
                        '存档页可以直接备份世界：备份列表显示时间和体积、支持单条删除，每个存档自动保留最近 10 份。',
                },
                {
                    'en-US':
                        'Backups older than 30 days can be cleared in one action, with the total count and size shown above the list.',
                    'zh-CN': '可一键清理 30 天前的备份，列表上方显示总份数与总占用。',
                },
            ],
        },
        notes: {
            'en-US': 'The download-source probe requests at most 256 KiB per source.',
            'zh-CN': '下载源测速每个源最多拉取 256 KiB 样本。',
        },
    },
    {
        id: 'launcher-1.11.4',
        version: '1.11.4',
        publishedAt: '2026-11-28',
        title: {
            'en-US': '竹络 ChronLink 1.11.4',
            'zh-CN': '竹络 ChronLink 1.11.4',
        },
        changes: {
            fixed: [
                {
                    'en-US':
                        'Update checks fall through to Cloudflare mirrors when the primary update server is unreachable, so a blocked edge node no longer breaks version detection.',
                    'zh-CN':
                        '主更新服务器不可达时，更新检查会自动回落到 Cloudflare 镜像，单个边缘节点被阻断不会再导致检查更新直接失败。',
                },
            ],
        },
        notes: {
            'en-US':
                'Each endpoint gets 12 seconds; the launcher logs every failed endpoint so the cause is visible in the update log.',
            'zh-CN':
                '每个端点最多等待 12 秒，失败的端点会写进日志，排查时能直接看到是哪个地址不通。',
        },
    },
    {
        id: 'launcher-1.11.3',
        version: '1.11.3',
        publishedAt: '2026-11-28',
        title: {
            'en-US': '竹络 ChronLink 1.11.3',
            'zh-CN': '竹络 ChronLink 1.11.3',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'World Explorer is now a standalone tool in Labs, with an install card that detects the local copy, installs the latest build and launches it directly.',
                    'zh-CN':
                        '世界查看器在实验室中成为独立工具：新增卡片，可检测本地安装、一键安装最新版本并直接启动。',
                },
                {
                    'en-US':
                        'World Explorer releases are read from the cloud manifest, so new tool builds ship without a launcher update.',
                    'zh-CN': '世界查看器版本改为读取云端清单，工具发版后无需再更新启动器。',
                },
            ],
            changed: [
                {
                    'en-US':
                        'Launcher updates pick the fastest download source: the primary CDN and the GitHub mirror are probed before downloading, and the primary is kept if every probe fails.',
                    'zh-CN':
                        '启动器更新会在下载前实测主源与 GitHub 备用源的吞吐，自动选用最快的一个；全部探测失败时仍走主源。',
                },
            ],
        },
    },
    {
        id: 'launcher-1.11.2',
        version: '1.11.2',
        publishedAt: '2026-11-28',
        title: {
            'en-US': '竹络 ChronLink 1.11.2',
            'zh-CN': '竹络 ChronLink 1.11.2',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'The bundled world viewer is now ChronLink World Explorer: renamed executable and folder, our sticker icon, and a one-click install that downloads and checksum-verifies the new package.',
                    'zh-CN':
                        '内置世界查看器更名为「ChronLink World Explorer」：可执行文件与目录同名、换用本站贴纸图标，一键安装会下载并校验新包。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'The bundled brand image was a Base64 text file rather than a PNG, so every launcher icon failed to load. It is now a real PNG and all icons render again.',
                    'zh-CN':
                        '内置品牌图此前是 Base64 文本而非真 PNG，导致启动器所有图标加载失败；现已换成真实 PNG，图标恢复正常。',
                },
                {
                    'en-US':
                        'The About page no longer claims an upstream maintainer fork; it states that 竹络 ChronLink is built on the Modrinth codebase with GPL-3.0 attribution kept intact.',
                    'zh-CN':
                        '关于页不再写成上游维护分支，改为「竹络 ChronLink 是基于 Modrinth 代码库开发。上游版权与署名依据 GPL-3.0 予以保留。」',
                },
                {
                    'en-US':
                        'Source, issue and star links now point at MaoKeDei/ChronLink instead of the retired upstream repository.',
                    'zh-CN':
                        '源码、Issues、Star 等链接统一指向 MaoKeDei/ChronLink，不再指向已归档的上游仓库。',
                },
            ],
        },
    },
    {
        id: 'launcher-1.11.2-beta.6',
        version: '1.11.2-beta.6',
        publishedAt: '2026-11-27',
        title: {
            'en-US': '竹络 ChronLink 1.11.2-beta.6',
            'zh-CN': '竹络 ChronLink 1.11.2-beta.6',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'The seed-map world picker can now hand an instance over to an external world viewer: one click downloads it from our CDN, verifies the archive checksum, unpacks it into the launcher data folder and opens the instance saves.',
                    'zh-CN':
                        '种子地图的世界选择器支持把实例交给外部世界查看器：一键从我们的 CDN 下载、校验存档包哈希、解压到启动器数据目录，并直接打开该实例的存档。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'Relaxed the titlebar pill tolerance so subpixel rounding on a cold layout no longer fails the visual check.',
                    'zh-CN': '放宽标题栏胶囊的亚像素容差，避免冷启动布局取整导致视觉测试误报。',
                },
            ],
        },
    },
    {
        id: 'launcher-1.11.2-beta.5',
        version: '1.11.2-beta.5',
        publishedAt: '2026-11-27',
        title: {
            'en-US': '竹络 ChronLink 1.11.2-beta.5',
            'zh-CN': '竹络 ChronLink 1.11.2-beta.5',
        },
        changes: {
            removed: [
                {
                    'en-US':
                        'Removed macOS builds, packaging, entitlements and update channels. The launcher now ships Windows (x64 and ARM64) and Linux only.',
                    'zh-CN':
                        '移除 macOS 构建、打包、签名权限与更新通道，启动器现在只提供 Windows（x64 与 ARM64）和 Linux。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'Fixed the first run opening in the dark theme instead of the light theme the launcher ships.',
                    'zh-CN': '修复首次启动进入深色主题的问题，现在按发布配置使用浅色主题。',
                },
                {
                    'en-US':
                        'Fixed the download pill in the titlebar overflowing its button with long instance names and larger text sizes.',
                    'zh-CN': '修复实例名较长、字号放大时标题栏下载胶囊内容溢出按钮的问题。',
                },
            ],
        },
    },
    {
        id: 'launcher-1.11.2-beta.4',
        version: '1.11.2-beta.4',
        publishedAt: '2026-11-21',
        title: {
            'en-US': '竹络 ChronLink 1.11.2-beta.4',
            'zh-CN': '竹络 ChronLink 1.11.2-beta.4',
        },
        changes: {
            fixed: [
                {
                    'en-US': 'Fixed low-contrast text in the Easter egg modal.',
                    'zh-CN': '修复彩蛋弹窗中文本对比度异常、难以阅读的问题。',
                },
                {
                    'en-US':
                        'Fixed the light theme restoring incorrect surface and text colors after a reload.',
                    'zh-CN': '修复重载后浅色主题恢复时界面与文本颜色不正确的问题。',
                },
            ],
        },
    },
    {
        id: 'launcher-1.11.2-beta.2',
        version: '1.11.2-beta.2',
        publishedAt: '2026-11-20',
        title: {
            'en-US': '竹络 ChronLink 1.11.2-beta.2',
            'zh-CN': '竹络 ChronLink 1.11.2-beta.2',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'Added file associations for .litematic, .schem, and .schematic files, with options to open schematics in Schematic Workshop.',
                    'zh-CN':
                        '新增 .litematic、.schem 和 .schematic 文件关联，支持将投影文件交给投影工坊打开。',
                },
                {
                    'en-US': 'Added document icons for modpack and schematic files.',
                    'zh-CN': '新增整合包和投影文件的文档图标。',
                },
                {
                    'en-US':
                        'Added a local, read-only observability MCP for inspecting recent diagnostic events, metrics, and spans.',
                    'zh-CN':
                        '新增本地只读可观测性 MCP，可供 AI 客户端查看近期诊断事件、指标和执行记录。',
                },
                {
                    'en-US': 'Added CurseForge CDN fallback addresses to generic modpack exports.',
                    'zh-CN': '通用整合包导出新增 CurseForge CDN 备用下载地址。',
                },
            ],
            changed: [
                {
                    'en-US':
                        'Improved launcher update downloads by testing available distribution nodes and choosing a responsive node.',
                    'zh-CN': '优化启动器更新下载，测试可用分发节点并选择响应较快的节点。',
                },
                {
                    'en-US':
                        'Improved startup by deferring recovery and maintenance work until after the first frame is displayed.',
                    'zh-CN': '优化启动过程，将恢复和维护工作延后到首帧显示之后。',
                },
                {
                    'en-US':
                        'Improved instance navigation by reusing detail snapshots and reducing repeated library refreshes.',
                    'zh-CN': '优化实例页面切换，复用实例详情快照并减少实例库重复刷新。',
                },
                {
                    'en-US':
                        'Improved tooltip positioning when controls move, resize, or scroll out of view.',
                    'zh-CN': '优化控件移动、缩放或滚出视野时的提示位置与显示行为。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'Fixed linked PCL CE instances failing to launch because of version arguments, libraries, or runtime dependency selection.',
                    'zh-CN':
                        '修复关联的 PCL CE 实例因版本参数、库文件或运行时依赖选择而无法启动的问题。',
                },
                {
                    'en-US': 'Fixed the Home page failing to load while offline.',
                    'zh-CN': '修复断网时主页无法加载的问题。',
                },
                {
                    'en-US':
                        'Fixed importing unmanaged instances from an older 竹络 ChronLink data directory.',
                    'zh-CN': '修复从旧竹络数据目录导入非托管实例的问题。',
                },
                {
                    'en-US':
                        'Fixed loader version catalogs ignoring the configured metadata mirror settings.',
                    'zh-CN': '修复加载器版本列表未遵循元数据镜像设置的问题。',
                },
                {
                    'en-US':
                        'Fixed NeoForge server libraries not using configured download mirrors.',
                    'zh-CN': '修复 NeoForge 服务器库文件未使用已配置下载镜像的问题。',
                },
                {
                    'en-US':
                        'Fixed instance log processing continuing to stall after leaving the Logs tab.',
                    'zh-CN': '修复离开日志页面后，实例日志处理仍可能卡住的问题。',
                },
                {
                    'en-US':
                        'Fixed installed badges disappearing when clearing the selection on the Favorites page.',
                    'zh-CN': '修复在收藏页面清除选择时，已安装标记消失的问题。',
                },
                {
                    'en-US':
                        'Fixed Windows launcher windows reopening outside the reachable screen area.',
                    'zh-CN': '修复 Windows 启动器窗口重新打开时出现在屏幕可访问区域之外的问题。',
                },
                {
                    'en-US':
                        'Fixed a blank window flashing during Windows startup and added retry guidance for startup failures.',
                    'zh-CN':
                        '修复 Windows 启动时短暂闪出空白窗口的问题，并为启动失败提供重试提示。',
                },
                {
                    'en-US':
                        'Fixed tray menus and lightweight-mode sessions becoming inconsistent.',
                    'zh-CN': '修复系统托盘菜单和轻量模式会话状态不一致的问题。',
                },
                {
                    'en-US':
                        'Fixed file association choices not being retained correctly during installation or updates.',
                    'zh-CN': '修复安装或更新时未正确保留文件关联选择的问题。',
                },
                {
                    'en-US':
                        'Fixed the first-run setup title bar overlapping macOS window controls.',
                    'zh-CN': '修复首次启动设置的标题栏与 macOS 窗口控制按钮重叠的问题。',
                },
            ],
        },
    },
]

export function getAnnouncementByVersion(version: string | null | undefined) {
    if (!version) return undefined
    return launcherAnnouncements.find((announcement) => announcement.version === version)
}

export function getAnnouncements(): readonly LauncherAnnouncement[] {
    return launcherAnnouncements
}

export function getLocalizedAnnouncementText(
    text: LocalizedAnnouncementText,
    locale: string,
): string {
    return locale === 'zh-CN' ? text['zh-CN'] : text['en-US']
}
