import { inject, type InjectionKey } from 'vue'

import { isPreflightDeclined } from '@/helpers/launch-preflight'

export interface MinecraftLaunchErrorPayload {
    instance_id: string
    instance_name: string
}

export type MinecraftLaunchErrorHandler = (
    error: unknown,
    payload: MinecraftLaunchErrorPayload,
) => Promise<boolean>

export const minecraftLaunchErrorKey: InjectionKey<MinecraftLaunchErrorHandler> =
    Symbol('minecraft-launch-error')

export function useMinecraftLaunchError(): MinecraftLaunchErrorHandler {
    const handler = inject(minecraftLaunchErrorKey)
    return async (error, payload) => {
        // Closing the pre-launch check is a decision, not a crash.
        if (isPreflightDeclined(error)) return true
        return (await handler?.(error, payload)) ?? false
    }
}
