import { describe, expect, test, vi } from 'vitest'

import { createRustGateway, toRustMessages } from './gateway'

const invoke = vi.fn()
vi.mock('@/helpers/invoke', () => ({ invoke: (...args: unknown[]) => invoke(...args) }))

describe('companion gateway', () => {
    test('serialises tool calls without dropping ids', () => {
        const messages = toRustMessages([
            { role: 'system', content: 's' },
            {
                role: 'assistant',
                content: '',
                tool_calls: [{ id: 'c1', name: 'ui_click', args: { element_id: 'el-1' } }],
            },
            { role: 'tool', tool_call_id: 'c1', content: 'ok' },
        ])

        expect(messages[1].tool_calls?.[0]).toEqual({
            id: 'c1',
            name: 'ui_click',
            args: { element_id: 'el-1' },
        })
        expect(messages[2].tool_call_id).toBe('c1')
        expect(messages[0].tool_call_id).toBeNull()
    })

    test('maps the Rust reply back into a loop turn', async () => {
        invoke.mockResolvedValueOnce({
            role: 'assistant',
            content: 'done',
            tool_calls: [{ id: 'c2', name: 'ui_get_context', args: {} }],
        })
        const gateway = createRustGateway('prov-1', 'model-1')
        const reply = await gateway({ messages: [{ role: 'user', content: 'hi' }], tools: [] })

        expect(invoke).toHaveBeenCalledWith('plugin:ai|ai_companion_tool_turn', {
            providerId: 'prov-1',
            modelId: 'model-1',
            messages: [
                {
                    role: 'user',
                    content: 'hi',
                    tool_calls: [],
                    tool_call_id: null,
                    opaque: null,
                },
            ],
            tools: [],
        })
        expect(reply.content).toBe('done')
        expect(reply.tool_calls?.[0]).toEqual({ id: 'c2', name: 'ui_get_context', args: {} })
    })
})
