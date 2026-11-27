const trimTrailingSlash = (url: string) => url.replace(/\/$/, '')

export const ChronLinkBrandConfig = Object.freeze({
    productName: '竹络 ChronLink',
    shortProductName: '竹络',
    website: 'https://github.com/MaoKeDei/ChronLink',
    repositoryUrl: 'https://github.com/MaoKeDei/ChronLink',
    supportUrl: 'https://github.com/MaoKeDei/ChronLink/issues',
    bundleIdentifier: 'tech.camzy.chronlink',
    deepLinkScheme: 'chronlink',
    userAgent: (version: string, os: string) => `ChronLink/${version} (${os})`,
})

const siteUrl = trimTrailingSlash(import.meta.env.MODRINTH_URL || 'https://modrinth.com')
const officialLabrinthBaseUrl = trimTrailingSlash(
    import.meta.env.MODRINTH_API_BASE_URL || 'https://api.modrinth.com',
)

// The Modrinth API always uses the official source; Modrinth download mirror
// routing is handled by the Rust download layer.
export function getOfficialLabrinthBaseUrl() {
    return officialLabrinthBaseUrl
}

export function getLabrinthBaseUrl() {
    return officialLabrinthBaseUrl
}

export const config = {
    siteUrl,
    labrinthBaseUrl: getLabrinthBaseUrl,
}
