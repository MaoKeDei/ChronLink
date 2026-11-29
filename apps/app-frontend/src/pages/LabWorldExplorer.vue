<script setup lang="ts">
import { Button, Card, defineMessages, useVIntl } from '@modrinth/ui'
import { computed, onMounted, ref } from 'vue'

import {
    installWorldExplorer,
    openWorldExplorerStandalone,
    probeWorldExplorer,
    type WorldExplorerRelease,
    worldExplorerRelease,
} from '@/lab/seed-map/worldExplorer'

const { formatMessage } = useVIntl()

const messages = defineMessages({
    title: { id: 'app.lab.world-explorer.title', defaultMessage: 'World explorer' },
    subtitle: {
        id: 'app.lab.world-explorer.subtitle',
        defaultMessage:
            'Browse and inspect your Minecraft worlds outside the game, with maps, structures and entity layers.',
    },
    installed: { id: 'app.lab.world-explorer.installed', defaultMessage: 'Installed' },
    missing: { id: 'app.lab.world-explorer.missing', defaultMessage: 'Not installed yet' },
    check: { id: 'app.lab.world-explorer.check', defaultMessage: 'Re-check' },
    open: { id: 'app.lab.world-explorer.open', defaultMessage: 'Open' },
    install: { id: 'app.lab.world-explorer.install', defaultMessage: 'Download and install' },
    installing: { id: 'app.lab.world-explorer.installing', defaultMessage: 'Installing…' },
    version: { id: 'app.lab.world-explorer.version', defaultMessage: 'Latest version' },
    path: { id: 'app.lab.world-explorer.path', defaultMessage: 'Program path' },
    hint: {
        id: 'app.lab.world-explorer.hint',
        defaultMessage:
            'The tool ships separately from the launcher and can also be opened straight from the seed map.',
    },
})

const busy = ref(false)
const checking = ref(false)
const path = ref<string | null>(null)
const release = ref<WorldExplorerRelease | null>(null)
const error = ref<string | null>(null)

const installed = computed(() => Boolean(path.value))
const versionLabel = computed(() => release.value?.version ?? '0.8.1')

async function refresh() {
    checking.value = true
    error.value = null
    try {
        path.value = await probeWorldExplorer()
        release.value = await worldExplorerRelease()
    } catch (cause) {
        error.value = cause instanceof Error ? cause.message : String(cause)
    } finally {
        checking.value = false
    }
}

async function install() {
    busy.value = true
    error.value = null
    try {
        path.value = await installWorldExplorer()
        if (!path.value) error.value = '安装完成但没有找到可执行文件。'
    } catch (cause) {
        error.value = cause instanceof Error ? cause.message : String(cause)
    } finally {
        busy.value = false
    }
}

async function open() {
    busy.value = true
    error.value = null
    try {
        const result = await openWorldExplorerStandalone()
        if (result === 'missing') error.value = '没有找到可执行文件，请重新下载安装。'
    } catch (cause) {
        error.value = cause instanceof Error ? cause.message : String(cause)
    } finally {
        busy.value = false
    }
}

onMounted(refresh)
</script>

<template>
    <div class="flex flex-col gap-6 p-6">
        <div>
            <h1 class="m-0 text-2xl font-bold text-[var(--color-text-primary)]">
                {{ formatMessage(messages.title) }}
            </h1>
            <p class="m-0 mt-2 text-sm text-[var(--color-text-tertiary)]">
                {{ formatMessage(messages.subtitle) }}
            </p>
        </div>

        <Card>
            <div class="flex flex-col gap-4">
                <div class="flex items-start justify-between gap-4">
                    <div class="flex flex-col gap-1">
                        <span class="text-base font-semibold text-[var(--color-text-primary)]">
                            {{
                                installed
                                    ? formatMessage(messages.installed)
                                    : formatMessage(messages.missing)
                            }}
                        </span>
                        <span class="text-xs text-[var(--color-text-tertiary)]">
                            {{ formatMessage(messages.version) }}：v{{ versionLabel }}
                        </span>
                        <span
                            v-if="installed"
                            class="break-all text-xs text-[var(--color-text-tertiary)]"
                        >
                            {{ formatMessage(messages.path) }}：{{ path }}
                        </span>
                    </div>
                    <Button type="outlined" :disabled="checking" @click="refresh">
                        {{ formatMessage(messages.check) }}
                    </Button>
                </div>

                <div class="flex flex-wrap gap-3">
                    <Button v-if="installed" type="primary" :disabled="busy" @click="open">
                        {{ formatMessage(messages.open) }}
                    </Button>
                    <Button v-else type="primary" :disabled="busy" @click="install">
                        {{
                            busy
                                ? formatMessage(messages.installing)
                                : formatMessage(messages.install)
                        }}
                    </Button>
                </div>

                <p class="m-0 text-xs text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.hint) }}
                </p>
                <p v-if="error" class="m-0 text-xs text-red">{{ error }}</p>
            </div>
        </Card>
    </div>
</template>
