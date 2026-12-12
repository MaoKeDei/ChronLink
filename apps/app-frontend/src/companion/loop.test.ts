import { describe, expect, test, vi } from 'vitest'

import { runCompanion } from './loop'
import type { LauncherToolDefinition } from './tools'

const tool = (over: Partial<LauncherToolDefinition>): LauncherToolDefinition => ({
    name: 'ui_get_context',
    description: 'read',
    input_schema: { type: 'object', properties: {} },
    access: 'controlled',
    read_only: true,
    destructive: false,
    ...over,
})

const tools: LauncherToolDefinition[] = [
    tool({ name: 'ui_get_context' }),
    tool({ name: 'ui_click', access: 'full_access', read_only: false }),
]

describe('runCompanion', () => {
    test('executes tool calls until the model stops', async () => {
        const gateway = vi
            .fn()
            .mockResolvedValueOnce({
                content: '',
                tool_calls: [{ id: 'c1', name: 'ui_get_context', args: {} }],
            })
            .mockResolvedValueOnce({ content: '已经在首页。' })
        const callTool = vi.fn().mockResolvedValue({ text: '{"route":"/"}', isError: false })

        const run = await runCompanion({
            goal: '看一下首页',
            system: 'sys',
            gateway,
            tools,
            callTool,
            allowFullAccess: false,
        })

        expect(run.steps).toBe(1)
        expect(run.answer).toBe('已经在首页。')
        expect(callTool).toHaveBeenCalledTimes(1)
        expect(gateway).toHaveBeenCalledTimes(2)
        const secondTurnMessages = (gateway.mock.calls[1][0] as { messages: unknown[] }).messages
        expect(secondTurnMessages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c1' })
    })

    test('blocks full-access tools when the user has not opted in', async () => {
        const gateway = vi
            .fn()
            .mockResolvedValueOnce({
                tool_calls: [{ id: 'c1', name: 'ui_click', args: { element_id: 'el-1' } }],
            })
            .mockResolvedValueOnce({ content: '需要你打开完整访问。' })
        const callTool = vi.fn()

        const events: string[] = []
        const run = await runCompanion({
            goal: '点击',
            system: 'sys',
            gateway,
            tools,
            callTool,
            allowFullAccess: false,
            onEvent: (event) => events.push(event.type),
        })

        expect(callTool).not.toHaveBeenCalled()
        expect(events).toContain('blocked')
        expect(run.answer).toContain('完整访问')
    })

    test('feeds duplicate actions back instead of clicking twice', async () => {
        const gateway = vi
            .fn()
            .mockResolvedValueOnce({
                tool_calls: [{ id: 'c1', name: 'ui_get_context', args: {} }],
            })
            .mockResolvedValueOnce({
                tool_calls: [{ id: 'c2', name: 'ui_get_context', args: {} }],
            })
            .mockResolvedValueOnce({ content: '停手。' })
        const callTool = vi.fn().mockResolvedValue({ text: 'same', isError: false })

        const run = await runCompanion({
            goal: 'x',
            system: 's',
            gateway,
            tools,
            callTool,
            allowFullAccess: false,
        })

        expect(callTool).toHaveBeenCalledTimes(1)
        expect(run.steps).toBe(2)
        const toolMessages = run.messages.filter((message) => message.role === 'tool')
        expect(toolMessages.at(-1)?.content).toContain('重复动作')
    })

    test('blocks a mutating UI action the guard declines', async () => {
        const gateway = vi
            .fn()
            .mockResolvedValueOnce({
                tool_calls: [{ id: 'c1', name: 'ui_click', args: { element_id: 'el-1' } }],
            })
            .mockResolvedValueOnce({ content: '已停下。' })
        const callTool = vi.fn()
        const guardMutating = vi.fn().mockResolvedValue(false)

        const events: string[] = []
        const run = await runCompanion({
            goal: '点击删除',
            system: 'sys',
            gateway,
            tools,
            callTool,
            allowFullAccess: true,
            guardMutating,
            onEvent: (event) => events.push(event.type),
        })

        expect(guardMutating).toHaveBeenCalledWith('ui_click', { element_id: 'el-1' })
        expect(callTool).not.toHaveBeenCalled()
        expect(events).toContain('blocked')
        expect(run.answer).toBe('已停下。')
    })

    test('runs a mutating UI action the guard approves', async () => {
        const gateway = vi
            .fn()
            .mockResolvedValueOnce({
                tool_calls: [{ id: 'c1', name: 'ui_click', args: { element_id: 'el-1' } }],
            })
            .mockResolvedValueOnce({ content: '点好了。' })
        const callTool = vi.fn().mockResolvedValue({ text: 'ok', structured: null, isError: false })
        const guardMutating = vi.fn().mockResolvedValue(true)

        await runCompanion({
            goal: '点击',
            system: 'sys',
            gateway,
            tools,
            callTool,
            allowFullAccess: true,
            guardMutating,
        })

        expect(callTool).toHaveBeenCalledTimes(1)
        expect(callTool.mock.calls[0][2]).toBe(true)
    })

    test('stops at the step ceiling', async () => {
        const gateway = vi.fn().mockResolvedValue({
            tool_calls: [{ id: 'c', name: 'ui_get_context', args: {} }],
        })
        const run = await runCompanion({
            goal: 'x',
            system: 's',
            gateway,
            tools,
            callTool: vi.fn().mockResolvedValue({ text: 'ok', structured: null, isError: false }),
            allowFullAccess: false,
            maxSteps: 2,
        })

        expect(run.steps).toBe(2)
        expect(gateway).toHaveBeenCalledTimes(2)
        expect(run.answer).toContain('上限')
    })
})
