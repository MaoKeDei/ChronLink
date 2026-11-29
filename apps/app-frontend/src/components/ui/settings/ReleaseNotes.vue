<script setup lang="ts">
import { RefreshCwIcon } from '@modrinth/assets'
import { Button, defineMessages, useVIntl } from '@modrinth/ui'
import { computed, onMounted, ref } from 'vue'

import {
    fetchReleaseNotes,
    isNewerThan,
    normalizeVersion,
    parseReleaseBody,
    type ReleaseNote,
    releasesSince,
} from '@/helpers/release-notes'

import SettingsSection from './SettingsSection.vue'

const { formatMessage } = useVIntl()

const props = withDefaults(defineProps<{ currentVersion?: string }>(), {
    currentVersion: '',
})

const messages = defineMessages({
    title: { id: 'app.settings.updates.notes.title', defaultMessage: 'Release notes' },
    description: {
        id: 'app.settings.updates.notes.description',
        defaultMessage:
            'Every version between yours and the newest one, straight from the release page.',
    },
    refresh: { id: 'app.settings.updates.notes.refresh', defaultMessage: 'Refresh' },
    refreshing: { id: 'app.settings.updates.notes.refreshing', defaultMessage: 'Loading…' },
    loading: {
        id: 'app.settings.updates.notes.loading',
        defaultMessage: 'Fetching release notes…',
    },
    loadFailed: {
        id: 'app.settings.updates.notes.load-failed',
        defaultMessage: 'Could not load release notes: {message}',
    },
    current: { id: 'app.settings.updates.notes.current', defaultMessage: 'Your version' },
    latest: { id: 'app.settings.updates.notes.latest', defaultMessage: 'Newest version' },
    upToDate: {
        id: 'app.settings.updates.notes.up-to-date',
        defaultMessage: 'You are on the newest published version.',
    },
    skipped: {
        id: 'app.settings.updates.notes.skipped',
        defaultMessage:
            'You are {count} versions behind: upgrading from {current} to {latest} covers all of the notes below.',
    },
    prerelease: { id: 'app.settings.updates.notes.prerelease', defaultMessage: 'Beta' },
    expand: { id: 'app.settings.updates.notes.expand', defaultMessage: 'Show details' },
    collapse: { id: 'app.settings.updates.notes.collapse', defaultMessage: 'Hide details' },
    empty: { id: 'app.settings.updates.notes.empty', defaultMessage: 'No published releases yet.' },
    openRelease: {
        id: 'app.settings.updates.notes.open-release',
        defaultMessage: 'Open on GitHub',
    },
})

const loading = ref(false)
const error = ref<string | null>(null)
const notes = ref<ReleaseNote[]>([])
const expanded = ref<Record<string, boolean>>({})

const current = computed(() => normalizeVersion(props.currentVersion ?? ''))
const latest = computed(() => notes.value[0]?.version ?? '')

const pendingVersions = computed(() => {
    if (!current.value || !latest.value) return []
    return releasesSince(notes.value, current.value, latest.value)
})

function blocksFor(note: ReleaseNote) {
    return parseReleaseBody(note.body)
}

function isExpanded(version: string): boolean {
    return expanded.value[version] === true
}

function toggle(version: string): void {
    expanded.value = { ...expanded.value, [version]: !isExpanded(version) }
}

function formatDate(publishedAt: string): string {
    if (!publishedAt) return ''
    const date = new Date(publishedAt)
    if (Number.isNaN(date.getTime())) return ''
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
        date.getDate(),
    ).padStart(2, '0')}`
}

function versionTone(note: ReleaseNote): 'current' | 'newer' | 'older' {
    if (!current.value) return 'older'
    if (note.version === current.value) return 'current'
    return isNewerThan(note.version, current.value) ? 'newer' : 'older'
}

async function load(force = false): Promise<void> {
    if (loading.value) return
    loading.value = true
    error.value = null
    try {
        const list = await fetchReleaseNotes({ force })
        notes.value = list
        if (list[0]) expanded.value = { [list[0].version]: true }
    } catch (cause) {
        error.value = cause instanceof Error ? cause.message : String(cause)
    } finally {
        loading.value = false
    }
}

onMounted(() => {
    void load()
})
</script>

<template>
    <SettingsSection
        :title="formatMessage(messages.title)"
        :description="formatMessage(messages.description)"
    >
        <div class="notes-panel">
            <div class="notes-heading">
                <div class="notes-summary">
                    <span v-if="current" class="notes-summary-item">
                        {{ formatMessage(messages.current) }}
                        <strong>{{ current }}</strong>
                    </span>
                    <span v-if="latest" class="notes-summary-item">
                        {{ formatMessage(messages.latest) }}
                        <strong>{{ latest }}</strong>
                    </span>
                </div>
                <Button
                    type="outlined"
                    native-type="button"
                    :disabled="loading"
                    @click="load(true)"
                >
                    <RefreshCwIcon :class="{ 'animate-spin': loading }" />
                    {{ formatMessage(loading ? messages.refreshing : messages.refresh) }}
                </Button>
            </div>

            <p v-if="error" class="notes-error" role="alert">
                {{ formatMessage(messages.loadFailed, { message: error }) }}
            </p>
            <p v-else-if="loading && !notes.length" class="notes-muted">
                {{ formatMessage(messages.loading) }}
            </p>

            <p
                v-if="!error && current && latest && pendingVersions.length"
                class="notes-behind"
                role="status"
            >
                {{
                    formatMessage(messages.skipped, {
                        count: pendingVersions.length,
                        current,
                        latest,
                    })
                }}
            </p>
            <p
                v-else-if="!error && current && latest && !pendingVersions.length"
                class="notes-current"
                role="status"
            >
                {{ formatMessage(messages.upToDate) }}
            </p>

            <p v-if="!loading && !error && !notes.length" class="notes-muted">
                {{ formatMessage(messages.empty) }}
            </p>

            <ul v-if="notes.length" class="notes-list">
                <li
                    v-for="note in notes"
                    :key="note.version"
                    class="notes-row"
                    :class="`notes-row-${versionTone(note)}`"
                >
                    <div class="notes-row-head">
                        <div class="notes-row-title">
                            <span class="notes-version">{{ note.version }}</span>
                            <span v-if="note.prerelease" class="notes-badge notes-badge-beta">{{
                                formatMessage(messages.prerelease)
                            }}</span>
                            <span
                                v-if="versionTone(note) === 'current'"
                                class="notes-badge notes-badge-current"
                                >{{ formatMessage(messages.current) }}</span
                            >
                            <span v-if="formatDate(note.publishedAt)" class="notes-date">{{
                                formatDate(note.publishedAt)
                            }}</span>
                        </div>
                        <div class="notes-row-actions">
                            <button
                                type="button"
                                class="notes-toggle"
                                @click="toggle(note.version)"
                            >
                                {{
                                    formatMessage(
                                        isExpanded(note.version)
                                            ? messages.collapse
                                            : messages.expand,
                                    )
                                }}
                            </button>
                        </div>
                    </div>

                    <div
                        v-if="isExpanded(note.version) && blocksFor(note).length"
                        class="notes-body"
                    >
                        <template v-for="(block, index) in blocksFor(note)" :key="index">
                            <p v-if="block.kind === 'heading'" class="notes-block-heading">
                                {{ block.text }}
                            </p>
                            <p v-else-if="block.kind === 'bullet'" class="notes-block-bullet">
                                {{ block.text }}
                            </p>
                            <p v-else class="notes-block-text">{{ block.text }}</p>
                        </template>
                        <a
                            v-if="note.url"
                            class="notes-link"
                            :href="note.url"
                            target="_blank"
                            rel="noreferrer noopener"
                        >
                            {{ formatMessage(messages.openRelease) }} →
                        </a>
                    </div>
                    <p v-else-if="!isExpanded(note.version)" class="notes-preview">
                        {{ blocksFor(note)[0]?.text ?? '' }}
                    </p>
                </li>
            </ul>
        </div>
    </SettingsSection>
</template>

<style scoped>
.notes-panel {
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
    padding: var(--gap-lg);
}

.notes-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--gap-md);
    flex-wrap: wrap;
}

.notes-summary {
    display: flex;
    flex-wrap: wrap;
    gap: var(--gap-sm) var(--gap-md);
    font-size: var(--font-size-sm);
    color: var(--color-text-tertiary);
}

.notes-summary-item strong {
    color: var(--color-text-primary);
    font-weight: 600;
    margin-left: 4px;
}

.notes-muted {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-tertiary);
}

.notes-error {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-red);
}

.notes-behind,
.notes-current {
    margin: 0;
    padding: var(--gap-sm) var(--gap-md);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    border: 1px solid var(--surface-4);
    background: var(--surface-1);
}

.notes-behind {
    color: var(--color-text-primary);
}

.notes-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-md);
    background: var(--surface-1);
    overflow: hidden;
}

.notes-row {
    padding: var(--gap-md);
    border-bottom: 1px solid var(--surface-3);
    display: flex;
    flex-direction: column;
    gap: var(--gap-sm);
}

.notes-row:last-child {
    border-bottom: none;
}

.notes-row-older {
    opacity: 0.62;
}

.notes-row-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--gap-md);
}

.notes-row-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--gap-xs, 6px);
    min-width: 0;
}

.notes-version {
    font-family: var(--mono-font, monospace);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-text-primary);
}

.notes-badge {
    padding: 1px 8px;
    border-radius: 999px;
    border: 1px solid var(--surface-5);
    font-size: var(--font-size-xs, 11px);
    color: var(--color-text-tertiary);
    background: var(--surface-2);
}

.notes-badge-current {
    border-color: var(--color-green);
    color: var(--color-green);
}

.notes-date {
    font-size: var(--font-size-xs, 11px);
    color: var(--color-text-tertiary);
}

.notes-toggle {
    border: none;
    background: none;
    padding: 0;
    font-size: var(--font-size-sm);
    color: var(--color-brand);
    cursor: pointer;
}

.notes-toggle:hover {
    text-decoration: underline;
}

.notes-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-left: var(--gap-sm);
    border-left: 2px solid var(--surface-4);
}

.notes-block-heading {
    margin: 6px 0 0;
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text-primary);
}

.notes-block-bullet {
    margin: 0;
    padding-left: 12px;
    position: relative;
    font-size: var(--font-size-sm);
    color: var(--color-text-tertiary);
    line-height: 1.6;
}

.notes-block-bullet::before {
    content: '';
    position: absolute;
    left: 2px;
    top: 0.7em;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--color-text-tertiary);
}

.notes-block-text {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-tertiary);
    line-height: 1.6;
}

.notes-preview {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-tertiary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.notes-link {
    margin-top: var(--gap-sm);
    font-size: var(--font-size-sm);
    color: var(--color-brand);
    text-decoration: none;
}

.notes-link:hover {
    text-decoration: underline;
}
</style>
