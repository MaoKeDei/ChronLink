import { invoke } from '@/helpers/invoke'

/**
 * Captures the launcher window to a PNG under the player's Pictures folder.
 *
 * Returns the absolute path so the caller can offer to open the folder; the
 * capture itself happens in Rust, which is why it works while the window is
 * behind another one and without an OS screenshot permission.
 */
export async function captureWindowScreenshot(): Promise<string> {
    return await invoke<string>('plugin:utils|capture_window_screenshot')
}
