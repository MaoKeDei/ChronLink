<script setup lang="ts">
import { ArchiveIcon, ClockIcon, TrashIcon } from '@modrinth/assets'
import { Button, defineMessages, injectNotificationManager, NewModal, useVIntl } from '@modrinth/ui'
import { ref } from 'vue'

import {
    createWorldBackup,
    deleteOldWorldBackups,
    deleteWorldBackup,
    formatBytes,
    listWorldBackups,
    pruneWorldBackups,
    totalBackupSize,
    WORLD_BACKUP_KEEP,
    type WorldBackup,
} from '@/helpers/world-backups'

interface BackupWorld {
    path: string
    name: string
}

const props = defineProps<{
    instanceId: string
    instancePath: string
    worlds: BackupWorld[]
}>()

const { formatMessage } = useVIntl()
const { handleError, addNotification } = injectNotificationManager()

const messages = defineMessages({
    title: {
        id: 'instance.world-backups.title',
        defaultMessage: 'World backups',
    },
    description: {
        id: 'instance.world-backups.description',
        defaultMessage:
            'Worlds are zipped into the instance backups folder. The newest {keep} backups of each world are kept automatically.',
    },
    backupWorld: {
        id: 'instance.world-backups.backup-world',
        defaultMessage: 'Back up',
    },
    backingUp: {
        id: 'instance.world-backups.backing-up',
        defaultMessage: 'Backing up…',
    },
    backedUp: {
        id: 'instance.world-backups.backed-up',
        defaultMessage: 'Backed up {world}',
    },
    pruned: {
        id: 'instance.world-backups.pruned',
        defaultMessage: 'Removed {count} old backups',
    },
    noWorlds: {
        id: 'instance.world-backups.no-worlds',
        defaultMessage: 'This instance has no singleplayer worlds yet.',
    },
    existing: {
        id: 'instance.world-backups.existing',
        defaultMessage: 'Existing backups',
    },
    usage: {
        id: 'instance.world-backups.usage',
        defaultMessage: '{count} backups · {size}',
    },
    none: {
        id: 'instance.world-backups.none',
        defaultMessage: 'No backups yet.',
    },
    cleanupOld: {
        id: 'instance.world-backups.cleanup-old',
        defaultMessage: 'Delete backups older than 30 days',
    },
    cleaned: {
        id: 'instance.world-backups.cleaned',
        defaultMessage: 'Deleted {count} backups older than 30 days',
    },
    nothingToClean: {
        id: 'instance.world-backups.nothing-to-clean',
        defaultMessage: 'No backups older than 30 days',
    },
    deleteOne: {
        id: 'instance.world-backups.delete-one',
        defaultMessage: 'Delete',
    },
    loading: {
        id: 'instance.world-backups.loading',
        defaultMessage: 'Reading backups…',
    },
    close: {
        id: 'instance.world-backups.close',
        defaultMessage: 'Close',
    },
})

const modal = ref<InstanceType<typeof NewModal>>()
const backups = ref<WorldBackup[]>([])
const loading = ref(false)
const busyWorld = ref<string | null>(null)
const cleaning = ref(false)

async function refresh() {
    loading.value = true
    try {
        backups.value = await listWorldBackups(props.instancePath)
    } catch (error) {
        handleError(error)
        backups.value = []
    } finally {
        loading.value = false
    }
}

async function show() {
    modal.value?.show()
    await refresh()
}

async function backup(world: BackupWorld) {
    if (busyWorld.value) return
    busyWorld.value = world.path
    try {
        await createWorldBackup(props.instanceId, world.path)
        const removed = await pruneWorldBackups(props.instancePath, world.path)
        addNotification({
            type: 'success',
            title: formatMessage(messages.backedUp, { world: world.name }),
            text: removed.length
                ? formatMessage(messages.pruned, { count: String(removed.length) })
                : '',
        })
        await refresh()
    } catch (error) {
        handleError(error)
    } finally {
        busyWorld.value = null
    }
}

async function removeBackup(entry: WorldBackup) {
    try {
        await deleteWorldBackup(entry.path)
        await refresh()
    } catch (error) {
        handleError(error)
    }
}

async function cleanupOld() {
    cleaning.value = true
    try {
        const removed = await deleteOldWorldBackups(props.instancePath, 30)
        addNotification({
            type: removed.length ? 'success' : 'info',
            title: formatMessage(removed.length ? messages.cleaned : messages.nothingToClean, {
                count: String(removed.length),
            }),
            text: '',
        })
        await refresh()
    } catch (error) {
        handleError(error)
    } finally {
        cleaning.value = false
    }
}

function formatTime(value: Date): string {
    return value.toLocaleString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    })
}

defineExpose({ show })
</script>

<template>
    <NewModal ref="modal" :header="formatMessage(messages.title)" :closable="true" width="640px">
        <div class="world-backups">
            <p class="world-backups-description">
                {{ formatMessage(messages.description, { keep: String(WORLD_BACKUP_KEEP) }) }}
            </p>

            <div class="world-backups-worlds">
                <p v-if="!worlds.length" class="world-backups-empty">
                    {{ formatMessage(messages.noWorlds) }}
                </p>
                <div v-for="world in worlds" :key="world.path" class="world-backups-world-row">
                    <span class="world-backups-world-name">{{ world.name }}</span>
                    <Button
                        type="outlined"
                        native-type="button"
                        :disabled="busyWorld !== null"
                        @click="backup(world)"
                    >
                        <ArchiveIcon />
                        {{
                            formatMessage(
                                busyWorld === world.path
                                    ? messages.backingUp
                                    : messages.backupWorld,
                            )
                        }}
                    </Button>
                </div>
            </div>

            <div class="world-backups-heading">
                <h4 class="world-backups-subtitle">{{ formatMessage(messages.existing) }}</h4>
                <span class="world-backups-usage">
                    {{
                        formatMessage(messages.usage, {
                            count: String(backups.length),
                            size: formatBytes(totalBackupSize(backups)),
                        })
                    }}
                </span>
            </div>

            <p v-if="loading" class="world-backups-empty">{{ formatMessage(messages.loading) }}</p>
            <p v-else-if="!backups.length" class="world-backups-empty">
                {{ formatMessage(messages.none) }}
            </p>
            <ul v-else class="world-backups-list">
                <li v-for="entry in backups" :key="entry.path" class="world-backups-row">
                    <div class="flex min-w-0 flex-col gap-0.5">
                        <span class="world-backups-world-name">{{ entry.world }}</span>
                        <span class="world-backups-meta">
                            <ClockIcon class="size-3.5" />
                            {{ formatTime(entry.modified) }} · {{ formatBytes(entry.size) }}
                        </span>
                    </div>
                    <Button
                        type="quiet"
                        native-type="button"
                        :disabled="cleaning"
                        @click="removeBackup(entry)"
                    >
                        <TrashIcon />
                        {{ formatMessage(messages.deleteOne) }}
                    </Button>
                </li>
            </ul>

            <div class="world-backups-footer">
                <Button
                    type="outlined"
                    native-type="button"
                    :disabled="cleaning || loading"
                    @click="cleanupOld"
                >
                    <TrashIcon />
                    {{ formatMessage(messages.cleanupOld) }}
                </Button>
            </div>
        </div>

        <template #actions>
            <div class="flex justify-end">
                <Button type="outlined" @click="modal?.hide()">
                    {{ formatMessage(messages.close) }}
                </Button>
            </div>
        </template>
    </NewModal>
</template>

<style scoped>
.world-backups {
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
}

.world-backups-description {
    margin: 0;
    color: var(--color-text-tertiary);
    font-size: 0.875rem;
    line-height: 1.5;
}

.world-backups-worlds {
    display: flex;
    flex-direction: column;
    gap: var(--gap-sm);
    padding: var(--gap-md);
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-md);
    background: var(--surface-1);
}

.world-backups-world-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--gap-md);
}

.world-backups-world-name {
    color: var(--color-text-primary);
    font-weight: 600;
    font-size: 0.875rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.world-backups-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--gap-md);
}

.world-backups-subtitle {
    margin: 0;
    color: var(--color-text-primary);
    font-size: 0.9375rem;
    font-weight: 600;
}

.world-backups-usage,
.world-backups-meta {
    color: var(--color-text-tertiary);
    font-size: 0.8125rem;
}

.world-backups-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
}

.world-backups-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--surface-4);
    border-radius: var(--radius-md);
    overflow: hidden;
}

.world-backups-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--gap-md);
    padding: var(--gap-sm) var(--gap-md);
    border-bottom: 1px solid var(--surface-4);
}

.world-backups-row:last-child {
    border-bottom: 0;
}

.world-backups-empty {
    margin: 0;
    color: var(--color-text-tertiary);
    font-size: 0.8125rem;
}

.world-backups-footer {
    display: flex;
    justify-content: flex-end;
}
</style>
