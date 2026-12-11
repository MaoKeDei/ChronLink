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

/** Tools the companion may drive. Everything else stays behind explicit UI. */
export const COMPANION_TOOLS = [
    'ui_get_context',
    'ui_screenshot',
    'ui_navigate',
    'ui_click',
    'ui_type',
    'ui_key',
    'ui_scroll',
] as const

export async function listCompanionTools(): Promise<LauncherToolDefinition[]> {
    const catalog = await invoke<{ tools: LauncherToolDefinition[] }>('plugin:tools|tools_catalog')
    const allowed = new Set<string>(COMPANION_TOOLS)
    return (catalog.tools ?? []).filter((tool) => allowed.has(tool.name))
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
