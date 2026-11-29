import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
    COMPANION_TOPICS,
    disableCompanionAutoOpen,
    getCompanionMode,
    loadCompanionPrefs,
    markCompanionStepDone,
    matchCompanionTopic,
    noteCompanionAutoOpened,
    recordCompanionLaunch,
    setCompanionMode,
    shouldAutoOpenCompanion,
    toggleCompanionStep,
} from './companion'

const STORAGE_KEY = 'chronlink-companion-v1'

function stubStorage() {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
            store.set(key, value)
        },
        removeItem: (key: string) => {
            store.delete(key)
        },
        clear: () => store.clear(),
    })
    return store
}

describe('companion prefs', () => {
    beforeEach(() => {
        stubStorage()
    })

    it('counts launches and persists them', () => {
        expect(loadCompanionPrefs().launches).toBe(0)
        recordCompanionLaunch()
        recordCompanionLaunch()
        expect(loadCompanionPrefs().launches).toBe(2)
    })

    it('ignores corrupt storage', () => {
        stubStorage().set(STORAGE_KEY, '{not json')
        expect(loadCompanionPrefs()).toEqual({
            launches: 0,
            autoOpenDisabled: false,
            completedSteps: [],
            autoOpened: 0,
            mode: null,
        })
    })
})

describe('shouldAutoOpenCompanion', () => {
    beforeEach(() => {
        stubStorage()
    })

    it('opens for a brand new user without instances', () => {
        expect(shouldAutoOpenCompanion(loadCompanionPrefs(), 0)).toBe(true)
    })

    it('stays quiet once the user has instances and several launches', () => {
        for (let i = 0; i < 5; i += 1) recordCompanionLaunch()
        expect(shouldAutoOpenCompanion(loadCompanionPrefs(), 3)).toBe(false)
    })

    it('never opens again after the user dismissed it', () => {
        disableCompanionAutoOpen()
        expect(shouldAutoOpenCompanion(loadCompanionPrefs(), 0)).toBe(false)
    })

    it('opens at most once automatically', () => {
        noteCompanionAutoOpened()
        expect(shouldAutoOpenCompanion(loadCompanionPrefs(), 0)).toBe(false)
    })

    it('stops auto opening once a step is marked done', () => {
        markCompanionStepDone('java')
        expect(shouldAutoOpenCompanion(loadCompanionPrefs(), 0)).toBe(false)
    })
})

describe('companion steps', () => {
    beforeEach(() => {
        stubStorage()
    })

    it('toggles a step on and off', () => {
        expect(toggleCompanionStep('instance').completedSteps).toEqual(['instance'])
        expect(toggleCompanionStep('instance').completedSteps).toEqual([])
    })
})

describe('companion mode', () => {
    beforeEach(() => {
        stubStorage()
    })

    it('records the answer from the setup step', () => {
        expect(getCompanionMode()).toBeNull()
        setCompanionMode('novice')
        expect(getCompanionMode()).toBe('novice')
    })

    it('never auto opens after the user picked pro', () => {
        setCompanionMode('pro')
        expect(shouldAutoOpenCompanion(loadCompanionPrefs(), 0)).toBe(false)
    })
})

describe('matchCompanionTopic', () => {
    it('routes common newbie questions to a topic', () => {
        expect(matchCompanionTopic('联机怎么弄，房间码在哪')?.id).toBe('multiplayer')
        expect(matchCompanionTopic('游戏打不开提示没有 java')?.id).toBe('java')
        expect(matchCompanionTopic('怎么更新到新版本')?.id).toBe('update')
    })

    it('returns null for questions outside the local library', () => {
        expect(matchCompanionTopic('你们服务器什么时候开新服')).toBeNull()
    })

    it('gives every topic a title and keywords', () => {
        for (const topic of COMPANION_TOPICS) {
            expect(topic.keywords.length).toBeGreaterThan(0)
        }
    })
})
