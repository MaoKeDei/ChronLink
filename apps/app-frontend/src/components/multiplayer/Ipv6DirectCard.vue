<script setup lang="ts">
import { GlobeIcon, SpinnerIcon } from '@modrinth/assets'
import { Button, Card, CopyCode, defineMessages, StyledInput, useVIntl } from '@modrinth/ui'
import { computed, onMounted, ref, watch } from 'vue'

import { ipv6Direct, type Ipv6LocalInfo, type Ipv6ProbeResult } from '@/helpers/ipv6-direct'

const { formatMessage } = useVIntl()

const messages = defineMessages({
    title: {
        id: 'app.multiplayer.ipv6.title',
        defaultMessage: 'Public IPv6 direct connection',
    },
    subtitle: {
        id: 'app.multiplayer.ipv6.subtitle',
        defaultMessage: 'No relay involved. Both sides need a public IPv6 address from their ISP.',
    },
    hostHeading: {
        id: 'app.multiplayer.ipv6.host-heading',
        defaultMessage: 'Share my address',
    },
    portLabel: {
        id: 'app.multiplayer.ipv6.port-label',
        defaultMessage: 'Game port',
    },
    noIpv6: {
        id: 'app.multiplayer.ipv6.no-ipv6',
        defaultMessage:
            'This computer has no public IPv6 address, so it cannot host. Ask your ISP for IPv6, or use a relay instead.',
    },
    shareHint: {
        id: 'app.multiplayer.ipv6.share-hint',
        defaultMessage: 'Send this to your friend. They paste it into Add Server.',
    },
    portFree: {
        id: 'app.multiplayer.ipv6.port-free',
        defaultMessage:
            'Nothing is listening on port {port} yet. Start the game and open the world to LAN first.',
    },
    portBusy: {
        id: 'app.multiplayer.ipv6.port-busy',
        defaultMessage:
            'Port {port} is in use. Make sure Windows Firewall and your router allow incoming traffic on it.',
    },
    joinHeading: {
        id: 'app.multiplayer.ipv6.join-heading',
        defaultMessage: 'Join a friend',
    },
    addressLabel: {
        id: 'app.multiplayer.ipv6.address-label',
        defaultMessage: 'Address',
    },
    test: {
        id: 'app.multiplayer.ipv6.test',
        defaultMessage: 'Test connection',
    },
    refresh: {
        id: 'app.multiplayer.ipv6.refresh',
        defaultMessage: 'Refresh',
    },
    testOk: {
        id: 'app.multiplayer.ipv6.test-ok',
        defaultMessage: 'Reachable — add it in game and you are in.',
    },
    testFailed: {
        id: 'app.multiplayer.ipv6.test-failed',
        defaultMessage: 'Not reachable',
    },
})

const port = ref('25565')
const address = ref('')
const localInfo = ref<Ipv6LocalInfo | null>(null)
const probeResult = ref<Ipv6ProbeResult | null>(null)
const isLoadingLocal = ref(false)
const isProbing = ref(false)

const validPort = computed(() => {
    const value = Number(port.value)
    return Number.isInteger(value) && value > 0 && value < 65536 ? value : null
})

async function loadLocal() {
    if (isLoadingLocal.value) return
    isLoadingLocal.value = true
    try {
        localInfo.value = await ipv6Direct.local(validPort.value ?? undefined)
    } catch (error) {
        console.error('Failed to read local IPv6 address', error)
        localInfo.value = null
    } finally {
        isLoadingLocal.value = false
    }
}

async function testConnection() {
    const target = address.value.trim()
    if (!target || isProbing.value) return
    isProbing.value = true
    probeResult.value = null
    try {
        probeResult.value = await ipv6Direct.probe(target)
    } catch (error) {
        console.error('IPv6 probe failed', error)
        probeResult.value = {
            ok: false,
            host: target,
            port: 0,
            detail: String(error),
        }
    } finally {
        isProbing.value = false
    }
}

watch(validPort, (value) => {
    if (value) void loadLocal()
})

onMounted(() => {
    void loadLocal()
})
</script>

<template>
    <Card class="!m-0">
        <div class="flex items-start gap-3">
            <div
                class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-highlight text-brand"
            >
                <GlobeIcon class="size-5" />
            </div>
            <div class="min-w-0">
                <h2 class="m-0 text-lg font-semibold text-[var(--color-text-primary)]">
                    {{ formatMessage(messages.title) }}
                </h2>
                <p class="mb-0 mt-1 text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.subtitle) }}
                </p>
            </div>
        </div>

        <div class="mt-4 grid gap-4 md:grid-cols-2">
            <div class="flex flex-col gap-2 rounded-xl bg-surface-2 p-4">
                <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-[var(--color-text-primary)]">
                        {{ formatMessage(messages.hostHeading) }}
                    </span>
                    <Button type="quiet" size="sm" :disabled="isLoadingLocal" @click="loadLocal">
                        <SpinnerIcon v-if="isLoadingLocal" class="size-4 animate-spin" />
                        {{ formatMessage(messages.refresh) }}
                    </Button>
                </div>

                <label class="flex flex-col gap-1">
                    <span class="text-xs text-[var(--color-text-tertiary)]">
                        {{ formatMessage(messages.portLabel) }}
                    </span>
                    <StyledInput v-model="port" inputmode="numeric" />
                </label>

                <p v-if="localInfo && !localInfo.available" class="m-0 text-sm text-red">
                    {{ formatMessage(messages.noIpv6) }}
                </p>

                <template v-else-if="localInfo?.share_address">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <code class="break-all text-sm text-[var(--color-text-primary)]">
                            {{ localInfo.share_address }}
                        </code>
                        <CopyCode :text="localInfo.share_address" />
                    </div>
                    <p class="m-0 text-xs text-[var(--color-text-tertiary)]">
                        {{ formatMessage(messages.shareHint) }}
                    </p>
                    <p
                        class="m-0 text-xs"
                        :class="
                            localInfo.port_free ? 'text-[var(--color-text-tertiary)]' : 'text-red'
                        "
                    >
                        {{
                            formatMessage(
                                localInfo.port_free ? messages.portFree : messages.portBusy,
                                { port: localInfo.port },
                            )
                        }}
                    </p>
                </template>
            </div>

            <div class="flex flex-col gap-2 rounded-xl bg-surface-2 p-4">
                <span class="font-semibold text-[var(--color-text-primary)]">
                    {{ formatMessage(messages.joinHeading) }}
                </span>

                <label class="flex flex-col gap-1">
                    <span class="text-xs text-[var(--color-text-tertiary)]">
                        {{ formatMessage(messages.addressLabel) }}
                    </span>
                    <StyledInput
                        v-model="address"
                        placeholder="[2408:8207:...]:25565"
                        @keyup.enter="testConnection"
                    />
                </label>

                <div class="flex flex-wrap gap-2">
                    <Button
                        type="colored"
                        color="brand"
                        :disabled="!address.trim() || isProbing"
                        @click="testConnection"
                    >
                        <SpinnerIcon v-if="isProbing" class="size-4 animate-spin" />
                        {{ formatMessage(messages.test) }}
                    </Button>
                </div>

                <p
                    v-if="probeResult"
                    class="m-0 text-sm"
                    :class="probeResult.ok ? 'text-[var(--color-text-primary)]' : 'text-red'"
                >
                    <template v-if="probeResult.ok">
                        {{ formatMessage(messages.testOk) }}
                    </template>
                    <template v-else>
                        {{ formatMessage(messages.testFailed) }} —— {{ probeResult.detail }}
                    </template>
                </p>
            </div>
        </div>
    </Card>
</template>
