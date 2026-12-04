const NAV_SHORTCUT_STORAGE_PREFIX = 'chronlink-shortcut-nav-'

/**
 * Whether a navigation shortcut is enabled. Shortcuts are off by default;
 * each one is turned on individually from the Shortcut settings page.
 */
export function getNavShortcutEnabled(id: string, defaultEnabled = false): boolean {
    const value = localStorage.getItem(NAV_SHORTCUT_STORAGE_PREFIX + id)
    // A shortcut that ships switched on must stay on until the player says
    // otherwise, which is different from a missing value meaning "off".
    return value === null ? defaultEnabled : value === 'true'
}

export function setNavShortcutEnabled(id: string, enabled: boolean) {
    localStorage.setItem(NAV_SHORTCUT_STORAGE_PREFIX + id, String(enabled))
}
