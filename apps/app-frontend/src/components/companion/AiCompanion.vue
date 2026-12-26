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

                <div v-if="!miaoke.loggedIn" class="companion-agent-row">
                    <button
                        type="button"
                        class="companion-chip"
                        :disabled="miaokeBusy"
                        @click="loginMiaoke()"
                    >
                        {{ miaokeBusy ? '等待浏览器授权…' : '登录竹络账号用云端 AI' }}
                    </button>
                </div>
                <div v-else class="companion-agent-row">
                    <span class="companion-agent-hint">云端 AI · {{ miaoke.username }}</span>
                    <button type="button" class="companion-chip" @click="logoutMiaoke()">
                        退出
                    </button>
                </div>
                <div class="companion-agent-row">
                    <button
                        type="button"
                        class="companion-chip"
                        :class="{ active: agentMode }"
                        :aria-pressed="agentMode"
                        @click="toggleAgent"
                    >
                        {{ agentMode ? '帮我操作：开' : '帮我操作：关' }}
                    </button>
                    <span v-if="agentMode" class="companion-agent-hint">
                        已授权在启动器内代你点选，风险动作会再确认
                    </span>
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
import { ask } from '@tauri-apps/plugin-dialog'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { runAgentTask } from '@/companion/agent'
import {
    companionTopicAnswerIds,
    companionTopicMessages,
    companionTopicTitleIds,
} from '@/components/companion/companion-messages'
import {
    askCompanion,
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
    noteCompanionAutoOpened,
    recordCompanionLaunch,
    shouldAutoOpenCompanion,
    toggleCompanionStep,
} from '@/helpers/companion'
import { list } from '@/helpers/instance'
import { isTauri } from '@/helpers/invoke'
import {
    miaokeChat,
    miaokeLogin,
    miaokeLogout,
    type MiaokeStatus,
    miaokeStatus,
} from '@/helpers/miaoke'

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
    // A question like "which Java do I have installed?" can only be answered by
    // actually reading this machine. Without a model the launcher used to match
    // the word "Java" and reply with the fixed how-to card, which reads as the
    // companion confidently making things up. Say what is missing instead.
    needsModelForAction: {
        id: 'companion.needs-model-for-action',
        defaultMessage:
            'This one needs me to actually look at your computer, and I cannot do that without an AI model. Set one up in Settings → AI, then ask again — I will read the real state instead of reciting a help page.',
    },
    faqLabel: {
        id: 'companion.faq-label',
        defaultMessage: 'Fixed help card — your computer was not checked:',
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
const miaoke = ref<MiaokeStatus>({ loggedIn: false, username: null, uid: null })
const miaokeBusy = ref(false)
const agentMode = ref(false)
const agentAuthorized = ref(false)
const agentStop = ref(false)
const agentSteps = ref<string[]>([])
const uiElements = ref<Map<string, { label: string; route: string }>>(new Map())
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
    miaoke.value = await miaokeStatus()
    if (!model.value) model.value = await getCompanionModel()
}

async function loginMiaoke() {
    if (miaokeBusy.value) return
    miaokeBusy.value = true
    try {
        miaoke.value = await miaokeLogin()
        pushAssistant(`已登录竹络账号 ${miaoke.value.username ?? ''}，可以直接用云端 AI 伙伴了。`)
    } catch (error) {
        pushAssistant(`登录没有完成：${String(error)}`)
    } finally {
        miaokeBusy.value = false
    }
}

async function logoutMiaoke() {
    await miaokeLogout()
    miaoke.value = { loggedIn: false, username: null, uid: null }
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

const RISKY_ACTION =
    /删除|卸载|移除|覆盖|清空|清除|重置|格式化|更换版本|降级|删除存档|移除世界|解绑|取消授权/i

// Questions that can only be answered by reading this machine: "what Java do I
// have", "list my instances", "open settings for me". Offline, these must not be
// answered with a canned how-to card.
const COMPANION_ACTION_INTENT =
    /帮我看|帮我查|帮我|给我看|看一下|看看|查一下|查查|查一查|列出|列一下|有哪些|装了哪些|安装在哪|有没有装|电脑上|本机|打开|关掉|启动|停止一下|设置成|改成|切换到|删除|卸载|安装一下/i

function actionTarget(name: string, args: Record<string, unknown>): string {
    if (name === 'ui_navigate') return String(args.path ?? '')
    const saved = uiElements.value.get(String(args.element_id ?? ''))
    return saved ? `${saved.label}（${saved.route}）` : ''
}

async function guardMutating(name: string, args: Record<string, unknown>) {
    const target = actionTarget(name, args)
    if (target && RISKY_ACTION.test(target)) {
        const ok = await ask(
            `这个操作可能影响已有内容：\n工具：${name}\n目标：${target}\n确认继续吗？`,
            {
                title: 'AI 伙伴需要你确认',
                kind: 'warning',
                okLabel: '允许',
                cancelLabel: '拒绝',
            },
        )
        return ok === true
    }
    return true
}

async function toggleAgent() {
    if (agentMode.value) {
        agentMode.value = false
        agentAuthorized.value = false
        return
    }
    const ok = await ask(
        '开启后，AI 伙伴会在启动器内代你点击、输入和跳转；删除、卸载、覆盖等风险动作会再找你确认。你可以随时关闭这个开关或停止当前任务。它只操作启动器内部，不会碰外部程序和游戏进程。',
        {
            title: '授权 AI 伙伴代你操作',
            kind: 'warning',
            okLabel: '允许',
            cancelLabel: '暂不',
        },
    )
    if (ok !== true) return
    agentAuthorized.value = true
    agentMode.value = true
}

async function runAgent(question: string) {
    if (!model.value) return false
    agentSteps.value = []
    agentStop.value = false
    const reply = await runAgentTask({
        goal: question,
        providerId: model.value.provider_id,
        modelId: model.value.model_id,
        allowFullAccess: agentAuthorized.value,
        maxSteps: 24,
        shouldStop: () => agentStop.value,
        guardMutating,
        onEvent: (event) => {
            if (event.type === 'tool_call') {
                agentSteps.value.push(`· ${event.name}`)
            } else if (event.type === 'tool_result' && event.name === 'ui_get_context') {
                const structured = event.structured as {
                    route?: string
                    elements?: Array<{ element_id: string; label?: string }>
                } | null
                const route = structured?.route ?? ''
                const elements = structured?.elements ?? []
                const map = new Map<string, { label: string; route: string }>()
                for (const el of elements) {
                    if (el && typeof el.element_id === 'string') {
                        map.set(el.element_id, { label: String(el.label ?? ''), route })
                    }
                }
                uiElements.value = map
            } else if (event.type === 'blocked') {
                agentSteps.value.push(`· ${event.name}：已阻止（${event.reason}）`)
            }
        },
    })
    if (agentSteps.value.length) {
        pushAssistant(`${agentSteps.value.join('\n')}\n\n${reply.answer}`)
    } else {
        pushAssistant(reply.answer)
    }
    return true
}

async function askQuestion(question: string) {
    conversation.value.push({ role: 'user', content: question })
    pending.value = true
    await nextTick()
    scrollToBottom()
    try {
        if (!model.value) model.value = await getCompanionModel()
        if (model.value && agentMode.value) {
            const handled = await runAgent(question)
            if (handled) return
        }
        if (miaoke.value.loggedIn) {
            const history = conversation.value
                .filter((message) => message.role === 'user' || message.role === 'assistant')
                .slice(-9)
                .map((message) => ({
                    role: message.role as 'user' | 'assistant',
                    content: message.content,
                }))
            const reply = await miaokeChat(history)
            pushAssistant(reply.answer || '云端暂时没有返回内容，换个问法试试。')
            return
        }
        if (model.value) {
            const context = await buildCompanionContext()
            pushAssistant(await askCompanion(conversation.value.slice(-11), context, lang.value))
        } else if (COMPANION_ACTION_INTENT.test(question)) {
            // "Look at which Java I have" is a request to read this machine, not
            // a request for the how-to card. Answering with the canned topic
            // text made the companion look like it was making things up.
            pushAssistant(formatMessage(messages.needsModelForAction))
        } else {
            const topic = matchCompanionTopic(question)
            pushAssistant(
                topic
                    ? `${formatMessage(messages.faqLabel)}\n${formatMessage(
                          companionTopicMessages[companionTopicAnswerIds[topic.id]],
                      )}`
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
        // 自动打开不经过 toggle()，这里补一次准备，否则面板会一直显示
        // 「还没启用 AI 模型」，即使设置里已经配好供应商和模型。
        await prepare()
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

.companion-agent-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px 0;
    flex-wrap: wrap;
}
.companion-agent-row .companion-chip.active {
    border-color: var(--color-brand);
    background: rgba(59, 130, 246, 0.1);
}
.companion-agent-hint {
    font-size: 11px;
    color: var(--color-text-tertiary);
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
