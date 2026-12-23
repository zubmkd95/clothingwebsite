// Optional same-origin host for the story and the virtual fitting room. Node 22+.
import { createServer } from 'node:http'
import { createReadStream, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(import.meta.url)
const types = { '.html':'text/html; charset=utf-8', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.webp':'image/webp', '.png':'image/png', '.mp4':'video/mp4', '.vtt':'text/vtt; charset=utf-8' }
const media = /^media\/[a-z0-9_-]+\.(?:webp|jpg|jpeg|png|mp4|vtt)$/i
const photoLimit = 4 * 1024 * 1024
const jsonLimit = Math.ceil(photoLimit / 3) * 4 + 1024
const jpegPrefix = 'data:image/jpeg;base64,'
const busy = 'The fitting room is busy. Please try again later.'

class Problem extends Error {
  constructor(status, message) { super(message); this.status = status }
}
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

// Keep source, secrets, symlink escapes, hidden files and arbitrary extensions private.
function asset(dist, name) {
  const file = realpathSync(join(dist, name))
  const expected = name.startsWith('media/') ? join(dist, 'media') : dist
  if (dirname(file) !== expected || file !== join(dist, name)) throw new Error('Unexpected media path')
  const stat = statSync(file)
  if (!stat.isFile()) throw new Error('Missing file')
  return { file, size: stat.size, type: types[extname(name).toLowerCase()] }
}
async function serve(dist, route, req, res) {
  if (!['GET','HEAD'].includes(req.method)) throw new Problem(405, 'Method not allowed.')
  if (route === '/try-on' || route === '/try-on.html') {
    res.writeHead(302, { Location:'/#try-on' })
    return res.end()
  }
  const name = route === '/' ? 'index.html' : route.slice(1)
  if (name !== 'index.html' && !media.test(name)) throw new Problem(404, 'Page not found.')
  let item
  try { item = asset(dist, name) } catch { throw new Problem(404, 'Page not found.') }
  const { file, size, type } = item
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' }
  let start = 0, end = size - 1
  const range = req.headers.range
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (m && (m[1] || m[2])) {
      start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
      if (m[1] && m[2]) end = Math.min(end, Number(m[2]))
    } else start = size
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size })
      return res.end()
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
  }
  headers['Content-Length'] = end - start + 1
  res.writeHead(range ? 206 : 200, headers)
  if (req.method === 'HEAD' || !size) return res.end()
  await pipeline(createReadStream(file, {start, end}), res)
}

function catalog(root, dist) {
  const items = new Map()
  for (const { id, image, category = 'auto' } of JSON.parse(readFileSync(join(root, 'collection.json'), 'utf8'))) {
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,60}$/.test(id) || items.has(id) || typeof image !== 'string' || !media.test(image) ||
        !['tops','bottoms','one-pieces','auto'].includes(category)) throw new Error('Check collection.json')
    const { file, size, type } = asset(dist, image)
    if (!type.startsWith('image/') || !size || size > photoLimit) throw new Error('Check garment image size and type')
    items.set(id, { category, garment_image: 'data:' + type + ';base64,' + readFileSync(file, 'base64') })
  }
  return items
}

// The browser re-encodes a bounded JPEG. Reject paths, remote URLs, non-images and oversized data.
function isPhoto(uri) {
  if (typeof uri !== 'string' || !uri.startsWith(jpegPrefix) || uri.length > jsonLimit) return false
  const b64 = uri.slice(jpegPrefix.length)
  const bytes = Buffer.from(b64, 'base64')
  if (bytes.length < 12 || bytes.length > photoLimit || bytes.toString('base64') !== b64 ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false
  // Check dimensions before passing any data to the provider.
  for (let i = 2; i + 9 < bytes.length && bytes[i] === 0xff;) {
    const marker = bytes[i + 1], len = bytes.readUInt16BE(i + 2)
    if (marker === 0xda || len < 2 || i + 2 + len > bytes.length) return false
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      const h = bytes.readUInt16BE(i + 5), w = bytes.readUInt16BE(i + 7)
      return len >= 8 && w > 0 && h > 0 && w <= 4096 && h <= 4096
    }
    i += len + 2
  }
  return false
}
async function submission(req, items) {
  if (req.headers['content-encoding'] || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || '')) {
    throw new Problem(415, 'Please use the fitting room to send a photo.')
  }
  const tooBig = new Problem(413, 'Please choose a smaller photo.')
  if (Number(req.headers['content-length']) > jsonLimit) throw tooBig
  let length = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn:false })) {
    if ((length += chunk.length) > jsonLimit) throw tooBig
    chunks.push(chunk)
  }
  let data
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new Problem(400, 'The photo could not be read.') }
  if (data?.consent !== true) throw new Problem(400, 'Please confirm permission to process your photo.')
  const item = items.get(data.garment)
  if (!item) throw new Problem(400, 'Choose a piece from this collection.')
  if (!isPhoto(data.photo)) throw new Problem(400, 'Please select a valid JPEG photo up to 4 MB.')
  return { model_image:data.photo, ...item }
}

async function predict(inputs, key, signal, request, pollMs) {
  async function call(path, body) {
    const response = await request('https://api.fashn.ai/v1/' + path, {
      method: body ? 'POST' : 'GET', signal, redirect:'error',
      headers: { 'Authorization':'Bearer ' + key, ...(body && { 'Content-Type':'application/json' }) },
      body: body && JSON.stringify(body)
    })
    if (!response.ok) {
      await response.body?.cancel()
      if (response.status === 429) throw new Problem(503, busy)
      throw new Error('Service unavailable')
    }
    const chunks = []
    let length = 0
    for await (const chunk of response.body) {
      if ((length += chunk.length) > jsonLimit) throw new Error('Unexpected response size')
      chunks.push(chunk)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  }
  // One billable submission per explicit click. Never automatically resubmit a job.
  const job = await call('run', { model_name:'tryon-v1.6', inputs:{
    ...inputs, moderation_level:'conservative', mode:'balanced', garment_photo_type:'auto',
    num_samples:1, output_format:'jpeg', return_base64:true
  } })
  if (job?.error || typeof job?.id !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(job.id)) throw new Error('No job')
  while (!signal.aborted) {
    await sleep(pollMs, undefined, { signal })
    const result = await call('status/' + job.id)
    if (result.id !== job.id) throw new Error('Mismatched job')
    if (result.status === 'completed' && isPhoto(result.output?.[0])) return result.output[0]
    if (result.status === 'failed' && ['PoseError','ImageLoadError','InputValidationError','ContentModerationError'].includes(result.error?.name)) {
      throw new Problem(422, 'Try a different, well-lit photo with your full outfit in view.')
    }
    if (!['starting','in_queue','processing'].includes(result.status)) throw new Error('Generation failed')
  }
  throw signal.reason
}

// Only trust the configured public origin or a local loopback host during development.
function originFor(req, origin) {
  if (origin) return origin
  const host = req.headers.host || ''
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) ? 'http://' + host : ''
}
export function createSite({ root = dirname(here), env = process.env, request = fetch, pollMs = 1750, timeoutMs = 50_000 } = {}) {
  const dist = realpathSync(join(root, 'dist'))
  const key = env.FASHN_API_KEY?.trim()
  const active = env.TRYON_ENABLED === 'true' && Boolean(key)
  const items = active ? catalog(root, dist) : new Map()
  const origin = env.PUBLIC_ORIGIN?.trim().replace(/\/$/, '')
  if (origin && (!origin.startsWith('https://') || new URL(origin).origin !== origin)) {
    throw new Error('Set PUBLIC_ORIGIN to the HTTPS site origin without a path')
  }
  const maxDaily = Number(env.TRYON_DAILY_LIMIT ?? 30)
  if (!Number.isSafeInteger(maxDaily) || maxDaily < 0) throw new Error('Invalid TRYON_DAILY_LIMIT')
  const enabled = active && maxDaily > 0 && items.size > 0
  // In-memory limits apply to this process. Enforce shared limits at the edge when scaling.
  let pending = 0, day = 0, used = 0
  const recent = new Map()
  function reserve(address) {
    const now = Date.now(), today = Math.floor(now / 86400000)
    if (day !== today) { day = today; used = 0 }
    for (const [ip, entry] of recent) if (entry.end <= now) recent.delete(ip)
    const entry = recent.get(address) || { end:now + 10 * 60_000, count:0 }
    if (used >= maxDaily || entry.count >= 4) throw new Problem(429, 'The try-on limit has been reached. Please return later.')
    entry.count++
    recent.set(address, entry)
    used++
  }
  return createServer({ headersTimeout:10_000, requestTimeout:20_000, connectionsCheckingInterval:5000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const path = req.url.split('?')[0]
    try {
      if (path !== '/api/try-on') return await serve(dist, path, req, res)
      const allowed = originFor(req, origin)
      if (req.method === 'GET') return json(res, 200, { enabled:enabled && Boolean(allowed) })
      if (req.method !== 'POST') throw new Problem(405, 'Method not allowed.')
      if (!enabled) throw new Problem(503, 'Virtual try-on is currently off.')
      if (!allowed || req.headers.origin !== allowed || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
        throw new Problem(403, 'Use the fitting room on this site.')
      }
      if (pending >= 2) throw new Problem(429, busy)
      pending++
      const disconnected = new AbortController()
      res.once('close', () => disconnected.abort())
      const timeout = AbortSignal.timeout(timeoutMs)
      const signal = AbortSignal.any([timeout, disconnected.signal])
      try {
        const inputs = await submission(req, items)
        signal.throwIfAborted()
        reserve(req.socket.remoteAddress)
        const image = await predict(inputs, key, signal, request, pollMs)
        json(res, 200, { image })
      } catch (err) {
        if (timeout.aborted) throw new Problem(504, 'This preview took too long. Please try again later.')
        throw err
      } finally { pending-- }
    } catch (err) {
      if (res.destroyed || res.headersSent) return
      if (!req.complete) {
        // Drain small rejected submissions so the browser can receive the actual error response.
        if (Number(req.headers['content-length']) <= 2 * jsonLimit) req.resume()
        else res.setHeader('Connection', 'close')
      }
      if (err instanceof Problem) json(res, err.status, { error:err.message })
      else json(res, 502, { error:'The preview is unavailable. Please try again later.' })
    }
  })
}
if (process.argv[1] && resolve(process.argv[1]) === here) {
  const port = Number(process.env.PORT || 3000)
  createSite().listen(port, process.env.HOST || '127.0.0.1', () => console.log('Site listening on port ' + port))
}
