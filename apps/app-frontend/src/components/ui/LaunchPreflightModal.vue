<script setup lang="ts">
import { Button, defineMessages, NewModal, useVIntl } from '@modrinth/ui'
import { ref } from 'vue'
import { useRouter } from 'vue-router'

import type { PreflightFacts, PreflightIssue, PreflightResult } from '@/helpers/launch-preflight'

const { formatMessage } = useVIntl()
const router = useRouter()

const messages = defineMessages({
    title: {
        id: 'app.launch.preflight.title',
        defaultMessage: 'Before we launch',
    },
    subtitle: {
        id: 'app.launch.preflight.subtitle',
        defaultMessage: '{name} · Minecraft {version} · {loader}',
    },
    blockHint: {
        id: 'app.launch.preflight.block-hint',
        defaultMessage: 'This launch will most likely fail. Fix the items below first.',
    },
    warnHint: {
        id: 'app.launch.preflight.warn-hint',
        defaultMessage: 'The game will start, but these can cost performance or a crash later.',
    },
    block: { id: 'app.launch.preflight.badge.block', defaultMessage: 'Blocking' },
    warn: { id: 'app.launch.preflight.badge.warn', defaultMessage: 'Warning' },
    launchAnyway: {
        id: 'app.launch.preflight.launch-anyway',
        defaultMessage: 'Launch anyway',
    },
    launch: { id: 'app.launch.preflight.launch', defaultMessage: 'Launch' },
    cancel: { id: 'app.launch.preflight.cancel', defaultMessage: 'Cancel' },
    openSettings: {
        id: 'app.launch.preflight.open-settings',
        defaultMessage: 'Open Java & performance settings',
    },
})

const modal = ref<InstanceType<typeof NewModal> | null>(null)
const facts = ref<PreflightFacts | null>(null)
const issues = ref<PreflightIssue[]>([])
const result = ref<PreflightResult | null>(null)
let resolveAsk: ((allowed: boolean) => void) | null = null

function settle(allowed: boolean) {
    modal.value?.hide()
    resolveAsk?.(allowed)
    resolveAsk = null
}

async function ask(preflight: PreflightResult, launchFacts: PreflightFacts): Promise<boolean> {
    result.value = preflight
    issues.value = preflight.issues
    facts.value = launchFacts
    modal.value?.show()
    return await new Promise<boolean>((resolve) => {
        resolveAsk = resolve
    })
}

async function openSettings() {
    settle(false)
    await router.push('/settings')
}

defineExpose({ ask })
</script>

<template>
    <NewModal
        ref="modal"
        :header="formatMessage(messages.title)"
        :closable="true"
        max-width="min(34rem, 94vw)"
    >
        <div class="preflight">
            <p v-if="facts" class="preflight-subtitle">
                {{
                    formatMessage(messages.subtitle, {
                        name: facts.instanceName,
                        version: facts.gameVersion,
                        loader: facts.loader,
                    })
                }}
            </p>

            <p
                v-if="result?.level === 'block'"
                class="preflight-hint preflight-hint-block"
                role="alert"
            >
                {{ formatMessage(messages.blockHint) }}
            </p>
            <p v-else class="preflight-hint">{{ formatMessage(messages.warnHint) }}</p>

            <ul class="preflight-list">
                <li
                    v-for="issue in issues"
                    :key="issue.id"
                    class="preflight-item"
                    :class="`preflight-item-${issue.level}`"
                >
                    <span class="preflight-badge" :class="`preflight-badge-${issue.level}`">
                        {{
                            formatMessage(issue.level === 'block' ? messages.block : messages.warn)
                        }}
                    </span>
                    <div class="preflight-text">
                        <span class="preflight-title">{{ issue.title }}</span>
                        <span class="preflight-detail">{{ issue.detail }}</span>
                    </div>
                </li>
            </ul>
        </div>

        <template #actions>
            <div class="preflight-actions">
                <Button type="outlined" native-type="button" @click="openSettings">
                    {{ formatMessage(messages.openSettings) }}
                </Button>
                <div class="preflight-actions-main">
                    <Button type="outlined" native-type="button" @click="settle(false)">
                        {{ formatMessage(messages.cancel) }}
                    </Button>
                    <Button type="colored" color="brand" @click="settle(true)">
                        {{
                            formatMessage(
                                result?.level === 'block' ? messages.launchAnyway : messages.launch,
                            )
                        }}
                    </Button>
                </div>
            </div>
        </template>
    </NewModal>
</template>

<style scoped>
.preflight {
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
}

.preflight-subtitle {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-tertiary);
}

.preflight-hint {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-tertiary);
}

.preflight-hint-block {
    color: var(--color-red);
}

.preflight-list {
    display: flex;
    flex-direction: column;
    gap: var(--gap-sm);
    margin: 0;
    padding: 0;
    list-style: none;
}

.preflight-item {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--gap-sm);
    align-items: start;
    padding: var(--gap-sm) var(--gap-md);
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-md);
    background: var(--surface-1);
}

.preflight-item-block {
    border-color: color-mix(in srgb, var(--color-red) 35%, var(--surface-4));
}

.preflight-badge {
    padding: 1px 8px;
    border-radius: 999px;
    border: 1px solid var(--surface-5);
    font-size: var(--font-size-xs, 11px);
    white-space: nowrap;
}

.preflight-badge-block {
    border-color: color-mix(in srgb, var(--color-red) 45%, transparent);
    color: var(--color-red);
}

.preflight-badge-warn {
    border-color: color-mix(in srgb, var(--color-orange) 45%, transparent);
    color: var(--color-orange);
}

.preflight-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.preflight-title {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text-primary);
}

.preflight-detail {
    font-size: var(--font-size-sm);
    line-height: 1.6;
    color: var(--color-text-tertiary);
}

.preflight-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--gap-sm);
    flex-wrap: wrap;
    width: 100%;
}

.preflight-actions-main {
    display: flex;
    gap: var(--gap-sm);
}
</style>
