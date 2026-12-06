<template>
    <div v-if="!hidden" class="companion-root" :class="{ 'is-oobe': oobeStepId !== null }">
        <Transition name="companion-fade">
            <section
                v-if="open"
                class="companion-panel"
                role="dialog"
                aria-live="polite"
                :aria-label="formatMessage(messages.title)"
            >
                <header class="companion-header">
                    <div class="companion-heading">
                        <span class="companion-spark">
                            <svg
                                viewBox="0 0 24 24"
                                class="size-4"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2"
                                stroke-linecap="round"
                                aria-hidden="true"
                            >
                                <path
                                    d="M12 3l1.8 4.7L19 9.5l-4.2 1.8L12 16l-2.8-4.7L5 9.5l4.2-1.8z"
                                />
                            </svg>
                        </span>
                        <div class="min-w-0">
                            <p class="companion-title">{{ formatMessage(messages.title) }}</p>
                            <p class="companion-subtitle">{{ formatMessage(messages.subtitle) }}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        class="companion-icon-button"
                        :aria-label="formatMessage(messages.close)"
                        @click="open = false"
                    >
                        <svg
                            viewBox="0 0 24 24"
                            class="size-4"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            aria-hidden="true"
                        >
                            <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                    </button>
                </header>

                <div ref="scrollArea" class="companion-body">
                    <div v-if="oobeTip" class="companion-tip">
                        <span class="companion-tip-label">{{
                            formatMessage(messages.oobeTipLabel)
                        }}</span>
                        <p class="companion-tip-text">{{ oobeTip }}</p>
                    </div>
                    <div v-if="!hasConversation" class="companion-intro">
                        <p class="companion-intro-text">{{ formatMessage(messages.intro) }}</p>
                        <ol class="companion-steps">
                            <li v-for="step in steps" :key="step.id" class="companion-step">
                                <button
                                    type="button"
                                    class="companion-step-main"
                                    @click="goTo(step.route)"
                                >
                                    <span class="companion-step-index">{{ step.index }}</span>
                                    <span class="companion-step-copy">
                                        <span class="companion-step-title">
                                            {{ formatMessage(step.title) }}
                                        </span>
                                        <span class="companion-step-hint">
                                            {{ formatMessage(step.hint) }}
                                        </span>
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    class="companion-step-check"
                                    :class="{ 'is-done': completedSteps.includes(step.id) }"
                                    :aria-label="formatMessage(messages.markDone)"
                                    :aria-pressed="completedSteps.includes(step.id)"
                                    @click="toggleStep(step.id)"
                                >
                                    <svg
                                        viewBox="0 0 24 24"
                                        class="size-4"
                                        fill="none"
                                        stroke="currentColor"
                                        stroke-width="1.8"
                                        aria-hidden="true"
                                    >
                                        <circle
                                            cx="12"
                                            cy="12"
                                            r="9"
                                            :fill="
                                                completedSteps.includes(step.id)
                                                    ? 'currentColor'
                                                    : 'none'
                                            "
                                            :fill-opacity="
                                                completedSteps.includes(step.id) ? 0.12 : 0
                                            "
                                        />
                                        <path d="M8 12.4l2.6 2.6L16 9.6" stroke-linecap="round" />
                                    </svg>
                                </button>
                            </li>
                        </ol>
                        <p class="companion-section-label">
                            {{ formatMessage(messages.quickQuestions) }}
                        </p>
                        <div class="companion-chips">
                            <button
                                v-for="topic in topics"
                                :key="topic.id"
                                type="button"
                                class="companion-chip"
                                @click="askTopic(topic.id)"
                            >
                                {{ formatMessage(topicTitle(topic.id)) }}
                            </button>
                        </div>
                    </div>

                    <div v-if="hasConversation" class="companion-thread">
                        <div
                            v-for="(message, index) in conversation"
                            :key="index"
                            class="companion-bubble"
                            :class="message.role === 'user' ? 'is-user' : 'is-companion'"
                        >
                            <p class="whitespace-pre-line">{{ message.content }}</p>
                        </div>
                        <div v-if="pending" class="companion-bubble is-companion is-pending">
                            <span class="companion-dot" />
                            <span class="companion-dot" />
                            <span class="companion-dot" />
                            <span class="sr-only">{{ formatMessage(messages.thinking) }}</span>
                        </div>
                    </div>
                </div>

                <form class="companion-input-row" @submit.prevent="submit()">
                    <textarea
                        v-model="draft"
                        class="companion-input"
                        rows="1"
                        :placeholder="formatMessage(messages.placeholder)"
                        :disabled="pending"
                        @keydown.enter.exact.prevent="submit()"
                    />
                    <button
                        type="submit"
                        class="companion-send"
                        :disabled="pending || !draft.trim()"
                        :aria-label="formatMessage(messages.send)"
                    >
                        <svg
                            viewBox="0 0 24 24"
                            class="size-4"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            aria-hidden="true"
                        >
                            <path d="M22 2L11 13M22 2l-7 20-3-9-9-3z" />
                        </svg>
                    </button>
                </form>

                <footer class="companion-footer">
                    <p v-if="model" class="companion-model">
                        <span class="companion-model-dot" />
                        {{ formatMessage(messages.modelOn, { model: model.model_name }) }}
                    </p>
                    <p v-else-if="cloudAvailable" class="companion-model">
                        <span class="companion-model-dot" />
                        {{ formatMessage(messages.cloudOn) }}
                    </p>
                    <button
                        v-else
                        type="button"
                        class="companion-model is-off"
                        @click="goTo('/settings')"
                    >
                        <span class="companion-model-dot" />
                        {{ formatMessage(messages.modelOff) }}
                    </button>
                    <button type="button" class="companion-dismiss" @click="dismissAutoOpen">
                        {{ formatMessage(messages.dismiss) }}
                    </button>
                </footer>
            </section>
        </Transition>

        <button
            type="button"
            class="companion-launcher"
            :class="{ 'is-open': open }"
            :aria-label="open ? formatMessage(messages.close) : formatMessage(messages.open)"
            @click="toggle"
        >
            <svg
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
            <span class="companion-launcher-label">{{ formatMessage(messages.title) }}</span>
            <span v-if="showNewbieBadge" class="companion-launcher-badge">
                {{ formatMessage(messages.newbieBadge) }}
            </span>
        </button>
    </div>
</template>

<script setup lang="ts">
import { defineMessages, useVIntl } from '@modrinth/ui'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import {
    companionTopicAnswerIds,
    companionTopicMessages,
    companionTopicTitleIds,
} from '@/components/companion/companion-messages'
import {
    askCompanion,
    askMiaokeCloud,
    buildCompanionContext,
    COMPANION_OOBE_EVENT,
    COMPANION_TOPICS,
    type CompanionChatMessage,
    type CompanionMode,
    type CompanionModelInfo,
    type CompanionOobeContext,
    type CompanionTopicId,
    disableCompanionAutoOpen,
    getCompanionMode,
    getCompanionModel,
    loadCompanionPrefs,
    matchCompanionTopic,
    miaokeCloudAvailable,
    noteCompanionAutoOpened,
    recordCompanionLaunch,
    shouldAutoOpenCompanion,
    toggleCompanionStep,
} from '@/helpers/companion'
import { list } from '@/helpers/instance'
import { isTauri } from '@/helpers/invoke'

const { formatMessage, locale } = useVIntl()
const router = useRouter()

const messages = defineMessages({
    title: { id: 'companion.title', defaultMessage: 'AI companion' },
    subtitle: { id: 'companion.subtitle', defaultMessage: 'Beginner walkthrough for the launcher' },
    intro: {
        id: 'companion.intro',
        defaultMessage:
            'First time here? Follow the four steps below to get in game. Ask anything any time; when it cannot answer, use Help & feedback.',
    },
    close: { id: 'companion.close', defaultMessage: 'Close companion' },
    open: { id: 'companion.open', defaultMessage: 'Open AI companion' },
    send: { id: 'companion.send', defaultMessage: 'Send' },
    placeholder: { id: 'companion.placeholder', defaultMessage: 'Ask how to use the launcher…' },
    thinking: { id: 'companion.thinking', defaultMessage: 'Thinking' },
    quickQuestions: { id: 'companion.quick-questions', defaultMessage: 'Common questions' },
    markDone: { id: 'companion.mark-done', defaultMessage: 'Mark this step as done' },
    modelOn: { id: 'companion.model-on', defaultMessage: 'Answered by {model}' },
    modelOff: { id: 'companion.model-off', defaultMessage: 'No AI model yet · set one up' },
    cloudOn: { id: 'companion.cloud-on', defaultMessage: 'Answered by ChronLink cloud' },
    cloudRateLimited: {
        id: 'companion.cloud-rate-limited',
        defaultMessage:
            'The cloud helper is busy (about 20 questions per minute). Wait a moment and ask again.',
    },
    cloudNeedsReauth: {
        id: 'companion.cloud-needs-reauth',
        defaultMessage:
            'This sign-in does not include AI access yet. Sign out and sign in again in AI settings.',
    },
    cloudSignedOut: {
        id: 'companion.cloud-signed-out',
        defaultMessage: 'Sign in with a ChronLink account in AI settings to use the cloud helper.',
    },
    dismiss: {
        id: 'companion.dismiss',
        defaultMessage: 'I know my way around, stop opening this',
    },
    newbieBadge: { id: 'companion.newbie-badge', defaultMessage: 'Getting started' },
    oobeTipLabel: { id: 'companion.oobe.tip-label', defaultMessage: 'While setting up' },
    offline: {
        id: 'companion.offline',
        defaultMessage:
            'Free-form answers need an AI model enabled in settings. The six common questions above work offline.',
    },
    error: { id: 'companion.error', defaultMessage: 'The answer did not come back, please retry.' },
    stepJavaTitle: { id: 'companion.step.java.title', defaultMessage: 'Install Java' },
    stepJavaHint: {
        id: 'companion.step.java.hint',
        defaultMessage: 'The launcher downloads a matching Java automatically',
    },
    stepInstanceTitle: {
        id: 'companion.step.instance.title',
        defaultMessage: 'Create an instance',
    },
    stepInstanceHint: {
        id: 'companion.step.instance.hint',
        defaultMessage: 'Pick a Minecraft version on the home page',
    },
    stepModpackTitle: { id: 'companion.step.modpack.title', defaultMessage: 'Grab a modpack' },
    stepModpackHint: {
        id: 'companion.step.modpack.hint',
        defaultMessage: 'Browse modpacks, install, choose the instance',
    },
    stepMultiplayerTitle: {
        id: 'companion.step.multiplayer.title',
        defaultMessage: 'Play with friends',
    },
    stepMultiplayerHint: {
        id: 'companion.step.multiplayer.hint',
        defaultMessage: 'Built-in Terracotta: host opens LAN, then share the room code',
    },
})

const topics = COMPANION_TOPICS

function topicTitle(id: CompanionTopicId) {
    return companionTopicMessages[companionTopicTitleIds[id]]
}

const oobeTips: Record<string, { id: string; defaultMessage: string }> = {
    language_v1: {
        id: 'companion.oobe.language',
        defaultMessage:
            'Pick the language you want to read everything else in. It switches right away.',
    },
    experience_v1: {
        id: 'companion.oobe.experience',
        defaultMessage:
            'This decides whether I stay by your side. New here? Choose the first one and I will explain each step as it comes.',
    },
    account_v1: {
        id: 'companion.oobe.account',
        defaultMessage:
            'Sign in with the Microsoft account you play Minecraft with. Offline mode also works for single player and LAN worlds.',
    },
    migration_v1: {
        id: 'companion.oobe.migration',
        defaultMessage:
            'Coming from another launcher? Import its instances and .minecraft here; an empty install can skip it.',
    },
    java_v1: {
        id: 'companion.oobe.java',
        defaultMessage:
            'Minecraft needs Java. If you have none, let the launcher download one: it picks a version that matches the game you will play.',
    },
    appearance_v1: {
        id: 'companion.oobe.appearance',
        defaultMessage:
            'Only looks: colour theme and how busy the home page is. Both can be changed later in Settings.',
    },
    welcome_v1: {
        id: 'companion.oobe.welcome',
        defaultMessage:
            'Done. Create an instance on the home page next, then add me to your questions whenever something breaks.',
    },
}

const steps = computed(() => [
    {
        id: 'java',
        index: 1,
        route: '/settings',
        title: messages.stepJavaTitle,
        hint: messages.stepJavaHint,
    },
    {
        id: 'instance',
        index: 2,
        route: '/',
        title: messages.stepInstanceTitle,
        hint: messages.stepInstanceHint,
    },
    {
        id: 'modpack',
        index: 3,
        route: '/browse/modpack',
        title: messages.stepModpackTitle,
        hint: messages.stepModpackHint,
    },
    {
        id: 'multiplayer',
        index: 4,
        route: '/multiplayer',
        title: messages.stepMultiplayerTitle,
        hint: messages.stepMultiplayerHint,
    },
])

const open = ref(false)
const pending = ref(false)
const draft = ref('')
const conversation = ref<CompanionChatMessage[]>([])
const model = ref<CompanionModelInfo | null>(null)
const completedSteps = ref<string[]>([])
const showNewbieBadge = ref(false)
const scrollArea = ref<HTMLElement | null>(null)
const mode = ref<CompanionMode | null>(null)
const hidden = ref(false)
const cloudAvailable = ref(false)
const oobeStepId = ref<string | null>(null)

const oobeTip = computed(() => {
    const tip = oobeStepId.value ? oobeTips[oobeStepId.value] : undefined
    return tip ? formatMessage(tip) : ''
})

const hasConversation = computed(() => conversation.value.length > 0)
const lang = computed(() => (locale.value.toLowerCase().startsWith('zh') ? 'zh' : 'en'))

async function toggle() {
    open.value = !open.value
    if (open.value) await prepare()
}

async function prepare() {
    completedSteps.value = loadCompanionPrefs().completedSteps
    if (!model.value) model.value = await getCompanionModel()
    if (!model.value) cloudAvailable.value = await miaokeCloudAvailable()
}

function toggleStep(id: string) {
    completedSteps.value = toggleCompanionStep(id).completedSteps
}

function goTo(route?: string) {
    if (!route) return
    void router.push(route)
    if (!hasConversation.value) open.value = false
}

function pushAssistant(content: string) {
    conversation.value.push({ role: 'assistant', content })
}

async function submit() {
    const question = draft.value.trim()
    if (!question || pending.value) return
    draft.value = ''
    await askQuestion(question)
}

async function askTopic(id: CompanionTopicId) {
    await askQuestion(formatMessage(topicTitle(id)))
}

async function askQuestion(question: string) {
    conversation.value.push({ role: 'user', content: question })
    pending.value = true
    await nextTick()
    scrollToBottom()
    try {
        if (!model.value) model.value = await getCompanionModel()
        if (!model.value && !cloudAvailable.value) {
            cloudAvailable.value = await miaokeCloudAvailable()
        }
        if (model.value) {
            const context = await buildCompanionContext()
            pushAssistant(await askCompanion(conversation.value.slice(-11), context, lang.value))
        } else if (cloudAvailable.value) {
            pushAssistant(await askCloudCompanion(question))
        } else {
            const topic = matchCompanionTopic(question)
            pushAssistant(
                topic
                    ? formatMessage(companionTopicMessages[companionTopicAnswerIds[topic.id]])
                    : formatMessage(messages.offline),
            )
        }
    } catch (error) {
        pushAssistant(`${formatMessage(messages.error)}\n${String(error)}`)
    } finally {
        pending.value = false
        await nextTick()
        scrollToBottom()
    }
}

/**
 * 云端 AI 走 `uat_`，服务端返回 `{ ok, answer }`；限流 20 次/分钟按账号算，
 * 所以 429 要给退避提示而不是让用户以为坏了。
 */
async function askCloudCompanion(question: string): Promise<string> {
    const context = await buildCompanionContext()
    const recent = conversation.value
        .slice(-7, -1)
        .map((item) => `${item.role}: ${item.content}`)
        .join('\n')
    const prompt = [context, recent, `user: ${question}`]
        .filter((part) => part && part.trim().length > 0)
        .join('\n\n')
    try {
        return await askMiaokeCloud(prompt)
    } catch (error) {
        const text = String(error)
        if (text.includes('rate_limited')) return formatMessage(messages.cloudRateLimited)
        if (text.includes('scope_missing')) {
            cloudAvailable.value = false
            return formatMessage(messages.cloudNeedsReauth)
        }
        if (text.includes('signed_out') || text.includes('unauthorized')) {
            cloudAvailable.value = false
            return formatMessage(messages.cloudSignedOut)
        }
        throw error
    }
}

function scrollToBottom() {
    const element = scrollArea.value
    if (element) element.scrollTop = element.scrollHeight
}

function dismissAutoOpen() {
    disableCompanionAutoOpen()
    showNewbieBadge.value = false
    open.value = false
}

let launchRecorded = false

function handleOobeStep(event: Event) {
    const detail = (event as CustomEvent<CompanionOobeContext>).detail
    oobeStepId.value = detail?.stepId ?? null
    if (oobeStepId.value && mode.value === 'novice') {
        open.value = true
        void prepare()
    }
}

onMounted(async () => {
    mode.value = getCompanionMode()
    window.addEventListener(COMPANION_OOBE_EVENT, handleOobeStep)
    if (mode.value === 'pro') {
        hidden.value = true
        return
    }
    if (!isTauri() || launchRecorded) return
    launchRecorded = true
    const prefs = recordCompanionLaunch()
    let instanceCount = 0
    try {
        instanceCount = (await list()).length
    } catch {
        instanceCount = 0
    }
    if (shouldAutoOpenCompanion(prefs, instanceCount)) {
        showNewbieBadge.value = true
        noteCompanionAutoOpened()
        open.value = true
    }
})

onUnmounted(() => {
    window.removeEventListener(COMPANION_OOBE_EVENT, handleOobeStep)
})
</script>

<style scoped>
.companion-root {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 60;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.6rem;
    pointer-events: none;
}

.companion-root > * {
    pointer-events: auto;
}

/* 引导界面在最上层（z-95），此时伙伴挪到左下角并抬到它上面，避免盖住卡片底部的按钮。 */
.companion-root.is-oobe {
    z-index: 100;
    right: auto;
    left: 1rem;
    bottom: 1rem;
}

.companion-panel {
    width: min(22rem, calc(100vw - 2rem));
    max-height: min(34rem, calc(100vh - 8rem));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 1rem;
    border: 1px solid var(--color-divider-dark);
    background: var(--surface-4);
    box-shadow: 0 18px 40px rgba(15, 23, 42, 0.18);
}

.companion-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.85rem 0.9rem 0.6rem;
    border-bottom: 1px solid var(--color-divider);
}

.companion-heading {
    display: flex;
    gap: 0.55rem;
    align-items: flex-start;
    min-width: 0;
}

.companion-spark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.9rem;
    height: 1.9rem;
    flex: 0 0 auto;
    border-radius: 999px;
    background: var(--color-brand-highlight);
    color: var(--color-brand);
}

.companion-title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-text-primary);
    line-height: 1.3;
}

.companion-subtitle {
    font-size: 0.78rem;
    color: var(--color-text-tertiary);
    line-height: 1.4;
}

.companion-icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border-radius: 0.75rem;
    color: var(--color-text-tertiary);
}

.companion-icon-button:hover {
    background: var(--surface-3);
    color: var(--color-text-primary);
}

.companion-body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 0.85rem 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.companion-tip {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.55rem 0.65rem;
    border-radius: 0.7rem;
    border: 1px solid var(--color-brand);
    background: var(--color-brand-highlight);
}

.companion-tip-label {
    font-size: 0.66rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-brand);
}

.companion-tip-text {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.55;
    color: var(--color-text-primary);
}

.companion-intro {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
}

.companion-intro-text {
    font-size: 0.82rem;
    line-height: 1.6;
    color: var(--color-text-tertiary);
}

.companion-steps {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    list-style: none;
    margin: 0;
    padding: 0;
}

.companion-step {
    display: flex;
    align-items: stretch;
    gap: 0.35rem;
}

.companion-step-main {
    flex: 1 1 auto;
    display: flex;
    gap: 0.55rem;
    align-items: flex-start;
    text-align: left;
    padding: 0.5rem 0.55rem;
    border-radius: 0.7rem;
    border: 1px solid var(--color-divider);
    background: var(--surface-2);
}

.companion-step-main:hover {
    border-color: var(--color-brand);
}

.companion-step-index {
    flex: 0 0 auto;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--color-brand);
    background: var(--color-brand-highlight);
}

.companion-step-copy {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
}

.companion-step-title {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-text-primary);
}

.companion-step-hint {
    font-size: 0.72rem;
    line-height: 1.45;
    color: var(--color-text-tertiary);
}

.companion-step-check {
    flex: 0 0 auto;
    width: 2.1rem;
    border-radius: 0.7rem;
    border: 1px solid var(--color-divider);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--color-text-tertiary);
}

.companion-step-check.is-done {
    color: var(--color-brand);
    background: var(--color-brand-highlight);
    border-color: var(--color-brand);
}

.companion-section-label {
    font-size: 0.72rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-tertiary);
}

.companion-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
}

.companion-chip {
    font-size: 0.75rem;
    padding: 0.28rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--color-divider-dark);
    background: var(--surface-2);
    color: var(--color-text-tertiary);
}

.companion-chip:hover {
    border-color: var(--color-brand);
    color: var(--color-brand);
}

.companion-thread {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.companion-bubble {
    font-size: 0.8rem;
    line-height: 1.6;
    padding: 0.5rem 0.65rem;
    border-radius: 0.8rem;
    max-width: 92%;
}

.companion-bubble.is-user {
    align-self: flex-end;
    background: var(--color-brand-highlight);
    color: var(--color-text-primary);
}

.companion-bubble.is-companion {
    align-self: flex-start;
    background: var(--surface-2);
    color: var(--color-text-tertiary);
}

.companion-bubble.is-pending {
    display: flex;
    gap: 0.25rem;
    align-items: center;
}

.companion-dot {
    width: 0.35rem;
    height: 0.35rem;
    border-radius: 999px;
    background: var(--color-text-tertiary);
    animation: companion-pulse 1.1s infinite ease-in-out;
}

.companion-dot:nth-child(2) {
    animation-delay: 0.15s;
}

.companion-dot:nth-child(3) {
    animation-delay: 0.3s;
}

@keyframes companion-pulse {
    0%,
    100% {
        opacity: 0.25;
    }
    50% {
        opacity: 1;
    }
}

.companion-input-row {
    display: flex;
    gap: 0.4rem;
    align-items: flex-end;
    padding: 0.6rem 0.9rem 0.4rem;
    border-top: 1px solid var(--color-divider);
}

.companion-input {
    flex: 1 1 auto;
    resize: none;
    max-height: 5rem;
    font-size: 0.8rem;
    padding: 0.45rem 0.6rem;
    border-radius: 0.7rem;
    border: 1px solid var(--color-divider-dark);
    background: var(--surface-2);
    color: var(--color-text-primary);
}

.companion-input:focus {
    outline: none;
    border-color: var(--color-brand);
}

.companion-send {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.1rem;
    height: 2.1rem;
    border-radius: 0.7rem;
    background: var(--color-brand, #3e7a46);
    color: var(--color-accent-contrast);
}

.companion-send:disabled {
    opacity: 0.45;
}

.companion-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding: 0.35rem 0.9rem 0.6rem;
}

.companion-model,
.companion-dismiss {
    font-size: 0.68rem;
    color: var(--color-text-tertiary);
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
}

.companion-model.is-off {
    color: var(--color-brand);
}

.companion-model-dot {
    width: 0.35rem;
    height: 0.35rem;
    border-radius: 999px;
    background: currentColor;
}

.companion-dismiss:hover {
    color: var(--color-text-primary);
}

.companion-launcher {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    height: 2.35rem;
    padding: 0 0.75rem;
    border-radius: 999px;
    border: 1px solid var(--color-divider-dark);
    background: var(--surface-4);
    color: var(--color-text-primary);
    font-size: 0.8rem;
    font-weight: 600;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.12);
}

.companion-launcher:hover {
    border-color: var(--color-brand);
    color: var(--color-brand);
}

.companion-launcher.is-open {
    color: var(--color-brand);
}

.companion-launcher-label {
    white-space: nowrap;
}

.companion-launcher-badge {
    font-size: 0.62rem;
    font-weight: 600;
    padding: 0.1rem 0.35rem;
    border-radius: 999px;
    border: 1px solid var(--color-brand);
    color: var(--color-brand);
    background: transparent;
}

.companion-fade-enter-active,
.companion-fade-leave-active {
    transition:
        opacity 0.18s ease,
        transform 0.18s ease;
}

.companion-fade-enter-from,
.companion-fade-leave-to {
    opacity: 0;
    transform: translateY(0.4rem);
}
</style>
