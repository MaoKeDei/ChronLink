/**
 * 猫慧云日志平台（`log.camzy.tech`）的上传封装。
 *
 * 平台侧接口只有 `POST /v1/log`，返回的 `token` 是删除凭证、只出现一次，
 * 所以调用方必须把它交给用户保存，不能只留链接。
 */
import { getVersion } from '@tauri-apps/api/app'

import { invoke } from '@/helpers/invoke'

export type LogPlatformFile = {
    name: string
    content: string
}

export type LogPlatformMetadata = {
    key: string
    value: string
    label?: string
}

export type LogPlatformSubmission = {
    id: string
    url: string
    token: string
    deduplicated: boolean
    file_count: number
}

export const LOG_PLATFORM_HOME = 'https://log.camzy.tech'

export async function uploadToLogPlatform(
    files: LogPlatformFile[],
    metadata: LogPlatformMetadata[] = [],
): Promise<LogPlatformSubmission> {
    const version = await getVersion().catch(() => 'unknown')
    return await invoke<LogPlatformSubmission>('plugin:log_platform|log_platform_upload', {
        files,
        metadata,
        source: `chronlink/${version}`,
    })
}
