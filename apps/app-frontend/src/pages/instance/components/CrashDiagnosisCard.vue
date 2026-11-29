<script setup lang="ts">
import { CopyIcon, RefreshCwIcon, ScanEyeIcon } from '@modrinth/assets'
import { Button, defineMessages, useVIntl } from '@modrinth/ui'
import { computed, ref } from 'vue'

import type { CrashAnalysisResult } from '@/composables/useCrashAnalysis'
import { crashDiagnosisFor } from '@/helpers/crash-diagnosis'

const props = defineProps<{
    analysis: CrashAnalysisResult | null
    loading: boolean
    refresh: () => Promise<CrashAnalysisResult | null>
    error?: unknown
}>()

const { formatMessage } = useVIntl()

const messages = defineMessages({
    title: {
        id: 'instance.crash-diagnosis.title',
        defaultMessage: 'Crash diagnosis',
    },
    description: {
        id: 'instance.crash-diagnosis.description',
        defaultMessage:
            'Read the newest crash report and the last launch log, then point at the most likely cause.',
    },
    analyze: {
        id: 'instance.crash-diagnosis.analyze',
        defaultMessage: 'Analyze last crash',
    },
    reanalyze: {
        id: 'instance.crash-diagnosis.reanalyze',
        defaultMessage: 'Analyze again',
    },
    analyzing: {
        id: 'instance.crash-diagnosis.analyzing',
        defaultMessage: 'Analyzing…',
    },
    crashed: {
        id: 'instance.crash-diagnosis.status.crashed',
        defaultMessage: 'Crash detected',
    },
    clean: {
        id: 'instance.crash-diagnosis.status.clean',
        defaultMessage: 'No crash detected',
    },
    copy: {
        id: 'instance.crash-diagnosis.copy',
        defaultMessage: 'Copy diagnosis',
    },
    copied: {
        id: 'instance.crash-diagnosis.copied',
        defaultMessage: 'Diagnosis copied',
    },
    evidence: {
        id: 'instance.crash-diagnosis.evidence',
        defaultMessage: 'Evidence: {file}:{line} — {text}',
    },
    suspects: {
        id: 'instance.crash-diagnosis.suspects',
        defaultMessage: 'Content named in the error: {mods}',
    },
    changes: {
        id: 'instance.crash-diagnosis.changes',
        defaultMessage:
            'Changed since the last successful launch: {added} added, {removed} removed, {modified} modified.',
    },
    noCrashLog: {
        id: 'instance.crash-diagnosis.no-crash-log',
        defaultMessage:
            'No crash report or crash marker was found for this instance. Nothing to diagnose right now.',
    },
})

const copied = ref(false)

const finding = computed(() => props.analysis?.findings[0] ?? null)
const diagnosis = computed(() => (finding.value ? crashDiagnosisFor(finding.value.id) : null))
const evidence = computed(() => finding.value?.evidence[0] ?? null)
const suspects = computed(() =>
    (props.analysis?.mods ?? [])
        .map((mod) => mod.name || mod.file_name)
        .filter(Boolean)
        .slice(0, 6),
)
const changeCounts = computed(() => props.analysis?.mod_change_counts ?? null)
const hasChanges = computed(() => {
    const counts = changeCounts.value
    return !!counts && counts.added + counts.removed + counts.modified > 0
})

async function analyze() {
    copied.value = false
    try {
        await props.refresh()
    } catch {
        // The page-level error state already covers this; keep the card quiet.
    }
}

function diagnoseText(): string {
    if (!props.analysis) return ''
    const lines = [
        `${formatMessage(messages.title)}: ${props.analysis.instance_id}`,
        props.analysis.crashed ? formatMessage(messages.crashed) : formatMessage(messages.clean),
    ]
    if (diagnosis.value) {
        lines.push(formatMessage(diagnosis.value[0]), formatMessage(diagnosis.value[1]))
    }
    if (evidence.value) {
        lines.push(
            formatMessage(messages.evidence, {
                file: evidence.value.filename,
                line: String(evidence.value.line),
                text: evidence.value.text,
            }),
        )
    }
    if (suspects.value.length) {
        lines.push(formatMessage(messages.suspects, { mods: suspects.value.join(', ') }))
    }
    if (hasChanges.value && changeCounts.value) {
        lines.push(
            formatMessage(messages.changes, {
                added: String(changeCounts.value.added),
                removed: String(changeCounts.value.removed),
                modified: String(changeCounts.value.modified),
            }),
        )
    }
    return lines.join('\n')
}

async function copyDiagnosis() {
    const text = diagnoseText()
    if (!text) return
    try {
        await navigator.clipboard.writeText(text)
        copied.value = true
        setTimeout(() => (copied.value = false), 2000)
    } catch {
        copied.value = false
    }
}
</script>

<template>
    <div class="crash-diagnosis-card">
        <div class="crash-diagnosis-header">
            <div class="flex min-w-0 flex-col gap-1">
                <h3 class="crash-diagnosis-title">{{ formatMessage(messages.title) }}</h3>
                <p class="crash-diagnosis-description">{{ formatMessage(messages.description) }}</p>
            </div>
            <div class="flex flex-wrap gap-2">
                <Button type="outlined" native-type="button" :disabled="loading" @click="analyze">
                    <RefreshCwIcon v-if="analysis" :class="{ 'animate-spin': loading }" />
                    <ScanEyeIcon v-else />
                    {{
                        formatMessage(
                            loading
                                ? messages.analyzing
                                : analysis
                                  ? messages.reanalyze
                                  : messages.analyze,
                        )
                    }}
                </Button>
                <Button v-if="analysis" type="outlined" native-type="button" @click="copyDiagnosis">
                    <CopyIcon />
                    {{ formatMessage(copied ? messages.copied : messages.copy) }}
                </Button>
            </div>
        </div>

        <div v-if="analysis" class="crash-diagnosis-body">
            <div class="crash-diagnosis-status">
                <span
                    class="crash-diagnosis-badge"
                    :class="
                        analysis.crashed ? 'crash-diagnosis-badge-bad' : 'crash-diagnosis-badge-ok'
                    "
                >
                    <span class="crash-diagnosis-dot" aria-hidden="true"></span>
                    {{ formatMessage(analysis.crashed ? messages.crashed : messages.clean) }}
                </span>
                <span v-if="finding" class="crash-diagnosis-confidence">
                    {{ finding.confidence }}
                </span>
            </div>

            <p v-if="diagnosis" class="crash-diagnosis-headline">
                {{ formatMessage(diagnosis[0]) }}
            </p>
            <p v-if="diagnosis" class="crash-diagnosis-action">
                {{ formatMessage(diagnosis[1]) }}
            </p>
            <p v-if="evidence" class="crash-diagnosis-evidence">
                {{
                    formatMessage(messages.evidence, {
                        file: evidence.filename,
                        line: String(evidence.line),
                        text: evidence.text,
                    })
                }}
            </p>

            <p v-if="suspects.length" class="crash-diagnosis-line">
                {{ formatMessage(messages.suspects, { mods: suspects.join('、') }) }}
            </p>
            <p v-if="hasChanges && changeCounts" class="crash-diagnosis-line">
                {{
                    formatMessage(messages.changes, {
                        added: String(changeCounts.added),
                        removed: String(changeCounts.removed),
                        modified: String(changeCounts.modified),
                    })
                }}
            </p>

            <p v-if="!analysis.crashed && !finding" class="crash-diagnosis-line">
                {{ formatMessage(messages.noCrashLog) }}
            </p>
        </div>
        <p v-else class="crash-diagnosis-idle">
            {{ formatMessage(messages.description) }}
        </p>
    </div>
</template>

<style scoped>
.crash-diagnosis-card {
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
    padding: var(--gap-lg);
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
}

.crash-diagnosis-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--gap-md);
    flex-wrap: wrap;
}

.crash-diagnosis-title {
    margin: 0;
    color: var(--color-text-primary);
    font-size: 1rem;
    font-weight: 600;
}

.crash-diagnosis-description {
    margin: 0;
    color: var(--color-text-tertiary);
    font-size: 0.8125rem;
    line-height: 1.45;
}

.crash-diagnosis-body {
    display: flex;
    flex-direction: column;
    gap: var(--gap-sm);
}

.crash-diagnosis-status {
    display: flex;
    align-items: center;
    gap: var(--gap-sm);
}

.crash-diagnosis-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.125rem 0.5rem;
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
    font-size: 0.75rem;
    font-weight: 600;
}

.crash-diagnosis-badge-ok {
    border-color: color-mix(in srgb, var(--color-green) 45%, var(--surface-4));
    color: var(--color-green);
}

.crash-diagnosis-badge-bad {
    border-color: color-mix(in srgb, var(--color-red) 45%, var(--surface-4));
    color: var(--color-red);
}

.crash-diagnosis-dot {
    width: 0.375rem;
    height: 0.375rem;
    border-radius: 999px;
    background: currentColor;
}

.crash-diagnosis-confidence {
    color: var(--color-text-tertiary);
    font-size: 0.75rem;
}

.crash-diagnosis-headline {
    margin: 0;
    color: var(--color-text-primary);
    font-weight: 600;
}

.crash-diagnosis-action,
.crash-diagnosis-line {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: 0.8125rem;
    line-height: 1.5;
}

.crash-diagnosis-evidence {
    margin: 0;
    padding: var(--gap-xs) var(--gap-sm);
    border-left: 2px solid var(--surface-5);
    color: var(--color-text-tertiary);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.75rem;
    word-break: break-all;
}

.crash-diagnosis-idle {
    margin: 0;
    color: var(--color-text-tertiary);
    font-size: 0.8125rem;
}
</style>
