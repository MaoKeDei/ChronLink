import { describe, expect, test, vi } from 'vitest'

import { COMPANION_TOOLS, isMutatingUiTool, listCompanionTools } from './tools'

const invoke = vi.fn()
vi.mock('@/helpers/invoke', () => ({ invoke: (...args: unknown[]) => invoke(...args) }))

const catalogEntry = (
    name: string,
    access: 'public' | 'controlled' | 'full_access',
    readOnly: boolean,
) => ({
    name,
    description: name,
    input_schema: { type: 'object', properties: {} },
    access,
    read_only: readOnly,
    destructive: false,
})

describe('companion tool allowlist', () => {
    test('exposes UI tools and read-only inspect tools, drops writes and unknowns', async () => {
        invoke.mockResolvedValueOnce({
            tools: [
                catalogEntry('ui_get_context', 'controlled', true),
                catalogEntry('ui_click', 'full_access', false),
                catalogEntry('instance_list', 'controlled', true),
                catalogEntry('instance_get', 'controlled', true),
                catalogEntry('instance_create', 'controlled', false),
                catalogEntry('process_kill', 'controlled', false),
                catalogEntry('some_other_tool', 'public', true),
            ],
        })

        const tools = await listCompanionTools()
        const names = tools.map((tool) => tool.name)

        expect(names).toContain('ui_get_context')
        expect(names).toContain('ui_click')
        expect(names).toContain('instance_list')
        expect(names).toContain('instance_get')
        expect(names).not.toContain('instance_create')
        expect(names).not.toContain('process_kill')
        expect(names).not.toContain('some_other_tool')
    })

    test('every advertised inspect tool is in the companion catalog', () => {
        expect(COMPANION_TOOLS).toContain('logs_read')
        expect(COMPANION_TOOLS).toContain('install_job_get')
        expect(COMPANION_TOOLS).toContain('operations_list')
    })

    test('marks only state-changing UI tools as mutating', () => {
        expect(isMutatingUiTool('ui_click')).toBe(true)
        expect(isMutatingUiTool('ui_type')).toBe(true)
        expect(isMutatingUiTool('ui_navigate')).toBe(true)
        expect(isMutatingUiTool('ui_get_context')).toBe(false)
        expect(isMutatingUiTool('ui_screenshot')).toBe(false)
        expect(isMutatingUiTool('instance_list')).toBe(false)
    })
})
