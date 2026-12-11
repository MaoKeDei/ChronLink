/**
 * 竹络账号（国内）授权登录与云端 AI。
 *
 * 令牌只在 Rust 侧流转：前端拿到的永远只是状态与回答，没有 access_token。
 */
import { invoke } from '@/helpers/invoke'

export interface MiaokeStatus {
    loggedIn: boolean
    username: string | null
    uid: number | null
}

export interface MiaokeReply {
    answer: string
    think: string
    model: string
}

export async function miaokeStatus(): Promise<MiaokeStatus> {
    try {
        return await invoke<MiaokeStatus>('plugin:miaoke|miaoke_status')
    } catch {
        return { loggedIn: false, username: null, uid: null }
    }
}

export function miaokeLogin(): Promise<MiaokeStatus> {
    return invoke<MiaokeStatus>('plugin:miaoke|miaoke_login')
}

export function miaokeLogout(): Promise<void> {
    return invoke<void>('plugin:miaoke|miaoke_logout')
}

export function miaokeChat(
    messages: { role: 'user' | 'assistant'; content: string }[],
): Promise<MiaokeReply> {
    return invoke<MiaokeReply>('plugin:miaoke|miaoke_ai_chat', {
        request: { prompt: '', messages },
    })
}

export function miaokeVision(image: string, question?: string): Promise<MiaokeReply> {
    return invoke<MiaokeReply>('plugin:miaoke|miaoke_ai_vision', { image, question })
}
