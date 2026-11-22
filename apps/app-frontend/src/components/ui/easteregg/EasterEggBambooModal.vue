<script setup lang="ts">
import { defineMessages, NewModal, useVIntl } from '@modrinth/ui'
import { ref } from 'vue'

import pandaMark from '@/assets/panda-mark.png'
import { ChronLinkBrandConfig } from '@/config'

const { formatMessage } = useVIntl()

const messages = defineMessages({
    title: {
        id: 'app.settings.about.easteregg.bamboo-title',
        defaultMessage: 'You found the bamboo',
    },
    tagline: {
        id: 'app.settings.about.easteregg.bamboo-tagline',
        defaultMessage: 'You happy, I happy.',
    },
    hint: {
        id: 'app.settings.about.easteregg.bamboo-hint',
        defaultMessage: 'Built and maintained by {name}. This corner is ours, not inherited.',
    },
    source: {
        id: 'app.settings.about.easteregg.bamboo-source',
        defaultMessage: 'Project source',
    },
})

const modal = ref<InstanceType<typeof NewModal> | null>(null)

function show() {
    modal.value?.show()
}

defineExpose({ show })
</script>

<template>
    <NewModal
        ref="modal"
        :header="formatMessage(messages.title)"
        width="min(420px, calc(100vw - 2rem))"
        max-width="420px"
        noblur
    >
        <div class="bamboo-egg flex flex-col items-center gap-4 py-2 text-center">
            <div class="bamboo-egg-stage">
                <span class="bamboo-egg-halo" />
                <img :src="pandaMark" alt="" class="bamboo-egg-mark" />
            </div>
            <div class="min-w-0">
                <p class="m-0 text-lg font-semibold text-[var(--color-text-primary)]">
                    {{ ChronLinkBrandConfig.productName }}
                </p>
                <p class="m-0 mt-1 text-sm text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.tagline) }}
                </p>
            </div>
            <p class="m-0 max-w-[19rem] text-xs leading-relaxed text-[var(--color-text-tertiary)]">
                {{ formatMessage(messages.hint, { name: '猫星河' }) }}
            </p>
            <a
                :href="ChronLinkBrandConfig.repositoryUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1.5 rounded-lg bg-surface-4 px-3 py-2 text-sm font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-surface-5"
            >
                {{ formatMessage(messages.source) }}
            </a>
        </div>
    </NewModal>
</template>

<style scoped>
.bamboo-egg-stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 9rem;
    height: 9rem;
}

.bamboo-egg-halo {
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: radial-gradient(circle at 50% 55%, #ffe1ea 0%, #fff5f7 70%, transparent 100%);
}

.bamboo-egg-mark {
    position: relative;
    width: 7rem;
    height: 7rem;
    object-fit: contain;
    animation: bamboo-egg-bob 5s ease-in-out infinite;
}

@keyframes bamboo-egg-bob {
    0%,
    100% {
        transform: translateY(0);
    }
    50% {
        transform: translateY(-5px);
    }
}

@media (prefers-reduced-motion: reduce) {
    .bamboo-egg-mark {
        animation: none;
    }
}
</style>
