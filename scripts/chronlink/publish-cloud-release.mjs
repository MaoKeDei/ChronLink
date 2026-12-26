/**
 * Publish a release to the Camzy cloud (all free tiers).
 *
 *   GitHub Release assets (source of truth, sha256 from the API)
 *        → PUT https://dl.camzy.tech/_upload   (Worker → R2, free egress)
 *        → cloud/catalog.json                  (GitHub raw, read by update Worker)
 *
 * Usage:
 *   node scripts/chronlink/publish-cloud-release.mjs <update-server-catalog.json> <tag>
 *
 * Env:
 *   CLOUD_CDN_URL      default https://dl.camzy.tech
 *   CLOUD_UPLOAD_TOKEN Worker secret (must match wrangler secret UPLOAD_TOKEN)
 *   REQUIRE_UPLOAD     set to "1" in CI; when unset the script only writes the catalog
 */
import fs from 'node:fs'
import path from 'node:path'

const [catalogPath, tag] = process.argv.slice(2)
if (!catalogPath || !tag) {
    throw new Error('Usage: node publish-cloud-release.mjs <update-server-catalog.json> <tag>')
}

const cdn = (process.env.CLOUD_CDN_URL || 'https://dl.camzy.tech').replace(/\/+$/, '')
const uploadToken = process.env.CLOUD_UPLOAD_TOKEN
const requireUpload = process.env.REQUIRE_UPLOAD === '1'
const outPath = process.env.CLOUD_CATALOG_PATH || 'cloud/catalog.json'
const notesPath = process.env.CLOUD_NOTES_FILE || null
const forceUpdate = process.env.CLOUD_FORCE_UPDATE === '1'
const versionBase = process.env.CLOUD_VERSION_BASE || null

const versionCatalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
const version = versionCatalog.version
if (typeof version !== 'string' || !version) throw new Error('catalog has no version')
if (versionBase && versionBase !== version) {
    throw new Error(`tag ${tag} resolves to ${version}, not ${versionBase}`)
}

const files = versionCatalog.files ?? []
const byName = new Map(files.map((file) => [file.filename, file]))

// Cloudflare Worker 单请求体上限 100 MB（免费版），超过就跳过 R2，目录回落到 GitHub 直链。
const MAX_CLOUD_PAYLOAD = 100 * 1024 * 1024
const skipped = new Set()

async function upload(filename) {
    const asset = byName.get(filename)
    if (!asset) throw new Error(`asset missing from release catalog: ${filename}`)
    if (asset.size > MAX_CLOUD_PAYLOAD) {
        console.log(`skip upload ${filename}: ${asset.size} bytes exceeds Cloudflare 100 MB body limit, using GitHub link`)
        skipped.add(filename)
        return
    }
    if (!requireUpload) {
        console.log(`skip upload ${filename} (REQUIRE_UPLOAD unset)`)
        return
    }
    if (!uploadToken) throw new Error('CLOUD_UPLOAD_TOKEN is required when REQUIRE_UPLOAD=1')
    const response = await fetch(asset.downloadUrl, { redirect: 'follow' })
    if (!response.ok) throw new Error(`download ${filename} failed: HTTP ${response.status}`)
    // undici 在跟随 GitHub 302 后直接透传 response.body 会报
    // "expected non-null body source"，这里先落成 Buffer 再上传。
    const payload = Buffer.from(await response.arrayBuffer())
    if (payload.length !== asset.size)
        throw new Error(`download ${filename} size mismatch: ${payload.length} != ${asset.size}`)
    const put = await fetch(
        `${cdn}/_upload?key=${encodeURIComponent(`dist/${version}/${filename}`)}`,
        {
            method: 'PUT',
            headers: {
                'X-Upload-Token': uploadToken,
                'Content-Length': String(payload.length),
                'Content-Type': 'application/octet-stream',
            },
            body: payload,
            duplex: 'half',
        },
    )
    if (put.status !== 201)
        throw new Error(`upload ${filename} failed: ${put.status} ${await put.text()}`)
    // 201 只代表 Worker 接了请求，不代表对象真落进了桶。回读一次把
    // 「上传成功但下载 404」挡在发布这一步，而不是留到玩家更新时。
    const key = `dist/${version}/${filename}`
    const verify = await fetch(`${cdn}/${key}?verify=${Date.now()}`, {
        method: 'HEAD',
    })
    const remoteSize = Number(verify.headers.get('content-length') ?? 'NaN')
    if (!verify.ok || remoteSize !== payload.length)
        throw new Error(
            `upload ${filename} not readable after upload: HTTP ${verify.status}, size ${remoteSize} != ${payload.length}`,
        )
    console.log(`uploaded dist/${version}/${filename} (${asset.size} bytes)`)
}

async function readSignature(filename) {
    const sigName = `${filename}.sig`
    const sig = byName.get(sigName)
    if (!sig) throw new Error(`missing signature asset ${sigName}`)
    const response = await fetch(sig.downloadUrl, { redirect: 'follow' })
    if (!response.ok) throw new Error(`download ${sigName} failed: HTTP ${response.status}`)
    return (await response.text()).trim()
}

const artifacts = []
const platforms = {}

for (const artifact of versionCatalog.artifacts) {
    const relativePath = `dist/${version}/${artifact.filename}`
    const cloudUrl = `${cdn}/${relativePath}`
    // 体积超出云端上传上限被跳过时，主源必须回落 GitHub 直链，不能继续写云端地址，
    // 否则清单会指向一个对象根本不存在的 R2/镜像路径（404）。
    // 必须先上传再算清单地址：上传会因体积超限把文件记进 `skipped`，
    // 若先算地址，`skipped` 永远是空的，清单就会指向一个对象根本不存在的
    // R2/镜像路径（下载 404）。这正是 1.12.3/1.12.4 静默失败的成因。
    await upload(artifact.filename)
    const releaseUrl = skipped.has(artifact.filename)
        ? artifact.downloadUrl
        : cloudUrl
    const entry = {
        kind: artifact.kind,
        variant: artifact.variant ?? null,
        platform: artifact.platform,
        architecture: artifact.architecture,
        relative_path: relativePath,
        download_url: releaseUrl,
        sha256: artifact.sha256 ?? null,
        size: artifact.size,
        signature: null,
    }

    const signatureFilename = artifact.signatureFilename ?? null
    if (signatureFilename) {
        entry.signature = await readSignature(artifact.filename)
        if (artifact.kind === 'updater') {
            for (const target of artifact.targetPlatforms ?? []) {
                platforms[target] = {
                    signature: entry.signature,
                    url: releaseUrl,
                    sha256: entry.sha256,
                    size: entry.size,
                }
            }
        }
    }

    artifacts.push(entry)
}

if (Object.keys(platforms).length === 0)
    throw new Error(`release ${version} has no updater artifact; /latest would be empty`)

const existing = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, 'utf8'))
    : { schema: 1, generated_at: '', versions: [] }
if (existing.schema !== 1 || !Array.isArray(existing.versions))
    throw new Error(`${outPath} is not a schema 1 catalog`)

const notes = notesPath && fs.existsSync(notesPath) ? fs.readFileSync(notesPath, 'utf8') : ''

const entry = {
    version,
    channel: version.includes('-') ? 'beta' : 'release',
    pub_date: new Date().toISOString(),
    notes,
    force_update: forceUpdate,
    platforms,
    artifacts,
}

const versions = [
    entry,
    ...existing.versions.filter((candidate) => candidate?.version !== version),
].sort((a, b) => Date.parse(b.pub_date || '') - Date.parse(a.pub_date || ''))

fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(
    outPath,
    `${JSON.stringify({ schema: 1, generated_at: new Date().toISOString(), versions }, null, 2)}\n`,
)

console.log(
    `catalog ${outPath}: ${version} (${entry.channel}) platforms=${Object.keys(platforms).join(',')} artifacts=${artifacts.length}`,
)
