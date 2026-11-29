import { defineMessages } from '@modrinth/ui'

import type { CompanionTopicId } from '@/helpers/companion'

/** 本地话题库的标题与答案；内容在这里，避免和组件逻辑混在一起。 */
export const companionTopicMessages = defineMessages({
    javaTitle: { id: 'companion.topic.java.title', defaultMessage: 'Java / cannot start' },
    javaAnswer: {
        id: 'companion.topic.java.answer',
        defaultMessage:
            '1. The launcher downloads a matching Java the first time you start the game.\n2. If it says Java is missing, open Settings → Environment and check the Java list.\n3. For old versions you can point it at a specific Java path on the same page.',
    },
    instanceTitle: { id: 'companion.topic.instance.title', defaultMessage: 'Create instance' },
    instanceAnswer: {
        id: 'companion.topic.instance.answer',
        defaultMessage:
            '1. Click "Create new instance" at the top right of the home page.\n2. Choose the game version and loader (Vanilla / Fabric / Forge / NeoForge).\n3. Press "Play"; missing assets are fetched the first time.',
    },
    modpackTitle: { id: 'companion.topic.modpack.title', defaultMessage: 'Modpacks and mods' },
    modpackAnswer: {
        id: 'companion.topic.modpack.answer',
        defaultMessage:
            '1. Sidebar → Discover content → Modpacks, search or use the featured list.\n2. Click install and either create a new instance or add to an existing one.\n3. Mods, shaders and resource packs work the same way in their own tabs.',
    },
    multiplayerTitle: { id: 'companion.topic.multiplayer.title', defaultMessage: 'Multiplayer' },
    multiplayerAnswer: {
        id: 'companion.topic.multiplayer.answer',
        defaultMessage:
            '1. The host opens the world, presses Esc → "Open to LAN", then opens Multiplayer in the launcher.\n2. Pick "I want to host" to get a room code and send it to your friends.\n3. Friends pick "I want to join" and paste the code. Terracotta ships with the launcher, no extra download.',
    },
    crashTitle: { id: 'companion.topic.crash.title', defaultMessage: 'Crash / errors' },
    crashAnswer: {
        id: 'companion.topic.crash.answer',
        defaultMessage:
            '1. Open the instance Logs tab and read the last 50 lines, the cause is usually there.\n2. The crash window can hand the log to AI analysis (needs a model in settings).\n3. Still stuck: Export logs and send them through Help & feedback.',
    },
    updateTitle: { id: 'companion.topic.update.title', defaultMessage: 'Update' },
    updateAnswer: {
        id: 'companion.topic.update.answer',
        defaultMessage:
            '1. The launcher checks the cloud version on startup and shows a notice in the title bar.\n2. Click the download button in that notice to update.\n3. To check manually: Settings → About → Check for updates.',
    },
})

export const companionTopicTitleIds: Record<CompanionTopicId, keyof typeof companionTopicMessages> =
    {
        java: 'javaTitle',
        instance: 'instanceTitle',
        modpack: 'modpackTitle',
        multiplayer: 'multiplayerTitle',
        crash: 'crashTitle',
        update: 'updateTitle',
    }

export const companionTopicAnswerIds: Record<
    CompanionTopicId,
    keyof typeof companionTopicMessages
> = {
    java: 'javaAnswer',
    instance: 'instanceAnswer',
    modpack: 'modpackAnswer',
    multiplayer: 'multiplayerAnswer',
    crash: 'crashAnswer',
    update: 'updateAnswer',
}
