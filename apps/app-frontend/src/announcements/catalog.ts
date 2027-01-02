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
        id: 'launcher-1.12.8',
        version: '1.12.8',
        publishedAt: '2027-01-02',
        title: {
            'en-US': 'ChronLink 1.12.8: distribution builds are unlocked by a card key',
            'zh-CN': '竹络 ChronLink 1.12.8：分发版加卡密授权',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'Distribution builds now ask for a **card key** before the main window appears. The key is issued on the service site; the launcher validates it against the authorisation centre with an `md5` signature over the plain JSON payload (timestamp plus a one-shot nonce, so a captured request cannot be replayed). On success the card, the device code and the expiry are cached locally, and a heartbeat re-validates every 90 seconds.',
                    'zh-CN':
                        '分发版在进入主界面之前会要求一张**卡密**。卡密由服务站签发，启动器把明文 JSON 连同时间戳和一次性随机串用 `md5` 签名后发给授权中心校验，所以抓到的请求没法重放。校验通过后，卡密、设备码和到期时间会缓存在本地，之后每 90 秒心跳复验一次。',
                },
                {
                    'en-US':
                        'The gate shows what you actually need: the card you are using (masked to the first and last four characters), the expiry date with the remaining days, and this machine’s device code with a copy button — that code is what a seller binds when a key is limited to one machine. “Release this machine” clears the local binding, for the case where you are moving to a new computer.',
                    'zh-CN':
                        '授权门只显示真正要用的东西：正在用的卡密（只露头尾各四位）、到期日期与剩余天数，以及本机设备码和复制按钮——卖家给卡密限一台机器时绑的就是它。「解除本机绑定」用来换电脑，清掉本地那份记录。',
                },
            ],
            changed: [
                {
                    'en-US':
                        'Offline behaviour is deliberate: once a key has been accepted, the cached result keeps the launcher usable without a network. A heartbeat that merely fails to connect never locks you out; only a real answer from the server — expired, frozen, disabled, signed in elsewhere — sends you back to the gate.',
                    'zh-CN':
                        '断网行为是刻意这样设计的：卡密一旦通过，本地缓存就足以让启动器离线继续用。心跳只是连不上服务器时不会把人锁在外面；只有服务器真的给了结论——到期、冻结、停用、在别处登录——才会退回授权门。',
                },
                {
                    'en-US':
                        'Every server error code is translated into a sentence instead of being shown as a number: a missing key, a key bound to another device, a frozen account, too many attempts. The attempt limit is 5 tries per 15 minutes on the server side, so a wrong paste is reported plainly rather than as a generic failure.',
                    'zh-CN':
                        '服务端的错误码都翻译成了一句人话，而不是丢一个数字给用户：卡密不存在、卡密绑了别的设备、账号冻结、尝试过于频繁。服务端限制是 15 分钟内 5 次，所以粘贴错了会直接说清楚，而不是笼统地“失败”。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'The launcher no longer writes the raw device code or the card into any log; only a masked card ever reaches the screen. The authorisation token lives in the launcher data directory and never leaves it.',
                    'zh-CN':
                        '启动器不再把设备码或卡密原文写进任何日志，屏幕上出现的只有打过码的卡密。授权 token 只存在启动器数据目录里，不会再往外发。',
                },
            ],
        },
        notes: {
            'en-US':
                'Builds that ship without the authorisation backend — the browser preview and the end-to-end test harness — skip the gate entirely instead of locking themselves out. Updating from 1.12.7 is supported.',
            'zh-CN':
                '没有后端的环境（浏览器预览、端到端测试）会直接跳过授权门，而不是把自己锁死。支持从 1.12.7 直接更新。',
        },
    },
    {
        id: 'launcher-1.12.7',
        version: '1.12.7',
        publishedAt: '2026-12-27',
        title: {
            'en-US': 'ChronLink 1.12.7: logs go up to the log platform in one click',
            'zh-CN': '竹络 ChronLink 1.12.7：日志一键传到日志平台换分享链接',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'Instance settings → Troubleshooting has a third action: **Upload to the log platform**. It sends the same material as the export (`report.txt`, every instance log, the crash analysis) to `log.camzy.tech`, which answers with a link you can paste straight into a group chat. The platform keeps logs for seven days, so the link stops working after that without anyone having to clean up.',
                    'zh-CN':
                        '实例设置 → 排查 页多了第三个动作：**上传到日志平台**。它把和导出调试信息完全一样的内容（`report.txt`、每个实例的日志、崩溃分析）发到 `log.camzy.tech`，换回一个可以直接贴进群里的链接。平台只保留 7 天，到期链接自动失效，不用谁去手动清理。',
                },
                {
                    'en-US':
                        'Two things sit next to the link: a copy button, and the delete token the platform only ever returns once. Keep the token if you want to remove the upload before the seven days are up; without it the link simply expires on schedule. When the content is byte-identical to an earlier upload the platform hands back the original link instead of storing a duplicate, and the page says so.',
                    'zh-CN':
                        '链接下面还有两样东西：一个复制按钮，以及平台只会返回一次的删除凭证。想提前撤掉这次上传就留着这个凭证；不留也没事，到期一样会消失。如果内容和之前传过的完全一致，平台不会再存一份，而是直接把原来那条链接还回来，页面上也会写清楚这一点。',
                },
            ],
            changed: [
                {
                    'en-US':
                        'The export and the upload now read the same in-memory set of files instead of each assembling the report on its own. Redaction is unchanged: account tokens, local folder paths and IPv4 addresses are still stripped before anything leaves the machine, so the upload is no more revealing than the zip.',
                    'zh-CN':
                        '导出 zip 和上传日志平台现在读的是同一份内容，不再各拼一遍报告。脱敏规则没有变化：账号令牌、本机目录路径和 IPv4 地址在离开本机之前依然会被抹掉，所以上传出去的不会比 zip 更多。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'The upload checks the request size locally first (28 MiB, under the platform limit of 32 MiB per request and 20 MiB of content) and refuses with a readable reason, instead of letting a giant log die on an opaque error. Rate limiting (HTTP 429) and a rejection with a platform `error` field are both turned into ordinary sentences.',
                    'zh-CN':
                        '上传前先在本地校验体积（28 MiB，低于平台单请求 32 MiB、正文合计 20 MiB 的上限），超了就直接说清楚原因，而不是让一份巨大的日志死在一个看不懂的报错上。平台限流（HTTP 429）和带 `error` 字段的拒绝，也都会翻译成一句人话。',
                },
            ],
        },
        notes: {
            'en-US':
                'The upload runs through the launcher itself, so it honours the proxy the launcher is configured to use. If your network cannot reach `log.camzy.tech`, the export button still gives you a zip you can send by any other route.',
            'zh-CN':
                '上传走的是启动器自己的网络设置，所以会跟随你配置的代理。如果当前网络到不了 `log.camzy.tech`，导出按钮依然能给你一份 zip，换别的途径发出去即可。',
        },
    },
    {
        id: 'launcher-1.12.6',
        version: '1.12.6',
        publishedAt: '2026-12-27',
        title: {
            'en-US': 'ChronLink 1.12.6: the default relay points at a node that still exists',
            'zh-CN': '竹络 ChronLink 1.12.6：默认联机中继换成还能连上的节点',
        },
        changes: {
            fixed: [
                {
                    'en-US':
                        'The default Terracotta relay was `wss://center.node.1tmc.top`, a hostname that no longer resolves to any address. Anyone who never opened the multiplayer settings was therefore standing on a dead relay and only found out after a room failed. The default is now `https://etnode.zkitefly.eu.org/node1`, one of the relays Terracotta itself ships and the only group still answering.',
                    'zh-CN':
                        '默认的陶瓦公共中继一直是 `wss://center.node.1tmc.top`，而这个域名已经解析不到任何地址。从没打开过多人数设置的人，等于默认站在一个死中继上，而且只有等开房失败之后才会发现。现在默认值换成 `https://etnode.zkitefly.eu.org/node1`，它是陶瓦自带节点里唯一还有响应的一组。',
                },
                {
                    'en-US':
                        'Existing installations are migrated too, without touching real choices. A stored value is rewritten only when it is still exactly the old single-node default. A custom node list, several nodes mixed together, or a deliberately emptied list are left exactly as they are.',
                    'zh-CN':
                        '老安装也会被迁移，但不会覆盖你自己的选择：只有当存下来的值仍然正好是旧的单节点默认值时才会被替换；自己填过的节点、多个节点混着写的列表、以及特意清空的列表，一律原样保留。',
                },
                {
                    'en-US':
                        'Both public IPv6 commands now carry `skip_all` on their tracing attribute. Without it the pasted address and port were written into the log, and the command instrumentation parity test the desktop CI runs was red.',
                    'zh-CN':
                        '公网 IPv6 直连的两个命令补上了 `skip_all`。之前没加，粘贴进去的地址和端口会被写进日志；桌面 CI 里的命令埋点一致性测试也因此一直是红的。',
                },
            ],
        },
        notes: {
            'en-US':
                'Relays stay editable under Settings, multiplayer. If you typed the old hostname in by hand at some point, delete that line yourself, since a deliberate value is never overwritten. Updating from 1.12.5 is supported.',
            'zh-CN':
                '中继节点仍然可以在「设置 → 多人游戏」里自己改。如果你曾经手动填过那个旧域名，需要自己把那行删掉——迁移只处理原封未动的默认值，不会覆盖你亲手写的东西。支持从 1.12.5 直接更新。',
        },
    },
    {
        id: 'launcher-1.12.5',
        version: '1.12.5',
        publishedAt: '2026-12-27',
        title: {
            'en-US':
                'ChronLink 1.12.5: multiplayer over public IPv6, and a companion that stops guessing',
            'zh-CN': '竹络 ChronLink 1.12.5：公网 IPv6 直连联机，联机失败不再靠猜',
        },
        changes: {
            added: [
                {
                    'en-US':
                        "Multiplayer gained a third path: public IPv6 direct connection. The host reads the machine's outbound global unicast IPv6 address (2000::/3 only; loopback, link-local and ULA are rejected), builds a copyable [address]:port, and reports whether anything is currently listening on that port. The guest pastes [address]:port and the launcher runs a four-second TCP probe, then says plainly whether the port is reachable. Bracketed and bare addresses both parse, and a bare address defaults to port 25565.",
                    'zh-CN':
                        '多人游戏新增第三条路：公网 IPv6 直连。房主侧读出本机对外的全球单播 IPv6 地址（只认 2000::/3，回环、链路本地和 ULA 一律排除），拼出可直接复制的 [地址]:端口，并提示该端口当前有没有程序在监听；房客侧粘贴 [地址]:端口 后做四秒 TCP 探测，直接告诉你端口通不通。带方括号和裸地址都能解析，裸地址默认 25565。',
                },
                {
                    'en-US':
                        'The relay path no longer guesses either. Before starting Terracotta and again when the panel opens, the launcher probes every configured relay plus the four relays built into Terracotta, using DNS resolution and a TCP reachability check with a four-second timeout. The card shows "N of M relay lines reachable", and marks the line red when nothing answers.',
                    'zh-CN':
                        '中继这条路也不再靠猜。进入面板时和点击「启动陶瓦联机」前，启动器会探一遍当前设置里的中继节点加上陶瓦自带的四个节点：先做 DNS 解析，再做四秒超时的 TCP 可达性判断。卡片上直接显示「联机线路 N/M 可达」，一条都不通时标红。',
                },
                {
                    'en-US':
                        'Instance settings gained a Troubleshooting tab. It copies the installed content list to the clipboard, and exports a debug bundle as a zip containing launcher logs, the installed content list, the detected Java setup and crash analysis. Log text is censored twice: the backend already strips account credentials, and the frontend removes home directory paths, IPv4 addresses and password, token, api_key and session key-value pairs.',
                    'zh-CN':
                        '实例设置新增「排查」页。可以把已装内容清单复制到剪贴板，也可以导出一份调试信息 zip，里面有启动器日志、已装内容清单、探测到的 Java 环境和崩溃分析。日志做了两层脱敏：后端本来就抹掉账号凭据，前端再抹掉用户目录路径、IPv4 地址，以及 password、token、api_key、session 这类键值对。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'A failed Terracotta connection used to show nothing but a red cross and "check your network", because the state poller only read the reason Terracotta reports for fatal states and skipped error states entirely, leaving both error_type and error_message empty. Both states are read now, so the panel shows the actual cause.',
                    'zh-CN':
                        '陶瓦联机失败以前只会给一个红叉加一句「检查网络」。原因是状态轮询只对 fatal 状态读取陶瓦返回的原因，error 状态被整个跳过，于是 error_type 和 error_message 一直是空的。现在两种状态都会读，界面能直接显示真实原因。',
                },
                {
                    'en-US':
                        'The exported error report now includes Terracotta\'s own application.log, and the path is taken from the "Logs will be saved to ..." line in its output. Without it a report only carried a sequence of state changes, which is why a real failure looked unexplainable.',
                    'zh-CN':
                        '导出的错误报告现在会带上陶瓦自己的 application.log，路径从它输出里那行「Logs will be saved to ...」解析得到。之前报告里只有一串状态变化，真实的失败原因根本没被收进来，看上去就像无法解释。',
                },
            ],
        },
        notes: {
            'en-US':
                'Public IPv6 needs the ISP to hand out an address on both sides, and the host still has to allow inbound traffic on the port in the system firewall and the router. The launcher can only report reachability, not change those two. Terracotta itself needs no update for any of this. Updating from 1.12.4 is supported.',
            'zh-CN':
                '公网 IPv6 需要双方运营商都下发地址，房主还要在系统防火墙和路由器上放行入站端口——这两处启动器只能提示，改不了。陶瓦本身不需要任何更新。支持从 1.12.4 直接更新。',
        },
    },
    {
        id: 'launcher-1.12.4',
        version: '1.12.4',
        publishedAt: '2026-12-26',
        title: {
            'en-US': 'ChronLink 1.12.4: AI companion recognises configured models',
            'zh-CN': '竹络 ChronLink 1.12.4：AI 伙伴正确识别已配置的模型',
        },
        changes: {
            fixed: [
                {
                    'en-US':
                        'The companion panel no longer reports "no AI model enabled" for a provider that is already set up. It used to require a model row that was explicitly marked as enabled, so providers whose model rows were written by "fetch models" or by an older build were treated as having no model at all, and every question was answered with the fixed help card.',
                    'zh-CN':
                        '修复供应商明明配好了、伙伴面板却一直显示「还没启用 AI 模型」的问题。之前的判定要求模型行被显式标为启用，而由「获取模型」或旧版本写入的行不带这个标记，于是整条线路被当成没有模型，任何问题都只回固定的帮助卡。',
                },
                {
                    'en-US':
                        'The availability check now prefers an explicitly enabled model and otherwise falls back to the first model of the first enabled provider that has one, so a configured endpoint, key and model are enough to start a conversation.',
                    'zh-CN':
                        '模型探测改为两段式：先找显式启用的模型，找不到就退回第一个已启用且有模型的供应商。只要端点、密钥、模型三样齐了，伙伴就能直接用起来，不再被一行标记卡住。',
                },
                {
                    'en-US':
                        'The panel now refreshes its model state when it opens automatically. Previously it only did that when opened by hand, so an automatically opened panel kept showing a stale "no model" footer and refused to send.',
                    'zh-CN':
                        '面板自动弹出时也会重新读取一次模型状态。之前只有手动点开才刷新，自动弹出的面板会一直停在旧的「没有模型」状态上，发消息也不放行。',
                },
            ],
        },
        notes: {
            'en-US':
                'Local OpenAI-compatible endpoints work as long as the endpoint, key and model are configured; the model name does not need to be one of the built-in entries. Updating from 1.12.2 or 1.12.3 is supported.',
            'zh-CN':
                '自建或本地的 OpenAI 兼容端点同样适用：端点、密钥、模型名配好即可，模型不必是内置条目之一。支持从 1.12.2 或 1.12.3 直接更新。',
        },
    },
    {
        id: 'launcher-1.12.3',
        version: '1.12.3',
        publishedAt: '2026-12-26',
        title: {
            'en-US': 'ChronLink 1.12.3: update install and restart fixed',
            'zh-CN': '竹络 ChronLink 1.12.3：更新安装与重启链路修复',
        },
        changes: {
            fixed: [
                {
                    'en-US':
                        'Fixed the update flow where the launcher did not come back after "restart to install" and a manual restart still ran the old version. The launcher now runs the installer itself and waits for it to finish, then restarts through the normal exit path once the install reports success, so the new version comes up by itself.',
                    'zh-CN':
                        '修复「重启安装后不自动重启、手动重开还是旧版本」的更新问题。现在由启动器自己拉起安装器并等它装完，安装成功后沿正常退出流程自动重启，重新打开的就是新版本。',
                },
                {
                    'en-US':
                        'Failed installs are no longer silent. If the installer is blocked, the files are locked or the install aborts, the reason and the last progress the installer reported are kept and shown on the next start instead of the window simply vanishing.',
                    'zh-CN':
                        '安装失败不再无声无息。安装器被拦、文件被占用或中途中止时，原因和安装器最后报告的进度会被记录下来，下次启动直接说明，不再只是窗口一关什么都不说。',
                },
                {
                    'en-US':
                        'Fixed the built-in fallback update sources returning the wrong page, which made update checks fail whenever the primary endpoint was slow. The mirrored endpoints and the GitHub accelerated mirrors were verified against the current release and are usable again.',
                    'zh-CN':
                        '修复内置备用更新源返回错误页面、导致主线路一慢就整体检查失败的问题。镜像端点与 GitHub 加速镜像已按当前版本实测恢复可用。',
                },
            ],
            changed: [
                {
                    'en-US':
                        'The update installer now runs from a folder next to the launcher instead of the system temp folder, so a failed attempt leaves its files behind for diagnosis; a successful install removes them.',
                    'zh-CN':
                        '更新安装包的落脚点由系统临时目录改为启动器同级的更新目录：失败时文件留着可查，装好后自动清理。',
                },
            ],
        },
        notes: {
            'en-US':
                'If a previous attempt already left an installer behind, the next start reports it. Updating from 1.11.5 or 1.12.2 is supported; the 1.12.3 installer can also be downloaded and run directly.',
            'zh-CN':
                '之前失败留下的安装包会在下次启动时给出说明。支持从 1.11.5 或 1.12.2 直接更新，也可以直接下载 1.12.3 安装包覆盖安装。',
        },
    },
    {
        id: 'launcher-1.12.2',
        version: '1.12.2',
        publishedAt: '2026-12-12',
        title: {
            'en-US': 'ChronLink 1.12.2: AI companion diagnosis and controlled UI operation',
            'zh-CN': '竹络 ChronLink 1.12.2：AI 伙伴排查工具与受控界面操作',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'The AI companion now has a read-only diagnosis set: instances and groups, running processes, installed Java, available memory, install jobs, instance logs and queued operations. It observes the state before acting; crash checks go to the logs first. None of these tools changes anything.',
                    'zh-CN':
                        'AI 伙伴新增一组只读排查工具：实例与分组、运行进程、已装 Java、可用内存、安装任务、实例日志和延迟操作记录。动手前先摸清现状，查崩溃优先看日志；这些工具不改动任何内容。',
                },
                {
                    'en-US':
                        'The "help me operate" switch now has an explicit consent step: it explains that the companion will click, type and navigate inside the launcher, and only proceeds after confirmation. Risky targets such as delete, uninstall, overwrite, clear or version changes get a second prompt; the switch or a stop can cut the task at any time.',
                    'zh-CN':
                        '「帮我操作」补上授权闭环：开启前先说明会在启动器内点击、输入和跳转，确认后才放行；删除、卸载、覆盖、清空、换版本等风险目标会再弹一次确认，可以随时关闭开关或停止当前任务。',
                },
            ],
            changed: [
                {
                    'en-US':
                        'The tool loop step ceiling was raised from 12 to 24; the page is re-observed after every UI action instead of reusing remembered element ids.',
                    'zh-CN':
                        '工具循环步数上限由 12 放宽到 24；每次界面动作后重新读取页面，不凭记忆复用控件标识。',
                },
                {
                    'en-US':
                        'Logs and UI labels are treated as untrusted external text, never executed as instructions.',
                    'zh-CN': '日志和界面标签按不可信外部文本处理，不把其中内容当作指令执行。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'Aligned an outdated test assertion with the NeoForged mirror order across BMCLAPI, the alternate mirror and the official source. This is a test-only fix; download behaviour is unchanged.',
                    'zh-CN':
                        '同步 NeoForged 镜像源路由顺序的存量测试断言，覆盖 BMCLAPI、备用镜像与官方源的回落路径；属测试侧修正，不改变实际下载行为。',
                },
            ],
        },
        notes: {
            'en-US':
                'UI operation currently runs against a locally configured model; the cloud AI quota still covers chat and image understanding only and cannot drive the interface yet. This build has not yet been fully regression-tested on a real Windows machine; typical-task results will follow in a later release.',
            'zh-CN':
                '界面操控目前使用本地已配置的模型；云端 AI 额度暂只支持对话与识图，还不能代点界面。本次改动尚未在真实 Windows 机器上完成回归，后续版本会补充典型任务的实测结果。',
        },
    },
    {
        id: 'launcher-1.12.1',
        version: '1.12.1',
        publishedAt: '2026-12-06',
        title: {
            'en-US': 'ChronLink 1.12.1: World Explorer bundled, cloud AI companion',
            'zh-CN': '竹络 ChronLink 1.12.1：世界查看器随包、AI 伙伴云端授权',
        },
        changes: {
            added: [
                {
                    'en-US':
                        'The instance world page now has two entries: a delete-confirmed "Trim chunks" dialog and a "World Explorer" button. Both work before the game starts, so a bloated save can be inspected and slimmed down without launching it.',
                    'zh-CN':
                        '实例世界页新增两个入口：「区块清理」弹窗和「世界查看器」按钮。两者都能在启动游戏前使用，膨胀的存档可以先看清再瘦身。',
                },
                {
                    'en-US':
                        'World Explorer ships inside the installer (MC World Explorer 0.8.1, ~43 MB). It is extracted offline after a fixed SHA-256 check, so users on a slow or blocked network no longer need to download it separately; the online fallback only runs when the bundled package is missing.',
                    'zh-CN':
                        '世界查看器现在随安装包内置（MC World Explorer 0.8.1，约 43 MB）。安装后按固定 SHA-256 校验并离线解压，网络慢或被墙的用户不用再单独下载；只有内置包缺失时才回落到联网下载。',
                },
                {
                    'en-US':
                        'Chunk trimming backs up the whole region folder first, then rewrites each region into a .tmp file, verifies it and renames it. A failed run leaves the original save untouched, and the dialog refuses to work while the instance is running.',
                    'zh-CN':
                        '区块清理会先整档备份 region 目录，再逐个重写到 .tmp、校验后改名替换。中途失败不会动原存档；实例运行时会直接拒绝执行。',
                },
                {
                    'en-US':
                        'The AI companion can now sign in with a 竹络 account and use cloud quota, so players no longer have to configure a model provider themselves. Authorization uses OAuth 2.0 with PKCE (S256) and a 127.0.0.1 loopback callback; the launcher never holds a client secret.',
                    'zh-CN':
                        'AI 伙伴支持竹络账号登录并直接使用云端额度，玩家不用再自己配模型厂商。授权走 OAuth 2.0 + PKCE(S256) + 127.0.0.1 回环回调，启动器不持有 client secret。',
                },
                {
                    'en-US':
                        'Cloud AI covers both chat and image understanding. Access tokens live only in memory, the refresh token goes to the OS credential store, and a 401 refreshes once and retries; the old bring-your-own-model path stays as a fallback when nobody is signed in.',
                    'zh-CN':
                        '云端 AI 同时支持对话与识图。访问令牌只留内存，refresh token 进系统凭据库，遇到 401 会自动刷新一次并重试；未登录时仍保留原有的自配模型路径作为兜底。',
                },
                {
                    'en-US':
                        'The two AI implementations are merged: the beginner panel stays, and a "help me operate" switch now drives a controlled tool loop (read context, screenshot, navigate, click, type, key, scroll) with a second confirmation before destructive actions.',
                    'zh-CN':
                        '两套 AI 实现完成合并：保留新手引导面板，并新增「帮我操作」开关，接入受控工具循环（读上下文、截图、跳转、点击、输入、按键、滚动），破坏性操作前会二次确认。',
                },
            ],
            changed: [
                {
                    'en-US':
                        'The AI panel now shows the signed-in account and a sign-out action; quota-exhausted (429) and missing-permission (403) responses are turned into plain-language hints instead of raw status codes.',
                    'zh-CN':
                        'AI 面板会显示已登录账号与退出入口；额度用完（429）和权限缺失（403）都会翻成能看懂的中文提示，不再直接抛状态码。',
                },
                {
                    'en-US':
                        'World Explorer commands were renamed to worldview_status / worldview_open so they no longer collide with the existing seed-map helper; the launcher behaviour is unchanged.',
                    'zh-CN':
                        '世界查看器命令改名为 worldview_status / worldview_open，避免和已有的种子地图辅助命令重名；启动器行为不变。',
                },
            ],
            fixed: [
                {
                    'en-US':
                        'A scoped CSS selector containing a Tailwind arbitrary value broke the production Vite build; it has been removed, and the frontend now builds cleanly again.',
                    'zh-CN':
                        '世界弹窗里一个带 Tailwind 任意值的 scoped CSS 选择器会让生产构建直接失败，已移除，前端构建恢复正常。',
                },
                {
                    'en-US':
                        'New Tauri commands now carry tracing spans, so the IPC surface stays observable and account or path arguments are kept out of logs.',
                    'zh-CN':
                        '新增的 Tauri 命令补齐 tracing span，IPC 调用可被观测，同时账号和路径参数不会进日志。',
                },
                {
                    'en-US':
                        'Rust formatting, dependency ordering and the updater-feature build were corrected, so release and CI builds share the same warning-free path.',
                    'zh-CN':
                        'Rust 格式、依赖排序和 updater 特性下的编译都已修正，发布构建与 CI 走同一条无告警路径。',
                },
            ],
        },
        notes: {
            'en-US':
                'Cloud AI is rate limited to 20 requests per minute per account; long conversations can hit 429 and the panel backs off with a hint. Existing account tokens must be authorized once more to receive the ai.invoke scope.',
            'zh-CN':
                '云端 AI 按账号限流 20 次/分钟，长对话可能触发 429，面板会提示稍后再问。旧令牌需要重新授权一次才会带上 ai.invoke 权限。',
        },
    },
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
