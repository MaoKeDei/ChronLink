<template>
    <div class="flex flex-col gap-3">
        <div role="radiogroup" class="flex flex-col gap-2">
            <OobeChoice
                v-for="option in options"
                :key="option.value"
                role="radio"
                :selected="selected === option.value"
                @select="choose(option.value)"
            >
                <template #leading>
                    <span
                        class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
                        :class="
                            selected === option.value
                                ? 'bg-brand text-[var(--color-accent-contrast)]'
                                : 'bg-surface-4 text-[var(--color-text-tertiary)]'
                        "
                    >
                        <svg
                            v-if="option.value === 'novice'"
                            viewBox="0 0 24 24"
                            class="size-4"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            aria-hidden="true"
                        >
                            <path d="M12 3l1.8 4.7L19 9.5l-4.2 1.8L12 16l-2.8-4.7L5 9.5l4.2-1.8z" />
                        </svg>
                        <svg
                            v-else
                            viewBox="0 0 24 24"
                            class="size-4"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            aria-hidden="true"
                        >
                            <path d="M4 6h16M4 12h16M4 18h10" />
                        </svg>
                    </span>
                </template>
                <span class="text-sm font-semibold text-[var(--color-text-primary)]">
                    {{ formatMessage(option.label) }}
                </span>
                <span class="text-sm leading-relaxed text-[var(--color-text-tertiary)]">
                    {{ formatMessage(option.detail) }}
                </span>
                <template #trailing>
                    <CheckIcon v-if="selected === option.value" class="size-4 shrink-0" />
                </template>
            </OobeChoice>
        </div>
        <p class="m-0 text-sm leading-relaxed text-[var(--color-text-tertiary)]">
            {{ formatMessage(messages.later) }}
        </p>
    </div>
</template>

<script setup lang="ts">
import { CheckIcon } from '@modrinth/assets'
import { defineMessages, type MessageDescriptor, useVIntl } from '@modrinth/ui'
import { ref } from 'vue'

import { type CompanionMode, getCompanionMode, setCompanionMode } from '@/helpers/companion'

import { useOobeStep } from '../../context'
import OobeChoice from '../../parts/OobeChoice.vue'

const { formatMessage } = useVIntl()
const step = useOobeStep()

const messages = defineMessages({
    noviceLabel: { id: 'app.oobe.experience.novice.label', defaultMessage: 'I am new here' },
    noviceDetail: {
        id: 'app.oobe.experience.novice.detail',
        defaultMessage:
            'The AI companion walks you through this setup and stays one click away afterwards: how to install Java, create an instance, grab a modpack and play with friends.',
    },
    proLabel: {
        id: 'app.oobe.experience.pro.label',
        defaultMessage: 'I know my way around',
    },
    proDetail: {
        id: 'app.oobe.experience.pro.detail',
        defaultMessage:
            'No helper panels, no tips. The launcher stays exactly as it is, and you can still open the AI companion from the bottom-right corner whenever you want.',
    },
    later: {
        id: 'app.oobe.experience.later',
        defaultMessage:
            'Switch any time: Settings → About → Replay the onboarding asks this again.',
    },
})

const options: { value: CompanionMode; label: MessageDescriptor; detail: MessageDescriptor }[] = [
    { value: 'novice', label: messages.noviceLabel, detail: messages.noviceDetail },
    { value: 'pro', label: messages.proLabel, detail: messages.proDetail },
]

const selected = ref<CompanionMode | null>(getCompanionMode())

function choose(mode: CompanionMode) {
    selected.value = mode
    setCompanionMode(mode)
    step.markChanged()
}
</script>
