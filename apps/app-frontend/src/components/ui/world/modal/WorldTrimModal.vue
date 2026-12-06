<script setup lang="ts">
import { Admonition, Button, NewModal } from '@modrinth/ui'
import { openUrl } from '@tauri-apps/plugin-opener'
import { computed, ref } from 'vue'

import {
    applyWorldTrim,
    listTrimWorlds,
    openWorldExplorer,
    restoreWorldTrim,
    scanWorldTrim,
    type TrimApplyResult,
    type TrimScan,
    type TrimWorld,
    worldExplorerStatus,
} from '@/helpers/worldtrim'

const props = defineProps<{ instanceId: string }>()

const modal = ref<InstanceType<typeof NewModal>>()
const worlds = ref<TrimWorld[]>([])
const selected = ref<string | null>(null)
const days = ref(90)
const presets = [30, 90, 180, 365]
const customDays = ref('')
const busy = ref(false)
const error = ref<string | null>(null)
const scanResult = ref<TrimScan | null>(null)
const applyResult = ref<TrimApplyResult | null>(null)
const confirmText = ref('')
const restored = ref<number | null>(null)
const viewerAvailable = ref(true)
const viewerProvision = ref(false)
const viewerHint = ref<string | null>(null)

const canApply = computed(
    () =>
        !!scanResult.value &&
        scanResult.value.matchedChunks > 0 &&
        confirmText.value === selected.value &&
        !busy.value,
)

function fmtBytes(n: number): string {
    if (n < 1024) return `${n} B`
    const units = ['KB', 'MB', 'GB', 'TB']
    let v = n / 1024
    let i = 0
    while (v >= 1024 && i < units.length - 1) {
        v /= 1024
        i++
    }
    return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`
}

function fmtRatio(r: number): string {
    return `${(r * 100).toFixed(1)}%`
}

async function show() {
    modal.value?.show()
    worldExplorerStatus()
        .then((s) => {
            viewerAvailable.value = s.available
            viewerProvision.value = s.canProvision
        })
        .catch(() => {
            viewerAvailable.value = false
            viewerProvision.value = false
        })
    await load()
}

async function openViewer() {
    if (!selected.value) return
    viewerHint.value = viewerAvailable.value
        ? null
        : '首次使用会解压随包附带的查看器，不需要联网下载…'
    try {
        await openWorldExplorer(props.instanceId, selected.value)
        viewerHint.value = '已打开世界查看器，存档库定位到本实例的 saves；在里面选这个世界即可。'
    } catch (e) {
        viewerHint.value = String(e)
    }
}

function openViewerSource() {
    openUrl('https://github.com/MaoKeDei/MC-World-Explorer').catch(() => {})
}

async function load() {
    busy.value = true
    error.value = null
    try {
        worlds.value = await listTrimWorlds(props.instanceId)
        if (!selected.value || !worlds.value.some((w) => w.name === selected.value)) {
            selected.value = worlds.value[0]?.name ?? null
        }
        await doScan()
    } catch (e) {
        error.value = String(e)
    } finally {
        busy.value = false
    }
}

async function selectWorld(name: string) {
    selected.value = name
    scanResult.value = null
    applyResult.value = null
    restored.value = null
    confirmText.value = ''
    await doScan()
}

async function setDays(d: number) {
    days.value = d
    customDays.value = ''
    await doScan()
}

async function applyCustomDays() {
    const n = Number(customDays.value)
    if (!Number.isFinite(n) || n < 1 || n > 3650) {
        customDays.value = ''
        return
    }
    days.value = Math.floor(n)
    await doScan()
}

async function doScan() {
    if (!selected.value) return
    busy.value = true
    error.value = null
    try {
        scanResult.value = await scanWorldTrim(props.instanceId, selected.value, days.value)
    } catch (e) {
        error.value = String(e)
        scanResult.value = null
    } finally {
        busy.value = false
    }
}

async function apply() {
    if (!canApply.value || !selected.value) return
    busy.value = true
    error.value = null
    try {
        applyResult.value = await applyWorldTrim(
            props.instanceId,
            selected.value,
            days.value,
            confirmText.value,
        )
        confirmText.value = ''
        await doScan()
    } catch (e) {
        error.value = String(e)
    } finally {
        busy.value = false
    }
}

async function restore() {
    if (!applyResult.value) return
    busy.value = true
    error.value = null
    try {
        restored.value = (
            await restoreWorldTrim(props.instanceId, applyResult.value.backupDir)
        ).restoredFiles
        applyResult.value = null
        await doScan()
    } catch (e) {
        error.value = String(e)
    } finally {
        busy.value = false
    }
}

defineExpose({ show })
</script>

<template>
    <NewModal ref="modal" header="区块清理（世界瘦身）" max-width="720px">
        <div class="flex flex-col gap-4">
            <p class="text-sm text-[var(--color-text-tertiary)]">
                按区块时间戳统计并删除长期未更新的区块，只改 region 文件，不读 NBT，任何版本通用。
                <b>执行前必定自动备份</b>，可一键还原。
            </p>

            <div v-if="worlds.length === 0" class="text-sm text-[var(--color-text-tertiary)]">
                这个实例没有可清理的单人存档。
            </div>

            <template v-else>
                <div class="flex flex-col gap-2">
                    <span class="text-xs font-medium text-[var(--color-text-tertiary)]"
                        >选择世界</span
                    >
                    <div class="flex flex-wrap gap-2">
                        <button
                            v-for="w in worlds"
                            :key="w.name"
                            class="trim-chip"
                            :class="{ active: w.name === selected }"
                            @click="selectWorld(w.name)"
                        >
                            <span class="font-medium">{{ w.name }}</span>
                            <span class="text-xs text-[var(--color-text-tertiary)]"
                                >{{ w.chunkCount }} 区块 · {{ fmtBytes(w.sizeBytes) }}</span
                            >
                        </button>
                    </div>
                </div>

                <div class="flex items-end gap-2 flex-wrap">
                    <span class="text-xs font-medium text-[var(--color-text-tertiary)]"
                        >保留最近</span
                    >
                    <button
                        v-for="p in presets"
                        :key="p"
                        class="trim-chip"
                        :class="{ active: days === p }"
                        @click="setDays(p)"
                    >
                        {{ p }} 天
                    </button>
                    <input
                        v-model="customDays"
                        type="number"
                        min="1"
                        max="3650"
                        class="trim-input"
                        style="width: 110px"
                        placeholder="自定义天数"
                        @change="applyCustomDays()"
                    />
                    <Button :disabled="busy" @click="doScan()">重新扫描</Button>
                </div>

                <div v-if="scanResult" class="trim-card">
                    <div class="flex items-center justify-between">
                        <div>
                            <div class="text-lg font-semibold">
                                {{ scanResult.matchedChunks.toLocaleString() }} 个区块可删
                            </div>
                            <div class="text-xs text-[var(--color-text-tertiary)]">
                                共 {{ scanResult.totalChunks.toLocaleString() }} 个 · 占
                                {{ fmtRatio(scanResult.ratio) }} · 预计释放
                                {{ fmtBytes(scanResult.matchedBytes) }}
                            </div>
                        </div>
                        <div class="text-right">
                            <div class="text-xs text-[var(--color-text-tertiary)]">世界体积</div>
                            <div class="font-medium">{{ fmtBytes(scanResult.totalBytes) }}</div>
                        </div>
                    </div>

                    <div class="trim-bar">
                        <div
                            class="trim-bar-fill"
                            :style="{ width: fmtRatio(Math.min(scanResult.ratio, 1)) }"
                        />
                    </div>

                    <div class="grid grid-cols-5 gap-2 text-center text-xs">
                        <div>
                            <div class="font-semibold">{{ scanResult.buckets.fresh7d }}</div>
                            7 天内
                        </div>
                        <div>
                            <div class="font-semibold">{{ scanResult.buckets.stale30d }}</div>
                            7–30 天
                        </div>
                        <div>
                            <div class="font-semibold">{{ scanResult.buckets.stale90d }}</div>
                            30–90 天
                        </div>
                        <div>
                            <div class="font-semibold">{{ scanResult.buckets.stale1y }}</div>
                            90 天–1 年
                        </div>
                        <div>
                            <div class="font-semibold">{{ scanResult.buckets.older }}</div>
                            1 年以上
                        </div>
                    </div>

                    <div
                        v-if="scanResult.regions.length"
                        class="text-xs text-[var(--color-text-tertiary)]"
                    >
                        命中集中在 {{ scanResult.regionCount }} 个 region 文件，最大的
                        {{ scanResult.regions[0].region }}（{{ scanResult.regions[0].matched }}
                        区块）
                    </div>
                </div>

                <Admonition v-if="scanResult?.risk" type="warning" header="删除比例偏高">
                    {{ fmtRatio(scanResult.ratio) }}
                    的区块会被删除，通常意味着很久没玩或扫描天数设得太大。确认后再执行。
                </Admonition>

                <div v-if="scanResult && scanResult.matchedChunks > 0" class="flex items-end gap-2">
                    <div class="flex flex-col gap-1 flex-1">
                        <span class="text-xs text-[var(--color-text-tertiary)]"
                            >输入世界名 <b>{{ selected }}</b> 以确认（备份会自动创建）</span
                        >
                        <input
                            v-model="confirmText"
                            class="trim-input"
                            :placeholder="selected ?? ''"
                        />
                    </div>
                    <Button color="red" :disabled="!canApply" @click="apply()">
                        {{ busy ? '处理中…' : '备份并删除' }}
                    </Button>
                </div>

                <div v-if="applyResult" class="trim-card">
                    <div class="font-medium">
                        完成：删除 {{ applyResult.chunksRemoved }} 区块，释放
                        {{ fmtBytes(applyResult.bytesFreed) }}
                    </div>
                    <div class="text-xs text-[var(--color-text-tertiary)] break-all">
                        备份：{{ applyResult.backupDir }}
                    </div>
                    <div class="flex gap-2 mt-2 flex-wrap">
                        <Button :disabled="busy" @click="restore()">恢复这次备份</Button>
                        <Button
                            v-if="viewerAvailable || viewerProvision"
                            :disabled="busy"
                            @click="openViewer()"
                            >用世界查看器看效果</Button
                        >
                    </div>
                    <div
                        v-if="viewerHint"
                        class="text-xs text-[var(--color-text-tertiary)] break-all"
                    >
                        {{ viewerHint }}
                    </div>
                </div>

                <div v-if="restored !== null" class="text-xs text-[var(--color-text-tertiary)]">
                    已还原 {{ restored }} 个文件。
                </div>

                <div class="text-xs text-[var(--color-text-tertiary)] trim-viewer-note">
                    世界查看器由
                    <button class="trim-link" @click="openViewerSource()">
                        竹络维护的世界查看器
                    </button>
                    提供，独立进程运行，只读存档。
                </div>
            </template>

            <div v-if="error" class="text-sm text-red">{{ error }}</div>
        </div>
    </NewModal>
</template>

<style scoped>
.trim-chip {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 6px 12px;
    border-radius: 6px;
    border: 1px solid var(--color-divider, #e5e7eb);
    background: #fff;
    cursor: pointer;
}
.trim-chip.active {
    border-color: var(--color-brand, #3b82f6);
    background: rgba(59, 130, 246, 0.08);
}
.trim-input {
    height: 38px;
    padding: 0 10px;
    border-radius: 6px;
    border: 1px solid var(--color-divider, #e5e7eb);
    background: #fff;
    font-size: 14px;
}
.trim-card {
    border: 1px solid var(--color-divider, #e5e7eb);
    border-radius: 8px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: #fff;
}
.trim-bar {
    height: 6px;
    border-radius: 3px;
    background: var(--color-bg, #f3f4f6);
    overflow: hidden;
}
.trim-bar-fill {
    height: 100%;
    background: var(--color-brand, #3b82f6);
}
.text-[var(--color-text-tertiary)] {
    color: var(--color-secondary, #6b7280);
}
.text-red {
    color: var(--color-red, #dc2626);
}
.trim-viewer-note {
    border-top: 1px solid var(--color-divider, #e5e7eb);
    padding-top: 8px;
}
.trim-link {
    color: var(--color-brand, #3b82f6);
    text-decoration: underline;
    background: none;
    border: none;
    padding: 0;
    font: inherit;
    cursor: pointer;
}
</style>
