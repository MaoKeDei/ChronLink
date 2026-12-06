<script setup lang="ts">
import { LogOutIcon, RefreshCwIcon, SpinnerIcon, UserIcon } from '@modrinth/assets'
import {
    Admonition,
    Button,
    defineMessages,
    injectNotificationManager,
    TagItem,
    useVIntl,
} from '@modrinth/ui'
import { invoke } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import { computed, onMounted, ref } from 'vue'

const { formatMessage } = useVIntl()
const { handleError } = injectNotificationManager()

interface MiaokeProfile {
    signedIn: boolean
    uid?: number
    username?: string
    email?: string
    avatar?: string
    score?: number
    scopes?: string[]
    baseUrl: string
}

interface MiaokeKey {
    id: number
    name: string
    scopes: string[]
    status: number
    createdAt?: number
    lastUsedAt?: number
}

const messages = defineMessages({
    title: { id: 'app.miaoke-account.title', defaultMessage: 'ChronLink account' },
    description: {
        id: 'app.miaoke-account.description',
        defaultMessage: 'Sign in to use the cloud AI helper and see your API keys.',
    },
    signIn: { id: 'app.miaoke-account.sign-in', defaultMessage: 'Sign in with ChronLink' },
    signInHint: {
        id: 'app.miaoke-account.sign-in-hint',
        defaultMessage: 'The browser returns to the launcher automatically.',
    },
    signOut: { id: 'app.miaoke-account.sign-out', defaultMessage: 'Sign out' },
    reload: { id: 'app.miaoke-account.reload', defaultMessage: 'Refresh account' },
    signedInAs: { id: 'app.miaoke-account.signed-in-as', defaultMessage: 'Signed in as {name}' },
    score: { id: 'app.miaoke-account.score', defaultMessage: 'Points: {score}' },
    keysTitle: { id: 'app.miaoke-account.keys-title', defaultMessage: 'Your API keys' },
    keysEmpty: {
        id: 'app.miaoke-account.keys-empty',
        defaultMessage: 'No keys yet — create one in the account center.',
    },
    keyMeta: {
        id: 'app.miaoke-account.key-meta',
        defaultMessage: '{scopes} · {created}',
    },
    manage: { id: 'app.miaoke-account.manage', defaultMessage: 'Account center' },
    loadFailed: {
        id: 'app.miaoke-account.load-failed',
        defaultMessage: 'Could not load account information.',
    },
    loginFailed: {
        id: 'app.miaoke-account.login-failed',
        defaultMessage: 'Sign-in failed: {error}',
    },
    keysFailed: {
        id: 'app.miaoke-account.keys-failed',
        defaultMessage: 'Could not load keys: {error}',
    },
    aiAvailable: {
        id: 'app.miaoke-account.ai-unlocked',
        defaultMessage: 'Cloud AI unlocked',
    },
})

const profile = ref<MiaokeProfile | null>(null)
const keys = ref<MiaokeKey[]>([])
const loading = ref(true)
const busy = ref(false)
const keysError = ref('')

const signedIn = computed(() => Boolean(profile.value?.signedIn))
const avatarUrl = computed(() => {
    const avatar = profile.value?.avatar
    if (!avatar) return ''
    if (avatar.startsWith('http') || avatar.startsWith('data:')) return avatar
    return `${profile.value?.baseUrl ?? ''}${avatar}`
})
const scopeChips = computed(() => profile.value?.scopes ?? [])

function describeDate(value?: number) {
    if (!value) return '—'
    return new Date(value).toLocaleDateString()
}

async function fetchProfile() {
    loading.value = true
    try {
        profile.value = await invoke<MiaokeProfile>('plugin:miaoke|miaoke_account')
    } catch (error) {
        handleError(error, { title: formatMessage(messages.loadFailed) })
        profile.value = null
    } finally {
        loading.value = false
    }
}

async function fetchKeys() {
    if (!signedIn.value) return
    keysError.value = ''
    try {
        keys.value = await invoke<MiaokeKey[]>('plugin:miaoke|miaoke_keys')
    } catch (error) {
        keysError.value = formatMessage(messages.keysFailed, { error: String(error) })
    }
}

async function signIn() {
    if (busy.value) return
    busy.value = true
    try {
        profile.value = await invoke<MiaokeProfile>('plugin:miaoke|miaoke_login', { port: null })
        await fetchKeys()
    } catch (error) {
        handleError(error, { title: formatMessage(messages.loginFailed, { error: String(error) }) })
    } finally {
        busy.value = false
    }
}

async function signOut() {
    if (busy.value) return
    busy.value = true
    try {
        await invoke('plugin:miaoke|miaoke_logout')
        profile.value = null
        keys.value = []
    } catch (error) {
        handleError(error)
    } finally {
        busy.value = false
    }
}

async function openAccountCenter() {
    try {
        const url = await invoke<string>('plugin:miaoke|miaoke_site_url')
        await openUrl(url)
    } catch (error) {
        handleError(error)
    }
}

onMounted(async () => {
    await fetchProfile()
    await fetchKeys()
})
</script>

<template>
    <section class="miaoke-account-card">
        <header class="miaoke-account-header">
            <div class="flex items-center gap-2">
                <span class="miaoke-account-icon">
                    <UserIcon class="size-4" />
                </span>
                <h3 class="miaoke-account-title">{{ formatMessage(messages.title) }}</h3>
            </div>
            <div v-if="signedIn" class="flex items-center gap-2">
                <Button
                    icon-only
                    type="quiet"
                    size="sm"
                    :label="formatMessage(messages.reload)"
                    :disabled="busy"
                    @click="fetchProfile"
                >
                    <RefreshCwIcon class="size-4" />
                </Button>
                <Button type="outlined" size="sm" :disabled="busy" @click="signOut">
                    <LogOutIcon class="size-4" />
                    <span>{{ formatMessage(messages.signOut) }}</span>
                </Button>
            </div>
        </header>

        <p class="miaoke-account-description">{{ formatMessage(messages.description) }}</p>

        <div v-if="loading" class="miaoke-account-loading">
            <SpinnerIcon class="animate-spin" />
        </div>

        <div v-else-if="!signedIn" class="miaoke-account-signin">
            <Button class="miaoke-cta" type="base" :disabled="busy" @click="signIn">
                <SpinnerIcon v-if="busy" class="animate-spin" />
                <UserIcon v-else class="size-4" />
                <span>{{ formatMessage(messages.signIn) }}</span>
            </Button>
            <p class="miaoke-account-hint">{{ formatMessage(messages.signInHint) }}</p>
        </div>

        <div v-else class="miaoke-account-profile">
            <div class="miaoke-account-identity">
                <img v-if="avatarUrl" :src="avatarUrl" alt="" class="miaoke-account-avatar" />
                <div class="min-w-0">
                    <p class="miaoke-account-name">
                        {{ formatMessage(messages.signedInAs, { name: profile?.username ?? '—' }) }}
                    </p>
                    <p class="miaoke-account-score">
                        {{ formatMessage(messages.score, { score: String(profile?.score ?? 0) }) }}
                    </p>
                </div>
            </div>

            <div class="miaoke-account-chips">
                <TagItem v-for="scope in scopeChips" :key="scope">{{ scope }}</TagItem>
            </div>

            <Admonition v-if="scopeChips.includes('ai.invoke')" type="success">
                {{ formatMessage(messages.aiAvailable) }}
            </Admonition>

            <div class="miaoke-account-keys">
                <p class="miaoke-account-subtitle">{{ formatMessage(messages.keysTitle) }}</p>
                <p v-if="keysError" class="miaoke-account-error">{{ keysError }}</p>
                <p v-else-if="keys.length === 0" class="miaoke-account-hint">
                    {{ formatMessage(messages.keysEmpty) }}
                </p>
                <ul v-else class="miaoke-account-key-list">
                    <li v-for="key in keys" :key="key.id" class="miaoke-account-key">
                        <span class="miaoke-account-key-name">{{ key.name }}</span>
                        <span class="miaoke-account-key-meta">
                            {{
                                formatMessage(messages.keyMeta, {
                                    scopes: key.scopes.join(', '),
                                    created: describeDate(key.createdAt),
                                })
                            }}
                        </span>
                    </li>
                </ul>
            </div>

            <Button type="outlined" size="sm" @click="openAccountCenter">
                <span>{{ formatMessage(messages.manage) }}</span>
            </Button>
        </div>
    </section>
</template>

<style scoped>
.miaoke-account-card {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1rem;
    border: 1px solid var(--color-divider);
    border-radius: var(--radius-md);
    background: var(--color-super-raised-bg);
}

.miaoke-account-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
}

.miaoke-account-icon {
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--radius-sm);
    background: var(--color-brand-highlight);
    color: var(--color-brand);
}

.miaoke-account-title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-contrast);
}

.miaoke-account-description,
.miaoke-account-hint {
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--color-secondary);
}

.miaoke-account-loading {
    display: grid;
    place-items: center;
    padding: 1rem 0;
}

/* 主按钮用主题粉 #FFF0F3：设计系统的 ButtonType 没有粉色一档，
 * 这里只覆写这一个按钮，不往 @modrinth/ui 里加全局类型。 */
:deep(.miaoke-cta) {
    background: #fff0f3;
    border-color: #ecd2db;
    box-shadow: none;
    color: var(--color-contrast);
}

:deep(.miaoke-cta:hover:not(:disabled)) {
    background: #ffe6ec;
}

.miaoke-account-signin {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    align-items: flex-start;
}

.miaoke-account-profile {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.miaoke-account-identity {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.miaoke-account-avatar {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-max);
    object-fit: cover;
    border: 1px solid var(--color-divider);
}

.miaoke-account-name {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--color-contrast);
}

.miaoke-account-score {
    font-size: 0.78rem;
    color: var(--color-secondary);
}

.miaoke-account-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
}

.miaoke-account-subtitle {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-contrast);
}

.miaoke-account-key-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin-top: 0.4rem;
}

.miaoke-account-key {
    display: flex;
    flex-direction: column;
    padding: 0.5rem 0.65rem;
    border: 1px solid var(--color-divider);
    border-radius: var(--radius-sm);
}

.miaoke-account-key-name {
    font-size: 0.84rem;
    font-weight: 500;
    color: var(--color-contrast);
}

.miaoke-account-key-meta {
    font-size: 0.74rem;
    color: var(--color-secondary);
}

.miaoke-account-error {
    font-size: 0.78rem;
    color: var(--color-red);
}
</style>
