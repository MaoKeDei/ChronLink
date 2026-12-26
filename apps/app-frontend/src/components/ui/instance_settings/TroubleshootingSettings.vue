<script setup lang="ts">
import { BugIcon, CopyIcon, SaveIcon } from '@modrinth/assets'
import { Button, defineMessages, injectNotificationManager, useVIntl } from '@modrinth/ui'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'
import { ref } from 'vue'

import {
    buildContentList,
    buildDebugReportArchive,
    debugReportFileName,
} from '@/helpers/instance-debug-report'
import { injectInstanceSettings } from '@/providers/instance-settings'

const { formatMessage } = useVIntl()
const { handleError } = injectNotificationManager()
const { instance } = injectInstanceSettings()

const busy = ref<'list' | 'report' | null>(null)
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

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
        </div>
    </div>
</template>
