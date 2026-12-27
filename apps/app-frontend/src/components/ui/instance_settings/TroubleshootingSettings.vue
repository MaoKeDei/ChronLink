<script setup lang="ts">
import { BugIcon, CopyIcon, ExternalIcon, SaveIcon } from '@modrinth/assets'
import { Button, defineMessages, injectNotificationManager, useVIntl } from '@modrinth/ui'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'
import { ref } from 'vue'

import {
    buildContentList,
    buildDebugReportArchive,
    buildDebugReportFiles,
    debugReportFileName,
} from '@/helpers/instance-debug-report'
import {
    type LogPlatformMetadata,
    type LogPlatformSubmission,
    uploadToLogPlatform,
} from '@/helpers/log-platform'
import { injectInstanceSettings } from '@/providers/instance-settings'

const { formatMessage } = useVIntl()
const { handleError } = injectNotificationManager()
const { instance } = injectInstanceSettings()

const busy = ref<'list' | 'report' | 'share' | null>(null)
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
const shared = ref<LogPlatformSubmission | null>(null)
const shareCopied = ref(false)
let shareCopiedTimer: ReturnType<typeof setTimeout> | undefined

const messages = defineMessages({
    intro: {
        id: 'instance.settings.troubleshooting.intro',
        defaultMessage:
            'Something went wrong and you want help? These actions collect what a maintainer would ask for. Account tokens, local folder paths and IP addresses are removed before anything is written.',
    },
    copyList: {
        id: 'instance.settings.troubleshooting.copy-list',
        defaultMessage: 'Copy content list',
    },
    copyListHint: {
        id: 'instance.settings.troubleshooting.copy-list-hint',
        defaultMessage: 'Copies the installed content of this instance as text.',
    },
    copied: {
        id: 'instance.settings.troubleshooting.copied',
        defaultMessage: 'Content list copied to the clipboard.',
    },
    copyFailed: {
        id: 'instance.settings.troubleshooting.copy-failed',
        defaultMessage: 'Could not copy the content list to the clipboard.',
    },
    exportReport: {
        id: 'instance.settings.troubleshooting.export-report',
        defaultMessage: 'Export debug info',
    },
    exportReportHint: {
        id: 'instance.settings.troubleshooting.export-report-hint',
        defaultMessage:
            'Saves a zip with the launcher version, the content list, every instance log and the crash analysis.',
    },
    exportSaved: {
        id: 'instance.settings.troubleshooting.export-saved',
        defaultMessage: 'Debug info saved to {path}.',
    },
    exportFailed: {
        id: 'instance.settings.troubleshooting.export-failed',
        defaultMessage: 'Could not export the debug info.',
    },
    share: {
        id: 'instance.settings.troubleshooting.share',
        defaultMessage: 'Upload to the log platform',
    },
    shareHint: {
        id: 'instance.settings.troubleshooting.share-hint',
        defaultMessage:
            'Sends the same logs to the Maohui Cloud log platform and gives you a link you can paste into a chat. Links expire after 7 days, and the content is redacted the same way as the export.',
    },
    shareUploading: {
        id: 'instance.settings.troubleshooting.share-uploading',
        defaultMessage: 'Uploading…',
    },
    shareDone: {
        id: 'instance.settings.troubleshooting.share-done',
        defaultMessage: 'Share link ready:',
    },
    shareCopy: {
        id: 'instance.settings.troubleshooting.share-copy',
        defaultMessage: 'Copy link',
    },
    shareCopied: {
        id: 'instance.settings.troubleshooting.share-copied',
        defaultMessage: 'Link copied to the clipboard.',
    },
    shareDuplicate: {
        id: 'instance.settings.troubleshooting.share-duplicate',
        defaultMessage: 'This content was uploaded before, so this is the original link.',
    },
    shareExpiry: {
        id: 'instance.settings.troubleshooting.share-expiry',
        defaultMessage:
            'The link expires after 7 days. To delete it earlier, keep the delete token below.',
    },
    shareToken: {
        id: 'instance.settings.troubleshooting.share-token',
        defaultMessage: 'Delete token: {token}',
    },
    shareFailed: {
        id: 'instance.settings.troubleshooting.share-failed',
        defaultMessage: 'Could not upload to the log platform.',
    },
})

function reportInstance() {
    return {
        id: instance.value.id,
        name: instance.value.name,
        game_version: instance.value.game_version,
        loader: instance.value.loader,
        loader_version: instance.value.loader_version,
    }
}

async function copyContentList() {
    if (busy.value) return
    busy.value = 'list'
    try {
        const text = await buildContentList(instance.value.id, reportInstance())
        await navigator.clipboard.writeText(text)
        copied.value = true
        clearTimeout(copiedTimer)
        copiedTimer = setTimeout(() => {
            copied.value = false
        }, 2000)
    } catch (error) {
        handleError(error)
    } finally {
        busy.value = null
    }
}

async function exportReport() {
    if (busy.value) return
    busy.value = 'report'
    try {
        const target = await save({
            defaultPath: debugReportFileName(instance.value.name),
            filters: [{ name: 'Zip', extensions: ['zip'] }],
        })
        if (!target) return
        const archive = await buildDebugReportArchive(reportInstance())
        await writeFile(target, archive.bytes)
    } catch (error) {
        handleError(error)
    } finally {
        busy.value = null
    }
}
async function shareReport() {
    if (busy.value) return
    busy.value = 'share'
    try {
        const files = await buildDebugReportFiles(reportInstance())
        const metadata: LogPlatformMetadata[] = []
        if (instance.value.game_version) {
            metadata.push({
                key: 'minecraft',
                value: instance.value.game_version,
                label: 'Minecraft',
            })
        }
        const loader = [instance.value.loader, instance.value.loader_version]
            .filter(Boolean)
            .join(' ')
        if (loader) {
            metadata.push({ key: 'loader', value: loader, label: 'Mod loader' })
        }
        shared.value = await uploadToLogPlatform(
            Object.entries(files).map(([name, content]) => ({ name, content })),
            metadata,
        )
    } catch (error) {
        handleError(error)
    } finally {
        busy.value = null
    }
}

async function copyShareLink() {
    if (!shared.value) return
    try {
        await navigator.clipboard.writeText(shared.value.url)
        shareCopied.value = true
        clearTimeout(shareCopiedTimer)
        shareCopiedTimer = setTimeout(() => {
            shareCopied.value = false
        }, 2000)
    } catch (error) {
        handleError(error)
    }
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="flex items-start gap-3">
            <BugIcon class="mt-0.5 size-5 shrink-0 text-[var(--color-text-tertiary)]" />
            <p class="m-0 text-sm text-[var(--color-text-tertiary)]">
                {{ formatMessage(messages.intro) }}
            </p>
        </div>

        <div class="flex flex-col gap-3 rounded-2xl bg-[var(--color-bg)] p-4">
            <div class="flex flex-wrap items-center gap-3">
                <Button type="outlined" :disabled="busy !== null" @click="copyContentList">
                    <CopyIcon />
                    {{ formatMessage(messages.copyList) }}
                </Button>
                <span class="text-xs text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.copyListHint) }}
                </span>
            </div>
            <p v-if="copied" class="m-0 text-xs text-[var(--color-brand)]">
                {{ formatMessage(messages.copied) }}
            </p>

            <div class="flex flex-wrap items-center gap-3">
                <Button type="outlined" :disabled="busy !== null" @click="exportReport">
                    <SaveIcon />
                    {{ formatMessage(messages.exportReport) }}
                </Button>
                <span class="text-xs text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.exportReportHint) }}
                </span>
            </div>

            <div class="flex flex-wrap items-center gap-3">
                <Button type="outlined" :disabled="busy !== null" @click="shareReport">
                    <ExternalIcon />
                    {{
                        busy === 'share'
                            ? formatMessage(messages.shareUploading)
                            : formatMessage(messages.share)
                    }}
                </Button>
                <span class="text-xs text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.shareHint) }}
                </span>
            </div>

            <div
                v-if="shared"
                class="flex flex-col gap-2 rounded-xl border border-[var(--color-divider)] bg-[var(--color-bg)] p-3"
            >
                <p class="m-0 text-sm">
                    {{ formatMessage(messages.shareDone) }}
                    <a
                        :href="shared.url"
                        target="_blank"
                        rel="noreferrer noopener"
                        class="break-all text-[var(--color-brand)]"
                        >{{ shared.url }}</a
                    >
                </p>
                <p v-if="shared.deduplicated" class="m-0 text-xs text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.shareDuplicate) }}
                </p>
                <div class="flex flex-wrap items-center gap-2">
                    <Button type="outlined" size="sm" @click="copyShareLink">
                        <CopyIcon />
                        {{ formatMessage(messages.shareCopy) }}
                    </Button>
                    <span v-if="shareCopied" class="text-xs text-[var(--color-brand)]">
                        {{ formatMessage(messages.shareCopied) }}
                    </span>
                </div>
                <p class="m-0 text-xs text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.shareExpiry) }}
                </p>
                <p class="m-0 break-all font-mono text-xs text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.shareToken, { token: shared.token }) }}
                </p>
            </div>
        </div>
    </div>
</template>
