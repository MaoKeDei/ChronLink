/**
 * Merge a release into the Camzy cloud catalog (catalog.json).
 *
 * Input:  the version catalog produced by create-update-server-catalog.mjs
 *         ({ version, artifacts, files } with GitHub downloadUrl values)
 * Output: catalog.json with `dist/<version>/<file>` relative paths, an absolute
 *         dl.camzy.tech URL per artifact, and the Tauri `platforms` map that
 *         /latest renders (signature = contents of the matching .sig asset).
 *
 * Usage:
 *   node build-cloud-catalog.mjs <version-catalog.json> <catalog.json> \
 *       [--base https://dl.camzy.tech] [--assets-dir ./dist/<version>] [--force]
 *
 * Signature resolution: read `<assets-dir>/<file>.sig` when --assets-dir is
 * given, otherwise GET `${base}/dist/<version>/<file>.sig`. Upload artifacts
 * (and their .sig) to R2 before running this script.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
const positional = argv.filter((value) => !value.startsWith('--'))
const flag = (name) => argv.includes(`--${name}`)
const option = (name, fallback) => {
    const index = argv.indexOf(`--${name}`)
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}

const [versionCatalogPath, catalogPath] = positional
if (!versionCatalogPath || !catalogPath) {
    throw new Error(
        'Usage: node build-cloud-catalog.mjs <version-catalog.json> <catalog.json> [--base URL] [--assets-dir DIR] [--force]',
    )
}

const base = option('base', 'https://dl.camzy.tech').replace(/\/+$/, '')
const assetsDir = option('assets-dir', null)

const versionCatalog = JSON.parse(fs.readFileSync(versionCatalogPath, 'utf8'))
const version = versionCatalog.version
if (typeof version !== 'string' || !version) throw new Error('version catalog has no version')

const existing = fs.existsSync(catalogPath)
    ? JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
    : { schema: 1, generated_at: '', versions: [] }
if (existing.schema !== 1 || !Array.isArray(existing.versions)) {
    throw new Error('existing catalog.json is not a schema 1 catalog')
}

const already = existing.versions.find((entry) => entry?.version === version)
if (already && !flag('force')) {
    console.log(`version ${version} already present; pass --force to replace it`)
    process.exit(0)
}

async function readSignature(filename) {
    const sigName = `${filename}.sig`
    if (assetsDir) {
        const local = path.join(assetsDir, sigName)
        if (!fs.existsSync(local)) throw new Error(`missing signature file ${local}`)
        return fs.readFileSync(local, 'utf8').trim()
    }
    const response = await fetch(`${base}/dist/${version}/${encodeURIComponent(sigName)}`)
    if (!response.ok) throw new Error(`cannot fetch ${sigName}: HTTP ${response.status}`)
    return (await response.text()).trim()
}

const artifacts = []
const platforms = {}

for (const artifact of versionCatalog.artifacts) {
    const relativePath = `dist/${version}/${artifact.filename}`
    const entry = {
        kind: artifact.kind,
        variant: artifact.variant ?? null,
        platform: artifact.platform,
        architecture: artifact.architecture,
        relative_path: relativePath,
        download_url: `${base}/${relativePath}`,
        sha256: artifact.sha256 ?? null,
        size: artifact.size,
        signature: null,
    }

    const signatureName = artifact.signatureFilename ?? null
    if (signatureName) {
        entry.signature_name = signatureName
        entry.signature = await readSignature(artifact.filename)

        if (artifact.kind === 'updater') {
            const targets = artifact.targetPlatforms ?? []
            for (const target of targets) {
                platforms[target] = {
                    signature: entry.signature,
                    url: entry.download_url,
                    sha256: entry.sha256,
                    size: entry.size,
                }
            }
        }
    }

    artifacts.push(entry)
}

if (Object.keys(platforms).length === 0) {
    throw new Error(`version ${version} has no updater artifact, /latest would be empty`)
}

const entry = {
    version,
    channel: version.includes('-') ? 'beta' : 'release',
    pub_date: new Date().toISOString(),
    notes: option('notes', ''),
    force_update: flag('force-update'),
    platforms,
    artifacts,
}

const versions = [entry, ...existing.versions.filter((candidate) => candidate?.version !== version)].sort(
    (a, b) => Date.parse(b.pub_date || '') - Date.parse(a.pub_date || ''),
)

const catalog = {
    schema: 1,
    generated_at: new Date().toISOString(),
    versions,
}

fs.writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`)
console.log(
    `catalog updated: ${version} (${entry.channel}) platforms=${Object.keys(platforms).join(',')} artifacts=${artifacts.length}`,
)
