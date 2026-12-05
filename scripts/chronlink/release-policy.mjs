// This tag was published only for temporary testing and is not a release baseline.
export function isExcludedRelease(tag) {
    return tag === 'v1.9.9'
}

export function selectLatestStableRelease(releases) {
    return releases.find(
        (release) => !release.draft && !release.prerelease && !isExcludedRelease(release.tag_name),
    )
}

const RELEASE_TAG = /^v(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/

/**
 * Patch releases (`v1.12.1`) may ship without LTO: a few extra megabytes buy a
 * much shorter Windows compile. Minor and major releases (`v1.12.0`,
 * `v2.0.0`) still use thin LTO, because their builds are rare and their
 * binaries are what people compare against.
 */
export function isPatchRelease(tag) {
    const match = RELEASE_TAG.exec(tag ?? '')
    return Boolean(match && Number(match[3]) > 0)
}
