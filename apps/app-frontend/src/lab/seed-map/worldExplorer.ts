import { invoke } from '@/helpers/invoke'

const EXECUTABLE_STORAGE_KEY = 'chronlink-world-explorer-executable'
export const WORLD_EXPLORER_RELEASES_URL =
    'https://github.com/huang3337/MC-World-Explorer/releases/latest'

export type WorldExplorerLaunchResult = 'aligned' | 'launched' | 'missing'

export function storedWorldExplorerPath(): string | null {
    try {
        const value = localStorage.getItem(EXECUTABLE_STORAGE_KEY)
        return value && value.trim() ? value : null
    } catch {
        return null
    }
}

export function rememberWorldExplorerPath(path: string) {
    try {
        localStorage.setItem(EXECUTABLE_STORAGE_KEY, path)
    } catch {
        // Storage is best-effort; detection still works without a hint.
    }
}

/** Detected MC World Explorer executable, or null when it is not installed. */
export async function probeWorldExplorer(): Promise<string | null> {
    const detected = await invoke<string | null>('plugin:utils|world_explorer_probe', {
        hint: storedWorldExplorerPath(),
    }).catch(() => null)
    if (detected) rememberWorldExplorerPath(detected)
    return detected ?? null
}

/**
 * Launch MC World Explorer so that it lists the worlds of `savesDir`.
 * Returns 'missing' when no executable could be found.
 */
export async function openInWorldExplorer(
    savesDir: string,
    executable?: string | null,
): Promise<WorldExplorerLaunchResult> {
    const hint = executable ?? storedWorldExplorerPath()
    const result = await invoke<boolean | null>('plugin:utils|world_explorer_open', {
        savesDir,
        executable: hint,
    }).catch(() => null)
    if (result === null || result === undefined) return 'missing'
    return result ? 'aligned' : 'launched'
}
