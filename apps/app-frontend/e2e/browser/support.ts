import { browser, expect } from '@wdio/globals'

afterEach(async () => {
    const diagnostics = await browser.execute(() => ({
        errors: (window as unknown as { __e2eErrors?: string[] }).__e2eErrors,
        missingCommands:
            (window as unknown as { __demoUnhandled?: string[] }).__demoUnhandled ?? [],
    }))
    expect(diagnostics.errors).toBeDefined()
    expect(diagnostics.errors).toEqual([])
    expect(diagnostics.missingCommands).toEqual([])
})

export async function waitForHome() {
    await browser.$('.home-floating-controls').waitForDisplayed({ timeout: 60_000 })
    await browser.waitUntil(async () => (await browser.execute(() => location.pathname)) === '/')
    await expect(browser.$('.nav-rail a[href="/"]')).toHaveElementClass('nav-router-active')
}

export async function openSettings() {
    const settings = browser.$('a[href="/settings"]')
    await settings.waitForClickable()
    await settings.click()
    await browser.$('#settings-target-appearance-color-theme').waitForDisplayed()
    await browser.waitUntil(
        async () => (await browser.execute(() => location.pathname)) === '/settings',
    )
}

export async function assertTheme(mode: 'light' | 'dark' | 'oled') {
    await browser.waitUntil(
        async () => {
            const result = await browser.execute(() => {
                const root = document.documentElement
                const style = getComputedStyle(root)
                return {
                    classes: [...root.classList].filter((value) =>
                        ['light-mode', 'dark-mode', 'oled-mode'].includes(value),
                    ),
                    // The composited --surface-1 is a color-mix() string in the
                    // translucent window modes, so it can never equal a hex literal.
                    // The *opaque* snapshot is the raw palette color and always
                    // resolves to a concrete color -- read that instead.
                    surface: style.getPropertyValue('--surface-1-opaque').trim().toLowerCase(),
                    text: style.getPropertyValue('--color-text-primary').trim().toLowerCase(),
                }
            })

            if (result.classes.length !== 1 || result.classes[0] !== `${mode}-mode`) return false

            const parseColor = (value: string): [number, number, number] | null => {
                const hex = /^#([0-9a-f]{6})$/i.exec(value)
                if (hex) {
                    const n = Number.parseInt(hex[1], 16)
                    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
                }
                const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(value)
                if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
                return null
            }
            const luminance = ([r, g, b]: [number, number, number]) => {
                const channel = (value: number) => {
                    const c = value / 255
                    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
                }
                return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
            }

            const surfaceRgb = parseColor(result.surface)
            const textRgb = parseColor(result.text)
            if (!surfaceRgb || !textRgb) return false

            // Light paints dark text on a bright surface; dark/oled paint bright
            // text on a dark surface. Checking the contrast direction verifies the
            // palette actually took effect without pinning brittle palette hexes.
            const surfaceLum = luminance(surfaceRgb)
            const textLum = luminance(textRgb)
            return mode === 'light' ? surfaceLum - textLum > 0.2 : textLum - surfaceLum > 0.2
        },
        { timeoutMsg: `Theme class and surface/text tokens did not settle on ${mode}` },
    )
}
