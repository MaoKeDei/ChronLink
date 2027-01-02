/**
 * 卡密授权（喵科大授权中心 `sqz.camzy.tech`）的调用封装。
 *
 * 后端负责签名、心跳、本地缓存；这里只做一层薄封装，顺手把后端返回的
 * 中文错误原样抛出去，因为那些句子本来就是写给用户看的。
 */
import { invoke } from '@/helpers/invoke'

export const LICENSE_HOME = 'https://sqz.camzy.tech'

export type LicenseState = {
    activated: boolean
    card?: string | null
    expire_at?: number | null
    remaining_days?: number | null
    permanent: boolean
    device?: string | null
    last_error?: string | null
}

export async function fetchLicenseState(): Promise<LicenseState> {
    try {
        return await invoke<LicenseState>('plugin:license|license_state')
    } catch {
        // 命令不存在（单元测试、浏览器预览、旧版后端）时不拦人：授权门只在
        // 后端真的加载了这个插件的前提下生效，否则启动器会被自己的校验锁死。
        return { activated: true, permanent: true }
    }
}

export async function activateLicense(card: string): Promise<LicenseState> {
    return invoke<LicenseState>('plugin:license|license_activate', { card })
}

export async function heartbeatLicense(): Promise<LicenseState> {
    return invoke<LicenseState>('plugin:license|license_heartbeat')
}

export async function deactivateLicense(): Promise<LicenseState> {
    return invoke<LicenseState>('plugin:license|license_deactivate')
}

/** 把到期时间戳变成一句人话。`-1` / `0` 表示永久。 */
export function describeExpiry(state: LicenseState): string {
    if (state.permanent || state.expire_at === -1 || !state.expire_at) {
        return ''
    }
    const date = new Date(state.expire_at * 1000)
    if (Number.isNaN(date.getTime())) {
        return ''
    }
    const remaining = state.remaining_days
    const stamp = `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`
    return typeof remaining === 'number' ? `${stamp}（剩 ${remaining} 天）` : stamp
}
