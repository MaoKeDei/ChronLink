/**
 * Observe → decide → act loop for the in-launcher AI companion.
 *
 * Transport-agnostic on purpose: the model turn is a callback, so the Rust
 * gateway used by LogAgent can back this loop without duplicating provider,
 * credential or OAuth handling in the webview.
 */
import { isMutatingUiTool, type LauncherToolDefinition, toOpenAiTools } from './tools'

export interface CompanionToolCall {
    id: string
    name: string
    args: Record<string, unknown>
}

export interface CompanionMessage {
    role: 'system' | 'user' | 'assistant' | 'tool'
    content: string
    tool_calls?: CompanionToolCall[]
    tool_call_id?: string
}

export interface CompanionTurn {
    messages: CompanionMessage[]
    tools: ReturnType<typeof toOpenAiTools>
}

export type CompanionGateway = (turn: CompanionTurn) => Promise<{
    content?: string
    tool_calls?: CompanionToolCall[]
}>

export interface CompanionToolResult {
    text: string
    structured?: unknown
    isError: boolean
}

export type CompanionEvent =
    | { type: 'assistant'; text: string }
    | { type: 'tool_call'; name: string; args: Record<string, unknown> }
    | { type: 'tool_result'; name: string; text: string; structured: unknown; isError: boolean }
    | { type: 'blocked'; name: string; reason: string }
    | { type: 'done'; answer: string; steps: number }

export interface RunCompanionOptions {
    goal: string
    system: string
    gateway: CompanionGateway
    tools: LauncherToolDefinition[]
    callTool: (
        name: string,
        args: Record<string, unknown>,
        fullAccess: boolean,
    ) => Promise<CompanionToolResult>
    /** Must resolve `true` only after explicit user consent for the action. */
    confirm?: (name: string, args: Record<string, unknown>, reason: string) => Promise<boolean>
    /** 改动界面的工具在执行前再过一道风险判定；拒绝则不执行。 */
    guardMutating?: (name: string, args: Record<string, unknown>) => Promise<boolean>
    allowFullAccess?: boolean
    maxSteps?: number
    /** Polled between turns so the user can stop the companion mid-run. */
    shouldStop?: () => boolean
    onEvent?: (event: CompanionEvent) => void
}

export interface CompanionRun {
    answer: string
    steps: number
    messages: CompanionMessage[]
}

const DEFAULT_MAX_STEPS = 24

async function safeCall(
    callTool: RunCompanionOptions['callTool'],
    call: CompanionToolCall,
    fullAccess: boolean,
): Promise<CompanionToolResult> {
    try {
        return await callTool(call.name, call.args, fullAccess)
    } catch (error) {
        return {
            text: `工具执行失败：${error instanceof Error ? error.message : String(error)}`,
            structured: null,
            isError: true,
        }
    }
}

function signatureOf(call: CompanionToolCall) {
    return `${call.name}:${JSON.stringify(call.args)}`
}

/**
 * Runs one companion task. A blocked action is reported to the model as a
 * tool error rather than silently dropped, so the model can pick another path.
 */
export async function runCompanion(options: RunCompanionOptions): Promise<CompanionRun> {
    const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS
    const tools = toOpenAiTools(options.tools)
    const byName = new Map(options.tools.map((tool) => [tool.name, tool]))
    const messages: CompanionMessage[] = [
        { role: 'system', content: options.system },
        { role: 'user', content: options.goal },
    ]
    let lastSignature = ''
    let steps = 0

    while (steps < maxSteps) {
        if (options.shouldStop?.()) {
            const answer = '已按你的要求停下。'
            options.onEvent?.({ type: 'done', answer, steps })
            return { answer, steps, messages }
        }
        const reply = await options.gateway({ messages, tools })
        const calls = reply.tool_calls ?? []
        if (!calls.length) {
            const answer = reply.content?.trim() ?? ''
            options.onEvent?.({ type: 'done', answer, steps })
            return { answer, steps, messages }
        }
        messages.push({
            role: 'assistant',
            content: reply.content ?? '',
            tool_calls: calls,
        })

        for (const call of calls) {
            steps += 1
            const tool = byName.get(call.name)
            const signature = signatureOf(call)
            let result: CompanionToolResult

            if (!tool) {
                result = { text: `未知工具 ${call.name}`, structured: null, isError: true }
            } else if (signature === lastSignature) {
                result = {
                    text: '重复动作：上一次已经执行过同样的操作且页面没有变化，请换一条路径或先重新读取页面。',
                    structured: null,
                    isError: true,
                }
                options.onEvent?.({ type: 'blocked', name: call.name, reason: 'duplicate' })
            } else if (tool.access === 'full_access' && !options.allowFullAccess) {
                result = {
                    text: '该操作需要用户开启完整访问权限后才能执行。',
                    structured: null,
                    isError: true,
                }
                options.onEvent?.({ type: 'blocked', name: call.name, reason: 'no_full_access' })
            } else if (tool.destructive) {
                const approved =
                    (await options.confirm?.(call.name, call.args, tool.description)) ?? false
                if (!approved) {
                    result = {
                        text: '用户拒绝了这个破坏性操作，请不要重试并告知用户。',
                        structured: null,
                        isError: true,
                    }
                    options.onEvent?.({ type: 'blocked', name: call.name, reason: 'declined' })
                } else {
                    lastSignature = signature
                    options.onEvent?.({ type: 'tool_call', name: call.name, args: call.args })
                    result = await safeCall(
                        options.callTool,
                        call,
                        options.allowFullAccess ?? false,
                    )
                }
            } else if (isMutatingUiTool(call.name) && options.guardMutating) {
                const approved = await options.guardMutating(call.name, call.args)
                if (!approved) {
                    result = {
                        text: '用户拒绝了这个界面操作，请不要重试并告知用户。',
                        structured: null,
                        isError: true,
                    }
                    options.onEvent?.({ type: 'blocked', name: call.name, reason: 'declined' })
                } else {
                    lastSignature = signature
                    options.onEvent?.({ type: 'tool_call', name: call.name, args: call.args })
                    result = await safeCall(
                        options.callTool,
                        call,
                        options.allowFullAccess ?? false,
                    )
                }
            } else {
                lastSignature = signature
                options.onEvent?.({ type: 'tool_call', name: call.name, args: call.args })
                result = await safeCall(options.callTool, call, options.allowFullAccess ?? false)
            }

            options.onEvent?.({
                type: 'tool_result',
                name: call.name,
                text: result.text,
                structured: result.structured,
                isError: result.isError,
            })
            messages.push({
                role: 'tool',
                tool_call_id: call.id,
                content: result.text.slice(0, 2400),
            })
        }

        if (steps >= maxSteps) break
    }

    const answer = `已达到 ${maxSteps} 步上限，先停在这里；需要我继续就说一声。`
    options.onEvent?.({ type: 'done', answer, steps })
    return { answer, steps, messages }
}
