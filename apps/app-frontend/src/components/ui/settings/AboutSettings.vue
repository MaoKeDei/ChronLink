<script setup lang="ts">
import {
    CheckIcon,
    ChevronDownIcon,
    CopyIcon,
    DiscordIcon,
    ExternalIcon,
    GithubIcon,
    GlobeIcon,
    HeartHandshakeIcon,
    IssuesIcon,
    ScaleIcon,
    UsersIcon,
} from '@modrinth/assets'
import { Avatar, Button, defineMessages, useVIntl } from '@modrinth/ui'
import { getVersion } from '@tauri-apps/api/app'
import {
    defineAsyncComponent,
    inject,
    nextTick,
    onMounted,
    onScopeDispose,
    ref,
    shallowRef,
} from 'vue'

import AfdianIcon from '@/assets/external/afdian.png'
import pandaMark from '@/assets/panda-mark.png'
import QqIcon from '@/assets/external/qq.svg?component'
import EasterEggContributorsModal from '@/components/ui/easteregg/EasterEggContributorsModal.vue'
import EasterEggGameModal from '@/components/ui/easteregg/EasterEggGameModal.vue'
import { AxolotlBrandConfig } from '@/config'
import {
    contributors,
    type TeamMember,
    teamMembers,
    upstreamTeamMembers,
} from '@/data/about'

import { type AboutMemberExperience, getAboutMemberExperience } from './about-member-experiences'
import QqChannelIcon from './QqChannelIcon.vue'
import SettingsSection from './SettingsSection.vue'
import TeamMemberAvatar from './TeamMemberAvatar.vue'


const { formatMessage } = useVIntl()
const version = ref('')
const copied = ref(false)
const experienceHost = ref<HTMLElement>()
const activeMemberExperience = shallowRef<AboutMemberExperience>()
// A finished experience may be replaced by another one; a running one may not.
const activeExperienceSettled = ref(false)
const pressingMemberName = ref<string>()
let longPressTimer: number | undefined
let pressStart = { x: 0, y: 0 }
let suppressNextMemberClick = false
const replayOobe = inject<() => void>('replayOobe')

const licenseUrl = `${AxolotlBrandConfig.repositoryUrl}/blob/main/LICENSE`
const copyingUrl = `${AxolotlBrandConfig.repositoryUrl}/blob/main/COPYING.md`
const thirdPartyLicensesUrl = `${AxolotlBrandConfig.repositoryUrl}/tree/main/third-party/licenses`

onMounted(() => {
    void getVersion()
        .then((resolved) => {
            version.value = resolved
        })
        .catch(() => {
            // keep empty version string; do not fail the settings category
        })
})


async function copyQqGroupNumber() {
    await navigator.clipboard.writeText(AxolotlBrandConfig.qqGroupNumber)
    copied.value = true
    setTimeout(() => {
        copied.value = false
    }, 3000)
}

function cancelMemberLongPress() {
    if (longPressTimer) window.clearTimeout(longPressTimer)
    longPressTimer = undefined
    pressingMemberName.value = undefined
}

function startMemberLongPress(member: TeamMember, event: PointerEvent) {
    const experience = getAboutMemberExperience(member.experience)
    if (!experience || event.button !== 0) return
    // Only one member experience owns the host at a time. A game that is still
    // being played must not be replaced; one sitting on its result screen may be.
    if (activeMemberExperience.value && !activeExperienceSettled.value) return

    cancelMemberLongPress()
    pressStart = { x: event.clientX, y: event.clientY }
    pressingMemberName.value = member.name
    longPressTimer = window.setTimeout(async () => {
        activeExperienceSettled.value = false
        // Re-picking the same game must still restart it, so unmount the finished
        // instance first instead of assigning an identical component definition.
        if (activeMemberExperience.value === experience) {
            activeMemberExperience.value = undefined
            await nextTick()
        }
        activeMemberExperience.value = experience
        suppressNextMemberClick = true
        cancelMemberLongPress()
        await nextTick()
        experienceHost.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, experience.longPressDuration)
}

function moveMemberLongPress(event: PointerEvent) {
    if (!longPressTimer) return
    if (Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > 8) {
        cancelMemberLongPress()
    }
}

function handleMemberClick(event: MouseEvent) {
    if (!suppressNextMemberClick) return
    suppressNextMemberClick = false
    event.preventDefault()
    event.stopPropagation()
}

function handleMemberContextMenu(member: TeamMember, event: MouseEvent) {
    if (getAboutMemberExperience(member.experience)) event.preventDefault()
}

function closeMemberExperience() {
    activeMemberExperience.value = undefined
    activeExperienceSettled.value = false
}

const gameModal = ref<InstanceType<typeof EasterEggGameModal> | null>(null)
const contributorsModal = ref<InstanceType<typeof EasterEggContributorsModal> | null>(null)

let typedBuffer = ''
const secretCodes = ['cyf112233', 'cxkcxkckx']

const konamiSequence = [
    'ArrowUp',
    'ArrowUp',
    'ArrowDown',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'ArrowLeft',
    'ArrowRight',
    'KeyB',
    'KeyA',
]
let konamiIndex = 0

function handleEasterEggKeydown(event: KeyboardEvent) {
    typedBuffer = (typedBuffer + event.key).toLowerCase()
    const maxCodeLen = Math.max(...secretCodes.map((c) => c.length))
    if (typedBuffer.length > maxCodeLen) {
        typedBuffer = typedBuffer.slice(-maxCodeLen)
    }
    if (secretCodes.some((code) => typedBuffer.endsWith(code))) {
        typedBuffer = ''
        gameModal.value?.show()
        return
    }

    const expected = konamiSequence[konamiIndex]
    if (event.code === expected) {
        konamiIndex++
        if (konamiIndex === konamiSequence.length) {
            konamiIndex = 0
            contributorsModal.value?.show()
        }
    } else {
        konamiIndex = event.code === konamiSequence[0] ? 1 : 0
    }
}

function onEasterEggOpenGame() {
    gameModal.value?.show()
}

document.addEventListener('keydown', handleEasterEggKeydown)
onScopeDispose(() => document.removeEventListener('keydown', handleEasterEggKeydown))

onScopeDispose(cancelMemberLongPress)

const messages = defineMessages({
    productTitle: {
        id: 'app.settings.about.product-title',
        defaultMessage: 'About {productName}',
    },
    productDescription: {
        id: 'app.settings.about.description',
        defaultMessage: 'Your last launcher.',
    },
    version: {
        id: 'app.settings.about.version',
        defaultMessage: 'Version {version}',
    },
    replayOobe: {
        id: 'app.settings.about.replay-oobe',
        defaultMessage: 'Run first-time setup again',
    },
    developmentTeam: {
        id: 'app.settings.about.development-team',
        defaultMessage: 'Development team',
    },
    upstreamTeam: {
        id: 'app.settings.about.upstream-team',
        defaultMessage: 'Upstream Axolotl team & credits',
    },
    upstreamNote: {
        id: 'app.settings.about.upstream-note',
        defaultMessage:
            '竹络 ChronLink is developed on top of the open-source Axolotl launcher. The people below built the upstream project; their work is kept credited here.',
    },
    communitySupport: {
        id: 'app.settings.about.community-support',
        defaultMessage: 'Project & community',
    },
    projectWebsite: {
        id: 'app.settings.about.project-website',
        defaultMessage: 'Project website',
    },
    repository: {
        id: 'app.settings.about.repository',
        defaultMessage: 'Source code',
    },
    reportIssue: {
        id: 'app.settings.about.report-issue',
        defaultMessage: 'Issues & feedback',
    },
    qqGroup: {
        id: 'app.settings.about.qq-group',
        defaultMessage: 'Player QQ group',
    },
    joinDiscord: {
        id: 'app.settings.about.join-discord',
        defaultMessage: 'Join Discord',
    },
    qqChannel: {
        id: 'app.settings.about.qq-channel',
        defaultMessage: 'QQ channel',
    },
    copyQqGroup: {
        id: 'app.settings.about.copy-qq-group',
        defaultMessage: 'Copy group number',
    },
    copiedQqGroup: {
        id: 'app.settings.about.copied-qq-group',
        defaultMessage: 'Group number copied',
    },
    afdian: {
        id: 'app.settings.about.afdian',
        defaultMessage: 'Support on Afdian',
    },
    afdianDescription: {
        id: 'app.settings.about.afdian-description',
        defaultMessage: 'Help support continued development',
    },
    licenseAttribution: {
        id: 'app.settings.about.license-attribution',
        defaultMessage: 'License & attribution',
    },
    attribution: {
        id: 'app.settings.about.attribution',
        defaultMessage:
            '竹络 ChronLink is an independently maintained fork of the open-source Axolotl launcher, which itself builds on the Modrinth codebase. Upstream copyright and attribution are kept under GPL-3.0.',
    },
    notAffiliated: {
        id: 'app.settings.about.not-affiliated',
        defaultMessage:
            'Modrinth is a trademark of Rinth, Inc. 竹络 ChronLink is not affiliated with or endorsed by Rinth, Inc.',
    },
    originalSource: {
        id: 'app.settings.about.original-source',
        defaultMessage: 'Original Modrinth source',
    },
    projectLicense: {
        id: 'app.settings.about.project-license',
        defaultMessage: 'Project license (GPL-3.0)',
    },
    copyingGuidelines: {
        id: 'app.settings.about.copying-guidelines',
        defaultMessage: 'Copying guidelines',
    },
    thirdPartyLicenses: {
        id: 'app.settings.about.third-party-licenses',
        defaultMessage: 'Third-party licenses',
    },
    contributors: {
        id: 'app.settings.about.contributors',
        defaultMessage: 'Contributors',
    },
    contributorsCount: {
        id: 'app.settings.about.contributors-count',
        defaultMessage: '{count, plural, one {# contributor} other {# contributors}}',
    },
})

const projectLinks = [
    {
        href: AxolotlBrandConfig.website,
        label: messages.projectWebsite,
        icon: GlobeIcon,
    },
    {
        href: AxolotlBrandConfig.repositoryUrl,
        label: messages.repository,
        icon: GithubIcon,
    },
    {
        href: AxolotlBrandConfig.supportUrl,
        label: messages.reportIssue,
        icon: IssuesIcon,
    },
    {
        href: AxolotlBrandConfig.discordInviteUrl,
        label: messages.joinDiscord,
        icon: DiscordIcon,
    },
    {
        href: AxolotlBrandConfig.qqChannelUrl,
        label: messages.qqChannel,
        icon: QqChannelIcon,
    },
]
</script>

<template>
    <div class="about-page flex flex-col gap-6">
        <!-- The hero carries the 3D experience host and has no heading, so it
                            stays its own panel rather than a `SettingsSection` (which would
                            render no anchor without a title). -->
        <section id="settings-target-about-product" tabindex="-1" class="about-panel">
            <div class="flex flex-col items-center gap-4">
                <div
                    ref="experienceHost"
                    class="relative m-0 w-full overflow-hidden h-64 rounded-xl"
                    style="
                        mask-image: linear-gradient(to bottom, black 97%, transparent 100%);
                        -webkit-mask-image: linear-gradient(to bottom, black 97%, transparent 100%);
                    "
                >
                    <div class="about-hero">
                        <span class="about-hero-blob about-hero-blob-a" />
                        <span class="about-hero-blob about-hero-blob-b" />
                        <img :src="pandaMark" alt="" class="about-hero-mark" />
                    </div>
                    <component
                        :is="activeMemberExperience?.component"
                        v-if="activeMemberExperience"
                        @exit="closeMemberExperience"
                        @settled="activeExperienceSettled = $event"
                    />
                </div>
                <div class="min-w-0 text-center">
                    <h2 class="m-0 text-xl font-semibold text-[var(--color-text-primary)]">
                        {{
                            formatMessage(messages.productTitle, {
                                productName: AxolotlBrandConfig.productName,
                            })
                        }}
                    </h2>
                    <p class="m-0 mt-1 text-[var(--color-text-tertiary)]">
                        {{ formatMessage(messages.version, { version }) }}
                    </p>
                </div>
            </div>
            <p class="m-0 mt-3 text-center text-[var(--color-text-default)]">
                {{ formatMessage(messages.productDescription) }}
            </p>
        </section>

        <SettingsSection>
            <template #header>
                <h3
                    class="m-0 flex items-center gap-2 text-base font-semibold text-[var(--color-text-primary)]"
                >
                    <UsersIcon class="size-5 text-[var(--color-text-tertiary)]" />
                    {{ formatMessage(messages.developmentTeam) }}
                </h3>
            </template>
            <div class="p-4">
                <ul class="m-0 flex list-none flex-wrap justify-center gap-3 p-0">
                    <li
                        v-for="member in teamMembers"
                        :key="member.name"
                        class="w-[11rem] min-w-0 max-w-full"
                    >
                        <component
                            :is="member.url ? 'a' : 'div'"
                            :href="member.url"
                            :target="member.url ? '_blank' : undefined"
                            :rel="member.url ? 'noopener noreferrer' : undefined"
                            class="flex min-w-0 select-none flex-col items-center gap-3 rounded-xl bg-surface-4 p-4"
                            :class="[
                                member.url
                                    ? 'transition-colors hover:bg-surface-5'
                                    : 'cursor-default',
                                pressingMemberName === member.name
                                    ? 'ring-4 ring-brand-shadow'
                                    : '',
                            ]"
                            @pointerdown="startMemberLongPress(member, $event)"
                            @pointermove="moveMemberLongPress"
                            @pointerup="cancelMemberLongPress"
                            @pointercancel="cancelMemberLongPress"
                            @dragstart="cancelMemberLongPress"
                            @click="handleMemberClick"
                            @contextmenu="handleMemberContextMenu(member, $event)"
                        >
                            <TeamMemberAvatar
                                :name="member.name"
                                :src="member.avatarUrl"
                                :remote="member.avatarRemote"
                            />
                            <span
                                class="block truncate text-center font-semibold text-[var(--color-text-primary)]"
                                >{{ member.name }}</span
                            >
                        </component>
                    </li>
                </ul>
            </div>
        </SettingsSection>

        <details class="group about-settings-details pt-2">
            <summary
                class="flex cursor-pointer list-none items-center gap-2 text-base font-semibold text-[var(--color-text-primary)] [&::-webkit-details-marker]:hidden"
            >
                <UsersIcon class="size-5 text-[var(--color-text-tertiary)]" />
                <span>{{ formatMessage(messages.upstreamTeam) }}</span>
                <span
                    class="rounded-full bg-surface-4 px-2 py-0.5 text-xs text-[var(--color-text-tertiary)]"
                >
                    {{ upstreamTeamMembers.length }}
                </span>
                <ChevronDownIcon
                    class="ml-auto size-5 text-[var(--color-text-tertiary)] transition-transform group-open:rotate-180"
                />
            </summary>
            <p class="m-0 mt-2 text-sm text-[var(--color-text-tertiary)]">
                {{ formatMessage(messages.upstreamNote) }}
            </p>
            <ul class="m-0 mt-3 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4">
                <li v-for="member in upstreamTeamMembers" :key="member.name" class="min-w-0">
                    <component
                        :is="member.url ? 'a' : 'div'"
                        :href="member.url"
                        :target="member.url ? '_blank' : undefined"
                        :rel="member.url ? 'noopener noreferrer' : undefined"
                        class="flex min-w-0 flex-col items-center gap-2 rounded-xl bg-surface-4 p-3"
                        :class="member.url ? 'transition-colors hover:bg-surface-5' : 'cursor-default'"
                    >
                        <TeamMemberAvatar
                            :name="member.name"
                            :src="member.avatarUrl"
                            :remote="member.avatarRemote"
                            size="2.5rem"
                        />
                        <span
                            class="block truncate text-center text-sm font-semibold text-[var(--color-text-primary)]"
                            >{{ member.name }}</span
                        >
                    </component>
                </li>
            </ul>
        </details>

        <SettingsSection>
            <template #header>
                <h3
                    class="m-0 flex items-center gap-2 text-base font-semibold text-[var(--color-text-primary)]"
                >
                    <HeartHandshakeIcon class="size-5 text-[var(--color-text-tertiary)]" />
                    {{ formatMessage(messages.communitySupport) }}
                </h3>
            </template>
            <div class="grid gap-3 p-4 sm:grid-cols-2">
                <a
                    v-for="link in projectLinks"
                    :key="link.label.id"
                    :href="link.href"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="flex min-w-0 items-center gap-3 rounded-xl bg-surface-4 p-4 transition-colors hover:bg-surface-5"
                >
                    <span
                        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-[var(--color-text-primary)]"
                    >
                        <component :is="link.icon" class="size-6" />
                    </span>
                    <span class="min-w-0 flex-1 font-semibold text-[var(--color-text-primary)]">
                        {{ formatMessage(link.label) }}
                    </span>
                    <ExternalIcon class="size-5 shrink-0 text-[var(--color-text-tertiary)]" />
                </a>

                <button
                    type="button"
                    :disabled="copied"
                    :aria-label="
                        copied
                            ? formatMessage(messages.copiedQqGroup)
                            : formatMessage(messages.copyQqGroup)
                    "
                    class="flex w-full min-w-0 items-center gap-3 rounded-xl bg-surface-4 p-4 text-left transition-colors hover:bg-surface-5 disabled:cursor-default"
                    @click="copyQqGroupNumber"
                >
                    <span
                        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-[var(--color-text-primary)]"
                    >
                        <QqIcon class="size-6" />
                    </span>
                    <span class="min-w-0 flex-1">
                        <span class="block font-semibold text-[var(--color-text-primary)]">
                            {{ formatMessage(messages.qqGroup) }}
                        </span>
                        <span class="block text-sm text-[var(--color-text-tertiary)]">
                            {{ AxolotlBrandConfig.qqGroupNumber }}
                        </span>
                    </span>
                    <span class="shrink-0" aria-live="polite">
                        <CheckIcon v-if="copied" class="size-5 text-green" />
                        <CopyIcon v-else class="size-5 text-[var(--color-text-tertiary)]" />
                        <span class="sr-only">
                            {{
                                copied
                                    ? formatMessage(messages.copiedQqGroup)
                                    : formatMessage(messages.copyQqGroup)
                            }}
                        </span>
                    </span>
                </button>

                <a
                    :href="AxolotlBrandConfig.sponsorUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="flex min-w-0 items-center gap-3 rounded-xl bg-surface-4 p-4 transition-colors hover:bg-surface-5 sm:col-span-2"
                >
                    <span
                        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2"
                    >
                        <img :src="AfdianIcon" alt="" class="size-7 object-contain" />
                    </span>
                    <span class="min-w-0 flex-1">
                        <span class="block font-semibold text-[var(--color-text-primary)]">
                            {{ formatMessage(messages.afdian) }}
                        </span>
                        <span class="block text-sm text-[var(--color-text-tertiary)]">
                            {{ formatMessage(messages.afdianDescription) }}
                        </span>
                    </span>
                    <ExternalIcon class="size-5 shrink-0 text-[var(--color-text-tertiary)]" />
                </a>
            </div>
        </SettingsSection>

        <SettingsSection>
            <template #header>
                <h3
                    class="m-0 flex items-center gap-2 text-base font-semibold text-[var(--color-text-primary)]"
                >
                    <ScaleIcon class="size-5 text-[var(--color-text-tertiary)]" />
                    {{ formatMessage(messages.licenseAttribution) }}
                </h3>
            </template>
            <div class="flex flex-col gap-3 p-4">
                <p class="m-0 text-[var(--color-text-default)]">
                    {{ formatMessage(messages.attribution) }}
                </p>
                <p class="m-0 mt-2 text-sm text-[var(--color-text-tertiary)]">
                    {{ formatMessage(messages.notAffiliated) }}
                </p>
                <div class="mt-3 flex flex-wrap gap-2">
                    <a
                        :href="licenseUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-2 rounded-lg bg-surface-4 px-3 py-2 text-sm font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-surface-5"
                    >
                        {{ formatMessage(messages.projectLicense) }}
                        <ExternalIcon class="size-4 text-[var(--color-text-tertiary)]" />
                    </a>
                    <a
                        :href="copyingUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-2 rounded-lg bg-surface-4 px-3 py-2 text-sm font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-surface-5"
                    >
                        {{ formatMessage(messages.copyingGuidelines) }}
                        <ExternalIcon class="size-4 text-[var(--color-text-tertiary)]" />
                    </a>
                    <a
                        :href="thirdPartyLicensesUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-2 rounded-lg bg-surface-4 px-3 py-2 text-sm font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-surface-5"
                    >
                        {{ formatMessage(messages.thirdPartyLicenses) }}
                        <ExternalIcon class="size-4 text-[var(--color-text-tertiary)]" />
                    </a>
                    <a
                        href="https://github.com/modrinth/code"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-2 rounded-lg bg-surface-4 px-3 py-2 text-sm font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-surface-5"
                    >
                        {{ formatMessage(messages.originalSource) }}
                        <ExternalIcon class="size-4 text-[var(--color-text-tertiary)]" />
                    </a>
                </div>
            </div>
        </SettingsSection>

        <details class="group pt-4 about-settings-details">
            <summary
                class="flex cursor-pointer list-none items-center gap-2 text-base font-semibold text-[var(--color-text-primary)] [&::-webkit-details-marker]:hidden"
            >
                <UsersIcon class="size-5 text-[var(--color-text-tertiary)]" />
                <span>{{ formatMessage(messages.contributors) }}</span>
                <span
                    class="rounded-full bg-surface-4 px-2 py-0.5 text-xs text-[var(--color-text-tertiary)]"
                >
                    {{ formatMessage(messages.contributorsCount, { count: contributors.length }) }}
                </span>
                <ChevronDownIcon
                    class="ml-auto size-5 text-[var(--color-text-tertiary)] transition-transform group-open:rotate-180"
                />
            </summary>
            <div class="mt-3 flex flex-wrap gap-2">
                <a
                    v-for="contributor in contributors"
                    :key="contributor.name"
                    :href="contributor.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="flex min-w-0 items-center gap-1.5 rounded-full bg-surface-4 py-1 pl-1 pr-2.5 transition-colors hover:bg-surface-5"
                >
                    <Avatar
                        :src="contributor.avatarUrl"
                        :alt="contributor.name"
                        size="1.5rem"
                        circle
                        no-shadow
                        loading="lazy"
                    />
                    <span class="truncate text-sm text-[var(--color-text-default)]">{{
                        contributor.name
                    }}</span>
                </a>
            </div>
        </details>

        <div id="settings-target-about-replay-oobe" tabindex="-1" class="flex flex-wrap gap-2">
            <Button type="base" @click="replayOobe?.()">
                {{ formatMessage(messages.replayOobe) }}
            </Button>
        </div>
    </div>

    <EasterEggGameModal ref="gameModal" />
    <EasterEggContributorsModal ref="contributorsModal" @open-game="onEasterEggOpenGame" />
</template>

<style scoped>
.about-settings-details {
    border-top: 1px solid
        var(--settings-divider, color-mix(in srgb, var(--surface-4) 55%, transparent));
}

.about-panel {
    padding: 1.25rem;
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-md);
    background: var(--surface-3);
}
.about-hero {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background:
        radial-gradient(120% 90% at 18% 0%, #ffe3ec 0%, transparent 62%),
        radial-gradient(110% 100% at 92% 100%, #fbe6ee 0%, transparent 60%),
        linear-gradient(180deg, #fff2f6 0%, #fffafb 100%);
}

.about-hero-blob {
    position: absolute;
    border-radius: 999px;
    filter: blur(26px);
    opacity: 0.55;
}

.about-hero-blob-a {
    width: 16rem;
    height: 16rem;
    left: 12%;
    bottom: -5rem;
    background: #f7c2d6;
}

.about-hero-blob-b {
    width: 9rem;
    height: 9rem;
    right: 16%;
    top: -4rem;
    background: #dff0e2;
    opacity: 0.32;
}

.about-hero-mark {
    position: relative;
    height: 12rem;
    width: 12rem;
    object-fit: contain;
    animation: about-hero-float 6s ease-in-out infinite;
}

@keyframes about-hero-float {
    0%,
    100% {
        transform: translateY(0);
    }
    50% {
        transform: translateY(-6px);
    }
}

@media (prefers-reduced-motion: reduce) {
    .about-hero-mark {
        animation: none;
    }
}
</style>
