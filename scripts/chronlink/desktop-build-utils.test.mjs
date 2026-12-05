import assert from 'node:assert/strict'
import { test } from 'node:test'

import { requireProfile } from './desktop-build-utils.mjs'

/** Runs `body` with the LTO and release-tag environment the build scripts see. */
function withBuildEnv({ lto, tag }, body) {
    const saved = {
        CARGO_PROFILE_RELEASE_LTO: process.env.CARGO_PROFILE_RELEASE_LTO,
        RELEASE_TAG: process.env.RELEASE_TAG,
        GITHUB_REF_NAME: process.env.GITHUB_REF_NAME,
    }
    process.env.CARGO_PROFILE_RELEASE_LTO = lto
    delete process.env.RELEASE_TAG
    delete process.env.GITHUB_REF_NAME
    if (tag) process.env.RELEASE_TAG = tag
    try {
        return body()
    } finally {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key]
            else process.env[key] = value
        }
    }
}

test('patch releases may build without LTO', () => {
    withBuildEnv({ lto: 'off', tag: 'v1.12.1' }, () => {
        assert.doesNotThrow(() => requireProfile('release'))
    })
})

test('minor releases still require thin or fat LTO', () => {
    withBuildEnv({ lto: 'off', tag: 'v1.12.0' }, () => {
        assert.throws(() => requireProfile('release'), /CARGO_PROFILE_RELEASE_LTO/)
    })
    withBuildEnv({ lto: 'off', tag: 'v2.0.0' }, () => {
        assert.throws(() => requireProfile('release'), /CARGO_PROFILE_RELEASE_LTO/)
    })
})

test('the tag is also read from GITHUB_REF_NAME', () => {
    withBuildEnv({ lto: 'off' }, () => {
        process.env.GITHUB_REF_NAME = 'v1.12.3'
        assert.doesNotThrow(() => requireProfile('release'))
        process.env.GITHUB_REF_NAME = 'v1.12.0'
        assert.throws(() => requireProfile('release'), /CARGO_PROFILE_RELEASE_LTO/)
    })
})

test('thin and fat LTO stay allowed on every tag', () => {
    for (const lto of ['thin', 'true']) {
        withBuildEnv({ lto, tag: 'v1.12.0' }, () => {
            assert.doesNotThrow(() => requireProfile('release'))
        })
    }
})

test('a build without a tag cannot opt out of LTO', () => {
    withBuildEnv({ lto: 'off' }, () => {
        assert.throws(() => requireProfile('release'), /CARGO_PROFILE_RELEASE_LTO/)
    })
})

test('ci profile ignores the LTO requirement', () => {
    withBuildEnv({ lto: undefined, tag: 'v1.12.0' }, () => {
        assert.doesNotThrow(() => requireProfile('ci'))
    })
})
