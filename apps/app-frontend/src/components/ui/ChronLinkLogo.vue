<template>
    <div
        aria-label="竹络"
        class="flex h-full items-center gap-2 font-extrabold text-[var(--color-text-primary)]"
    >
        <img
            aria-hidden="true"
            class="aspect-square h-full object-contain"
            :src="chronlinkVisual"
        />
        <span v-if="!iconOnly" class="hidden text-sm tracking-wide xl:inline">竹络</span>
    </div>
</template>

<script setup lang="ts">
import chronlinkVisual from '@modrinth/assets/branding/chronlink.png'

defineProps<{
    iconOnly?: boolean
}>()
</script>
