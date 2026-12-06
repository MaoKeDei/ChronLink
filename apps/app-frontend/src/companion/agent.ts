/**
 * 「帮我操作」任务入口：把一句目标变成一串受控的界面操作。
 *
 * 可用的工具只有 `COMPANION_TOOLS` 里那几个；破坏性动作先弹确认框，
 * 完整访问权限必须由用户显式开启，否则 `ui_click` 这类工具会被运行时拒绝。
 */
import { ask } from '@tauri-apps/plugin-dialog'

import { createRustGateway } from './gateway'
import { type CompanionEvent, type CompanionRun, runCompanion } from './loop'
import { callCompanionTool, listCompanionTools } from './tools'

export const COMPANION_SYSTEM = `你在竹络 ChronLink 启动器里扮演「AI 伙伴」，帮玩家把事做完。
工具：ui_get_context 读页面控件、ui_screenshot 截图、ui_navigate 跳转到内置页面、ui_click 点击、ui_type 输入、ui_key 按键、ui_scroll 滚动。

硬规则：
1. 动手前先 ui_get_context；每次操作后重新读取页面，不要凭记忆点 element_id。
2. 不要重复同一个动作。同一按钮点过一次页面没变化，说明路径错了，换路径或先截图看。
3. 破坏性动作（删除、覆盖、卸载、改版本）必须先向用户说明再做，用户拒绝就停手。
4. 只操作启动器内部，不碰外部程序、系统设置和游戏进程。
5. 完成后用一两句中文说明做了什么、当前在哪一步。`

export interface AgentTaskOptions {
    goal: string
    providerId: string
    modelId: string
    allowFullAccess: boolean
    maxSteps?: number
    shouldStop?: () => boolean
    onEvent?: (event: CompanionEvent) => void
}

/** 破坏性操作前的确认；运行时仍会再校验一次权限。 */
export function createDestructiveConfirm() {
    return async (name: string, args: Record<string, unknown>, reason: string) => {
        const detail = JSON.stringify(args).slice(0, 300)
        return ask(`${reason}\n\n操作：${name}\n参数：${detail}`, {
            title: 'AI 伙伴需要你确认',
            kind: 'warning',
            okLabel: '允许',
            cancelLabel: '拒绝',
        })
    }
}

export async function runAgentTask(options: AgentTaskOptions): Promise<CompanionRun> {
    const tools = await listCompanionTools()
    if (!tools.length) {
        throw new Error('启动器工具未初始化，无法执行操作')
    }
    return await runCompanion({
        goal: options.goal,
        system: COMPANION_SYSTEM,
        gateway: createRustGateway(options.providerId, options.modelId),
        tools,
        allowFullAccess: options.allowFullAccess,
        maxSteps: options.maxSteps,
        shouldStop: options.shouldStop,
        confirm: createDestructiveConfirm(),
        callTool: async (name, args, fullAccess) => {
            const result = await callCompanionTool(name, args, fullAccess)
            return { text: result.text, isError: result.isError }
        },
        onEvent: options.onEvent,
    })
}

export { runCompanion } from './loop'
export { callCompanionTool, COMPANION_TOOLS, listCompanionTools } from './tools'
