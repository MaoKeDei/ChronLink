<script setup lang="ts">
/**
 * 卡密授权门。
 *
 * 启动器本身是免费开源的，这一层是给「喵科大服务站」的分发版加的一道
 * 卡密校验：没有有效卡密时盖住整个界面，避免用户点满一屏按钮之后才发现
 * 自己进不去。
 */
import { computed, onMounted, ref } from 'vue'

import {
    activateLicense,
    deactivateLicense,
    describeExpiry,
    fetchLicenseState,
    type LicenseState,
} from '@/helpers/license'

const emit = defineEmits<{ activated: [LicenseState]; deactivated: [] }>()

const card = ref('')
const busy = ref(false)
const errorText = ref('')
const state = ref<LicenseState>({ activated: false, permanent: false })

const expiry = computed(() => describeExpiry(state.value))
const canSubmit = computed(() => card.value.trim().length >= 4 && !busy.value)

async function refresh() {
    state.value = await fetchLicenseState()
    if (state.value.activated) {
        errorText.value = ''
        emit('activated', state.value)
    }
}

async function submit() {
    if (!canSubmit.value) {
        return
    }
    busy.value = true
    errorText.value = ''
    try {
        state.value = await activateLicense(card.value.trim())
        card.value = ''
        emit('activated', state.value)
    } catch (error) {
        errorText.value = String(error ?? '激活失败')
    } finally {
        busy.value = false
    }
}

async function releaseCard() {
    busy.value = true
    errorText.value = ''
    try {
        state.value = await deactivateLicense()
        emit('deactivated')
    } catch (error) {
        errorText.value = String(error ?? '解绑失败')
    } finally {
        busy.value = false
    }
}

async function copyDevice() {
    const device = state.value.device
    if (!device) {
        return
    }
    try {
        await navigator.clipboard.writeText(device)
    } catch {
        errorText.value = '复制失败，请手动选中上面的设备码'
    }
}

onMounted(refresh)
</script>

<template>
    <div class="license-gate">
        <div class="license-card">
            <div class="license-head">
                <span class="license-key">键</span>
                <h2 class="license-title">竹络 ChronLink · 卡密授权</h2>
            </div>

            <p class="license-intro">
                这张卡密由卖家在「喵科大服务站」签发，一台设备一张。输入后启动器会向授权中心校验，
                校验通过即可正常使用；到期或未激活时启动器不会进入主界面。
            </p>

            <div v-if="state.activated" class="license-ok">
                <p class="license-ok-line">已授权：{{ state.card }}</p>
                <p class="license-ok-sub">{{ expiry ? `有效期至 ${expiry}` : '永久有效' }}</p>
                <button class="license-ghost" type="button" :disabled="busy" @click="releaseCard">
                    解除本机绑定（换机时使用）
                </button>
            </div>

            <div v-else class="license-form">
                <label class="license-label" for="card">卡密</label>
                <input
                    id="card"
                    v-model="card"
                    class="license-input"
                    autocomplete="off"
                    placeholder="粘贴卖家给你的卡密"
                    spellcheck="false"
                    @keyup.enter="submit"
                />
                <button
                    class="license-primary"
                    type="button"
                    :disabled="!canSubmit"
                    @click="submit"
                >
                    {{ busy ? '正在校验…' : '激活' }}
                </button>
            </div>

            <p v-if="errorText" class="license-error">{{ errorText }}</p>

            <div v-if="state.device" class="license-device">
                <p class="license-label">本机设备码（卖家绑定设备时用）</p>
                <div class="license-device-row">
                    <code class="license-code">{{ state.device }}</code>
                    <button class="license-ghost small" type="button" @click="copyDevice">
                        复制
                    </button>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.license-gate {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    background: color-mix(in srgb, var(--color-bg) 92%, transparent);
    backdrop-filter: blur(6px);
}

.license-card {
    width: 440px;
    max-width: 92vw;
    max-height: 92vh;
    overflow-y: auto;
    padding: 24px;
    border-radius: 12px;
    border: 1px solid var(--color-divider);
    background: var(--color-bg);
    box-shadow: 0 18px 48px rgb(0 0 0 / 18%);
}

.license-head {
    display: flex;
    align-items: center;
    gap: 8px;
}

.license-key {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 6px;
    font-size: 11px;
    color: var(--color-text-primary);
    background: var(--color-brand-highlight);
}

.license-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--color-text-primary);
}

.license-intro {
    margin: 10px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--color-text-tertiary);
}

.license-label {
    margin: 16px 0 4px;
    font-size: 11px;
    color: var(--color-text-tertiary);
}

.license-input {
    width: 100%;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--color-divider);
    background: transparent;
    color: var(--color-text-primary);
    font-family: monospace;
    font-size: 13px;
    outline: none;
}

.license-input:focus {
    border-color: var(--color-brand-highlight);
}

.license-primary,
.license-ghost {
    width: 100%;
    margin-top: 12px;
    padding: 8px 0;
    border-radius: 8px;
    font-size: 13px;
    cursor: pointer;
}

.license-primary {
    border: 1px solid var(--color-brand-highlight);
    background: var(--color-brand-highlight);
    color: var(--color-text-primary);
    font-weight: 500;
}

.license-primary:disabled {
    cursor: not-allowed;
    opacity: 0.5;
}

.license-ghost {
    border: 1px solid var(--color-divider);
    background: transparent;
    color: var(--color-text-tertiary);
}

.license-ghost.small {
    width: auto;
    margin-top: 0;
    padding: 4px 10px;
    font-size: 11px;
}

.license-ghost:hover {
    border-color: var(--color-red-highlight);
    color: var(--color-red-highlight);
}

.license-ok {
    margin-top: 16px;
    padding: 12px;
    border-radius: 8px;
    border: 1px solid var(--color-green-highlight);
    background: var(--color-green-bg);
}

.license-ok-line {
    margin: 0;
    font-size: 13px;
    font-weight: 500;
    color: var(--color-text-primary);
}

.license-ok-sub {
    margin: 4px 0 0;
    font-size: 11px;
    color: var(--color-text-tertiary);
}

.license-error {
    margin: 12px 0 0;
    font-size: 12px;
    color: var(--color-red-highlight);
}

.license-device {
    margin-top: 16px;
    padding-top: 12px;
    border-top: 1px solid var(--color-divider);
}

.license-device-row {
    display: flex;
    align-items: center;
    gap: 8px;
}

.license-code {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 4px 8px;
    border-radius: 4px;
    border: 1px solid var(--color-divider);
    font-family: monospace;
    font-size: 11px;
    color: var(--color-text-default);
}
</style>
