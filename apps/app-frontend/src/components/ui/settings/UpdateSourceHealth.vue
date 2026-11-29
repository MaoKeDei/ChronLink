<script setup lang="ts">
import { RefreshCwIcon } from '@modrinth/assets'
import { Button, defineMessages, useVIntl } from '@modrinth/ui'
import { getVersion } from '@tauri-apps/api/app'
import { computed, onMounted, ref, watch } from 'vue'

import { launcherAnnouncements } from '@/announcements/catalog'
import {
    fastestProbe,
    loadUpdateSources,
    probeUpdateSources,
    UPDATE_SOURCE_PROBE_BYTES,
    type UpdateSourceProbe,
} from '@/helpers/update-sources'

import SettingsSection from './SettingsSection.vue'

const { formatMessage } = useVIntl()

const props = withDefaults(defineProps<{ channel?: string }>(), { channel: undefined })

const messages = defineMessages({
    title: {
        id: 'app.settings.updates.sources.title',
        defaultMessage: 'Download sources',
    },
    description: {
        id: 'app.settings.updates.sources.description',
        defaultMessage:
            'Measure how quickly each update mirror responds before an update needs it.',
    },
    recheck: {
        id: 'app.settings.updates.sources.recheck',
        defaultMessage: 'Measure again',
    },
    rechecking: {
        id: 'app.settings.updates.sources.rechecking',
        defaultMessage: 'Measuring…',
    },
    ok: {
        id: 'app.settings.updates.sources.status.ok',
        defaultMessage: 'Available',
    },
    slow: {
        id: 'app.settings.updates.sources.status.slow',
        defaultMessage: 'Slow',
    },
    failed: {
        id: 'app.settings.updates.sources.status.failed',
        defaultMessage: 'Unreachable',
    },
    recommended: {
        id: 'app.settings.updates.sources.recommended',
        defaultMessage: 'Fastest right now: {label}',
    },
    noRecommendation: {
        id: 'app.settings.updates.sources.no-recommendation',
        defaultMessage:
            'None of the sources answered within the timeout. Checking for updates may fail on this network.',
    },
    idle: {
        id: 'app.settings.updates.sources.idle',
        defaultMessage: 'Measuring download sources…',
    },
    loadFailed: {
        id: 'app.settings.updates.sources.load-failed',
        defaultMessage: 'Could not read the update manifest: {message}',
    },
    sampleNote: {
        id: 'app.settings.updates.sources.sample-note',
        defaultMessage:
            'Each probe downloads at most {size} KiB of the update package and times out after 12 seconds.',
    },
    version: {
        id: 'app.settings.updates.sources.version',
        defaultMessage: 'Latest version: {version}',
    },
    versionCurrent: {
        id: 'app.settings.updates.sources.version-current',
        defaultMessage: 'Current {current} · latest {latest}',
    },
    versionGap: {
        id: 'app.settings.updates.sources.version-gap',
        defaultMessage: '· {count} versions behind',
    },
    versionUpToDate: {
        id: 'app.settings.updates.sources.version-up-to-date',
        defaultMessage: '· up to date',
    },
})

const probing = ref(false)
const currentVersion = ref('')
const probes = ref<UpdateSourceProbe[]>([])
const loadError = ref<string | null>(null)
const latestVersion = ref<string | null>(null)
const recommended = ref<UpdateSourceProbe | undefined>()

const statusMessages = {
    ok: messages.ok,
    slow: messages.slow,
    failed: messages.failed,
} as const

async function measure(preferredChannel?: string) {
    if (probing.value) return
    probing.value = true
    loadError.value = null
    try {
        const list = await loadUpdateSources(preferredChannel)
        latestVersion.value = list.version ?? null
        probes.value = await probeUpdateSources(list)
        recommended.value = fastestProbe(probes.value)
    } catch (error) {
        loadError.value = error instanceof Error ? error.message : String(error)
        probes.value = []
        recommended.value = undefined
    } finally {
        probing.value = false
    }
}

function versionParts(version: string): number[] {
    return version
        .split(/[^0-9]+/)
        .filter(Boolean)
        .map((part) => Number(part))
}

function isNewer(candidate: string, base: string): boolean {
    const left = versionParts(candidate)
    const right = versionParts(base)
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
        const a = left[index] ?? 0
        const b = right[index] ?? 0
        if (a !== b) return a > b
    }
    return false
}

const versionGap = computed(() => {
    const latest = latestVersion.value
    const current = currentVersion.value
    if (!latest || !current) return null
    if (!isNewer(latest, current)) return 0
    return launcherAnnouncements.filter(
        (announcement) =>
            isNewer(announcement.version, current) && !isNewer(announcement.version, latest),
    ).length
})

function formatSpeed(probe: UpdateSourceProbe): string {
    if (!probe.speedKib) return '—'
    if (probe.speedKib >= 1024) return `${(probe.speedKib / 1024).toFixed(1)} MB/s`
    return `${probe.speedKib} KB/s`
}

function formatLatency(probe: UpdateSourceProbe): string {
    return probe.latencyMs === undefined ? '—' : `${(probe.latencyMs / 1000).toFixed(2)}s`
}

function shortUrl(url: string): string {
    try {
        const parsed = new URL(url)
        return `${parsed.host}${parsed.pathname.replace(/\/dist\//, '/…/')}`
    } catch {
        return url
    }
}

onMounted(async () => {
    void measure(props.channel)
    try {
        currentVersion.value = await getVersion()
    } catch {
        currentVersion.value = ''
    }
})

watch(
    () => props.channel,
    (channel) => {
        void measure(channel)
    },
)
</script>

<template>
    <SettingsSection
        :title="formatMessage(messages.title)"
        :description="formatMessage(messages.description)"
    >
        <div class="source-health-panel">
            <div class="source-health-heading">
                <div class="flex min-w-0 flex-col gap-1">
                    <p v-if="latestVersion" class="m-0 text-sm text-[var(--color-text-tertiary)]">
                        <template v-if="currentVersion && versionGap !== null">
                            {{
                                formatMessage(messages.versionCurrent, {
                                    current: currentVersion,
                                    latest: latestVersion,
                                })
                            }}
                            {{
                                versionGap > 0
                                    ? formatMessage(messages.versionGap, {
                                          count: String(versionGap),
                                      })
                                    : formatMessage(messages.versionUpToDate)
                            }}
                        </template>
                        <template v-else>
                            {{ formatMessage(messages.version, { version: latestVersion }) }}
                        </template>
                    </p>
                    <p class="m-0 text-sm text-[var(--color-text-tertiary)]">
                        {{
                            formatMessage(messages.sampleNote, {
                                size: UPDATE_SOURCE_PROBE_BYTES / 1024,
                            })
                        }}
                    </p>
                </div>
                <Button
                    type="outlined"
                    native-type="button"
                    :disabled="probing"
                    @click="measure(channel)"
                >
                    <RefreshCwIcon :class="{ 'animate-spin': probing }" />
                    {{ formatMessage(probing ? messages.rechecking : messages.recheck) }}
                </Button>
            </div>

            <p v-if="loadError" class="source-health-error" role="alert">
                {{ formatMessage(messages.loadFailed, { message: loadError }) }}
            </p>

            <ul v-else-if="probes.length" class="source-health-list">
                <li v-for="probe in probes" :key="probe.url" class="source-health-row">
                    <div class="flex min-w-0 flex-col gap-1">
                        <span class="source-health-name">{{ probe.label }}</span>
                        <span class="source-health-url" :title="probe.url">{{
                            shortUrl(probe.url)
                        }}</span>
                        <span v-if="probe.detail" class="source-health-detail">{{
                            probe.detail
                        }}</span>
                    </div>
                    <div class="source-health-metrics">
                        <span class="source-health-speed">{{ formatSpeed(probe) }}</span>
                        <span class="source-health-latency">{{ formatLatency(probe) }}</span>
                        <span class="source-badge" :class="`source-badge-${probe.status}`">
                            <span class="source-badge-dot" aria-hidden="true"></span>
                            {{ formatMessage(statusMessages[probe.status]) }}
                        </span>
                    </div>
                </li>
            </ul>

            <p v-else class="m-0 text-sm text-[var(--color-text-tertiary)]">
                {{ formatMessage(messages.idle) }}
            </p>

            <p v-if="recommended" class="source-health-conclusion">
                {{ formatMessage(messages.recommended, { label: recommended.label }) }}
            </p>
            <p v-else-if="probes.length && !probing" class="source-health-conclusion-warn">
                {{ formatMessage(messages.noRecommendation) }}
            </p>
        </div>
    </SettingsSection>
</template>

<style scoped>
.source-health-panel {
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
    padding: var(--gap-lg);
}

.source-health-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--gap-md);
    flex-wrap: wrap;
}

.source-health-list {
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

.source-health-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--gap-md);
    padding: var(--gap-md);
    border-bottom: 1px solid var(--surface-4);
}

.source-health-row:last-child {
    border-bottom: 0;
}

.source-health-name {
    color: var(--color-text-primary);
    font-weight: 600;
    font-size: 0.9375rem;
}

.source-health-url {
    color: var(--color-text-tertiary);
    font-size: 0.8125rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.source-health-detail {
    color: var(--color-red);
    font-size: 0.8125rem;
    line-height: 1.4;
}

.source-health-metrics {
    display: flex;
    align-items: center;
    gap: var(--gap-sm);
    font-variant-numeric: tabular-nums;
}

.source-health-speed,
.source-health-latency {
    color: var(--color-text-secondary);
    font-size: 0.8125rem;
    min-width: 4.5rem;
    text-align: right;
}

.source-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.125rem 0.5rem;
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
}

.source-badge-dot {
    width: 0.375rem;
    height: 0.375rem;
    border-radius: 999px;
    background: currentColor;
}

.source-badge-ok {
    border-color: color-mix(in srgb, var(--color-green) 45%, var(--surface-4));
    color: var(--color-green);
}

.source-badge-slow {
    border-color: color-mix(in srgb, var(--color-orange) 45%, var(--surface-4));
    color: var(--color-orange);
}

.source-badge-failed {
    border-color: color-mix(in srgb, var(--color-red) 45%, var(--surface-4));
    color: var(--color-red);
}

.source-health-conclusion {
    margin: 0;
    padding: var(--gap-sm) var(--gap-md);
    border: 1px solid color-mix(in srgb, var(--color-brand) 45%, var(--surface-4));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--color-brand) 10%, var(--surface-1));
    color: var(--color-brand);
    font-size: 0.875rem;
}

.source-health-conclusion-warn {
    margin: 0;
    padding: var(--gap-sm) var(--gap-md);
    border: 1px solid color-mix(in srgb, var(--color-red) 45%, var(--surface-4));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--color-red) 8%, var(--surface-1));
    color: var(--color-red);
    font-size: 0.875rem;
    line-height: 1.45;
}

.source-health-error {
    margin: 0;
    padding: var(--gap-sm) var(--gap-md);
    border: 1px solid color-mix(in srgb, var(--color-red) 45%, var(--surface-4));
    border-radius: var(--radius-sm);
    color: var(--color-red);
    font-size: 0.875rem;
}
</style>
