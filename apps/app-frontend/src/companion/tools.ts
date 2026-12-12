/**
 * Companion view of the launcher tool registry.
 *
 * The model never sees a second implementation: every call goes through
 * `plugin:tools|tools_call`, which runs the existing `launcher-tools`
 * runtime (`ui_get_context` / `ui_click` / `ui_type` / …). Access checks,
 * stale-view rejection and element validation stay inside that runtime.
 */
import { invoke } from '@/helpers/invoke'

export type ToolAccess = 'public' | 'controlled' | 'full_access'

export interface LauncherToolDefinition {
    name: string
    description: string
    input_schema: Record<string, unknown>
    access: ToolAccess
    read_only: boolean
    destructive: boolean
}

export interface LauncherToolResult {
    name: string
    /** Textual payload the model reads back; images are dropped on purpose. */
    text: string
    structured: unknown
    isError: boolean
}

interface RawToolOutput {
    name: string
    content: { type: string; text?: string }[]
    structured_content: unknown
    is_error: boolean
}

/**
 * 界面操作类工具：受完整访问权限与破坏性确认框管控。
 */
const UI_TOOLS = [
    'ui_get_context',
    'ui_screenshot',
    'ui_navigate',
    'ui_click',
    'ui_type',
    'ui_key',
    'ui_scroll',
] as const

/**
 * 只读排查工具：不需要完整访问，只读取启动器内部状态，不做任何修改。
 * 名称必须对应后端注册表中 `read_only = true` 的 Controlled 条目；
 * 清单外的写操作一律不暴露给伙伴。
 */
const INSPECT_TOOLS = [
    'instance_list',
    'instance_get',
    'instance_group_list',
    'process_list',
    'process_get',
    'process_wait',
    'java_list',
    'system_get_memory',
    'install_job_list',
    'install_job_get',
    'logs_list',
    'logs_read',
    'logs_search',
    'operations_list',
    'operations_get',
] as const

/**
 * 会改动界面状态的 UI 工具：在完整访问授权下执行，风险目标仍需二次确认。
 * 截图/上下文观察不列入此组。
 */
const MUTATING_UI_TOOLS = new Set<string>([
    'ui_navigate',
    'ui_click',
    'ui_type',
    'ui_key',
    'ui_scroll',
])

/** 工具清单外的写操作一律不暴露给伙伴。 */
export const COMPANION_TOOLS = [...UI_TOOLS, ...INSPECT_TOOLS]

const UI_TOOL_SET = new Set<string>(UI_TOOLS)
const INSPECT_TOOL_SET = new Set<string>(INSPECT_TOOLS)

export async function listCompanionTools(): Promise<LauncherToolDefinition[]> {
    const catalog = await invoke<{ tools: LauncherToolDefinition[] }>('plugin:tools|tools_catalog')
    return (catalog.tools ?? []).filter((tool) => {
        if (UI_TOOL_SET.has(tool.name)) return true
        // 只读排查工具再做一次安全兜底：注册表若被改成可写，就不放进伙伴清单。
        return INSPECT_TOOL_SET.has(tool.name) && tool.read_only
    })
}

/** Converts registry entries into the OpenAI function-calling payload. */
export function toOpenAiTools(tools: LauncherToolDefinition[]) {
    return tools.map((tool) => ({
        type: 'function' as const,
        function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.input_schema,
        },
    }))
}

export function needsFullAccess(tool?: LauncherToolDefinition) {
    return tool?.access === 'full_access'
}

/** 该界面工具是否会改动当前界面状态（非纯观察）。 */
export function isMutatingUiTool(name: string) {
    return MUTATING_UI_TOOLS.has(name)
}

export async function callCompanionTool(
    name: string,
    args: Record<string, unknown>,
    fullAccess = false,
): Promise<LauncherToolResult> {
    const output = await invoke<RawToolOutput>('plugin:tools|tools_call', {
        name,
        arguments: args,
        fullAccess,
    })
    const text = output.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text ?? '')
        .join('\n')
    return {
        name: output.name,
        text,
        structured: output.structured_content,
        isError: output.is_error,
    }
}
