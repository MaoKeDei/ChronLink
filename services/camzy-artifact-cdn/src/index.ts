/**
 * Camzy artifact CDN — R2 backed distribution for update artifacts.
 *
 * The launcher's node probe requires byte ranges with an exact Content-Range,
 * so this worker must answer 206 correctly. Objects are stored with keys equal
 * to the catalog `relative_path` (for example `dist/1.11.2/ChronLink_x64.zip`).
 */

interface Env {
    RELEASES: R2Bucket
    PUBLIC_HOST?: string
    UPLOAD_TOKEN?: string
    /// Update metadata origin. Mirrored here because the EdgeOne edge node in
    /// front of user.camzy.tech is unreachable from some networks.
    UPDATE_ORIGIN?: string
}

/// The update worker (`camzy-update-server`) answers `/latest` and
/// `/api/versions`. Serving the manifest from user.camzy.tech directly is not
/// an option: Cloudflare-to-Serv00 requests are answered with the host's own
/// 403 page, which is what made this mirror useless in the field.
const DEFAULT_UPDATE_ORIGIN = 'https://chronlink-update.camzy.uno'

/** Same-origin mirror of the launcher metadata endpoints. */
async function proxyMetadata(request: Request, env: Env, url: URL): Promise<Response> {
    const origin = (env.UPDATE_ORIGIN ?? DEFAULT_UPDATE_ORIGIN).replace(/\/+$/, '')
    const suffix = url.pathname === '/api/versions' ? '/api/versions' : '/latest'
    const headers = new Headers()
    for (const name of ['accept', 'x-chronlink-channel', 'x-chronlink-platform', 'x-chronlink-version']) {
        const value = request.headers.get(name)
        if (value) headers.set(name, value)
    }
    let upstream: Response
    try {
        upstream = await fetch(`${origin}${suffix}${url.search}`, {
            method: request.method === 'HEAD' ? 'HEAD' : 'GET',
            headers,
            cf: { cacheTtl: 0 },
        })
    } catch {
        return new Response('metadata origin unreachable', { status: 502, headers: corsHeaders() })
    }
    const responseHeaders = new Headers(corsHeaders())
    responseHeaders.set('Content-Type', upstream.headers.get('content-type') ?? 'application/json')
    responseHeaders.set('Cache-Control', 'no-store')
    return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
    })
}

function corsHeaders(): Record<string, string> {
    return {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,HEAD,OPTIONS',
        'Access-Control-Allow-Headers': 'Range,If-None-Match,If-Range',
        'Access-Control-Expose-Headers':
            'Content-Length,Content-Range,Accept-Ranges,ETag,Last-Modified',
    }
}

function parseRange(header: string | null, size: number): { offset: number; length: number } | null {
    if (!header) return null
    const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
    if (!match) return null
    const [, rawStart, rawEnd] = match
    if (rawStart === '' && rawEnd === '') return null
    if (rawStart === '') {
        const suffix = Number(rawEnd)
        if (!Number.isFinite(suffix) || suffix <= 0) return null
        return { offset: Math.max(size - suffix, 0), length: Math.min(suffix, size) }
    }
    const start = Number(rawStart)
    const end = rawEnd === '' ? size - 1 : Number(rawEnd)
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= size || end < start) return null
    return { offset: start, length: Math.min(end, size - 1) - start + 1 }
}

function tokenMatches(candidate: string | null, expected: string): boolean {
    if (!candidate || candidate.length !== expected.length) return false
    let diff = 0
    for (let i = 0; i < expected.length; i += 1) diff |= candidate.charCodeAt(i) ^ expected.charCodeAt(i)
    return diff === 0
}

/** CI-only publishing endpoint: streams the request body straight into R2. */
async function upload(request: Request, env: Env, url: URL): Promise<Response> {
    if (request.method !== 'PUT') return new Response('method not allowed', { status: 405 })
    if (!env.UPLOAD_TOKEN) return new Response('upload disabled', { status: 404 })
    if (!tokenMatches(request.headers.get('x-upload-token'), env.UPLOAD_TOKEN))
        return new Response('unauthorized', { status: 401 })

    const key = decodeURIComponent(url.searchParams.get('key') ?? '')
    if (!/^(dist|tools)\/[0-9A-Za-z._-]+\/\S+$/.test(key) || key.includes('..'))
        return new Response('invalid key', { status: 400 })
    if (!request.body) return new Response('empty body', { status: 400 })

    const sizeHeader = request.headers.get('content-length')
    const size = sizeHeader ? Number(sizeHeader) : null
    if (size !== null && (!Number.isSafeInteger(size) || size <= 0))
        return new Response('invalid content-length', { status: 411 })

    await env.RELEASES.put(key, request.body, {
        httpMetadata: { contentType: 'application/octet-stream' },
        customMetadata: { uploaded_at: new Date().toISOString() },
    })
    return new Response(JSON.stringify({ key, size }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
    })
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url)

        if (url.pathname.startsWith('/_upload')) return upload(request, env, url)
        if (url.pathname === '/api/latest' || url.pathname === '/api/versions')
            return proxyMetadata(request, env, url)

        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() })
        if (request.method !== 'GET' && request.method !== 'HEAD')
            return new Response('method not allowed', { status: 405, headers: corsHeaders() })

        const key = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
        if (!key || key.includes('..')) return new Response('not found', { status: 404, headers: corsHeaders() })

        const head = await env.RELEASES.head(key)
        if (!head) return new Response('not found', { status: 404, headers: corsHeaders() })

        const size = head.size
        const base: Record<string, string> = {
            ...corsHeaders(),
            'Accept-Ranges': 'bytes',
            'Content-Type': 'application/octet-stream',
            ETag: head.httpEtag,
            'Last-Modified': head.uploaded.toUTCString(),
        }

        if (request.method === 'HEAD') return new Response(null, { status: 200, headers: base })

        const range = parseRange(request.headers.get('range'), size)
        if (!range) {
            const object = await env.RELEASES.get(key)
            if (!object) return new Response('not found', { status: 404, headers: corsHeaders() })
            return new Response(object.body, {
                status: 200,
                headers: { ...base, 'Content-Length': String(size) },
            })
        }

        const object = await env.RELEASES.get(key, { range: { offset: range.offset, length: range.length } })
        if (!object) return new Response('not found', { status: 404, headers: corsHeaders() })
        const end = range.offset + range.length - 1
        return new Response(object.body, {
            status: 206,
            headers: {
                ...base,
                'Content-Length': String(range.length),
                'Content-Range': `bytes ${range.offset}-${end}/${size}`,
            },
        })
    },
}
