/**
 * Rust-backed gateway for the tool loop.
 *
 * 提供商、凭证与传输全部留在 Rust 侧：这里只把消息与工具清单交过去，
 * 拿回内容与 tool_calls。与 LogAgent 共用同一套 `ChatModel`，不重复实现
 * provider / keyring / OAuth。
 */
import { invoke } from '@/helpers/invoke'

import type { CompanionGateway, CompanionMessage } from './loop'

interface RustToolCall {
    id: string
    name: string
    args: Record<string, unknown>
}

interface RustReply {
    content: string
    tool_calls: RustToolCall[]
}

interface RustChatMessage {
    role: string
    content: string
    tool_calls: RustToolCall[]
    tool_call_id: string | null
    opaque: null
}

export function toRustMessages(messages: CompanionMessage[]): RustChatMessage[] {
    return messages.map((message) => ({
        role: message.role,
        content: message.content ?? '',
        tool_calls: (message.tool_calls ?? []).map((call) => ({
            id: call.id,
            name: call.name,
            args: call.args ?? {},
        })),
        tool_call_id: message.tool_call_id ?? null,
        opaque: null,
    }))
}

export function createRustGateway(providerId: string, modelId: string): CompanionGateway {
    return async ({ messages, tools }) => {
        const reply = await invoke<RustReply>('plugin:ai|ai_companion_tool_turn', {
            providerId,
            modelId,
            messages: toRustMessages(messages),
            tools,
        })
        return {
            content: reply.content,
            tool_calls: reply.tool_calls ?? [],
        }
    }
}
