import { supportedImageFormat } from './image-format.js'
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { validBackgroundRegion } from '../shared/background-region.js'
import { body, json, isBase64, isThemeRequestAdmitted, createRevisionStreams } from './api.js'
import { fault } from './emblems.js'

export const BACKGROUND_API = '/prts-theme-api/backgrounds'
const BACKGROUND_SLOTS = ['full', 'sidebar', 'conversation']
// Only the still, metadata-free WebP layouts emitted by our encoder can be
// stored directly. Other inputs go through auto-orientation and transcoding.
function isPlainWebp(bytes, meta) {
  if (meta.format !== 'webp' || meta.width > 3840 || meta.height > 2160 || meta.pages > 1) return false
  if (bytes.length < 20 || bytes.readUInt32LE(4) + 8 !== bytes.length) return false
  const chunks = meta.hasAlpha ? ['VP8X', 'ALPH', 'VP8 '] : ['VP8 ']
  let offset = 12
  for (const type of chunks) {
    if (offset + 8 > bytes.length || bytes.toString('latin1', offset, offset + 4) !== type) return false
    const length = bytes.readUInt32LE(offset + 4)
    offset += 8
    if (!length || offset + length > bytes.length) return false
    if (type === 'VP8X' && (length !== 10 || bytes.readUInt32LE(offset) !== 0x10)) return false
    offset += length
    if (length % 2 && bytes[offset++] !== 0) return false
  }
  return offset === bytes.length
}

export async function prepareBackgroundImage(bytes) {
  try {
    const input = sharp(bytes, { limitInputPixels: 40000000, animated: false })
    const metadata = await input.metadata()
    if (!supportedImageFormat(metadata)) throw Error('format')
    if (isPlainWebp(bytes, metadata)) {
      // Metadata alone does not prove the compressed pixel data is readable.
      const { info } = await input.raw().toBuffer({ resolveWithObject: true })
      return { data: bytes, info: { width: info.width, height: info.height, format: 'webp', size: bytes.length } }
    }
    return await input.rotate().resize({ width: 3840, height: 2160, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 }).toBuffer({ resolveWithObject: true })
  } catch { throw fault(400, '无法读取图片，请使用 PNG、JPEG、WebP 或 AVIF（最多 4000 万像素）') }
}
export async function createBackgroundService(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const configurationPath = join(directory, 'configuration.json')
  let state = { revision: 0, full: null, sidebar: null, conversation: null }
  try { state = JSON.parse(await readFile(configurationPath, 'utf8')) } catch (error) { if (error.code !== 'ENOENT') throw error }
  let queue = Promise.resolve()
  const listeners = new Set()
  const snapshot = () => structuredClone(state)
  return {
    snapshot,
    get revision() { return state.revision },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    async image(id) {
      if (!BACKGROUND_SLOTS.some(slot => state[slot]?.id === id)) throw fault(404, '背景不存在')
      return readFile(join(directory, id + '.webp'))
    },
    save(data, signal) {
      const task = queue.then(async () => {
        signal?.throwIfAborted()
        if (!BACKGROUND_SLOTS.includes(data?.slot)) throw fault(400, '背景区域无效')
        if (data.revision !== state.revision) throw fault(409, '背景已在其他页面更新，请重新操作')
        const regionOnly = Object.hasOwn(data, 'region') && !Object.hasOwn(data, 'image')
        if (Object.hasOwn(data, 'region') && !validBackgroundRegion(data.region)) throw fault(400, '背景保护区域无效')
        if (regionOnly && !state[data.slot]) throw fault(400, '请先上传背景图片')
        let entry = regionOnly ? { ...state[data.slot], region: data.region } : null, output
        if (!regionOnly && data.image !== null) {
          if (!isBase64(data.image) || data.image.length > 14 * 1024 * 1024) throw fault(400, '请上传不超过 10 MB 的图片')
          const bytes = Buffer.from(data.image, 'base64')
          if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw fault(400, '请上传不超过 10 MB 的图片')
          const result=await prepareBackgroundImage(bytes)
          output=result.data
          entry={id:randomUUID(),width:result.info.width,height:result.info.height,region:data.region ?? null}
        }
        signal?.throwIfAborted()
        const next = { ...state, revision: state.revision + 1, [data.slot]: entry }
        const temporary = configurationPath + '.' + randomUUID() + '.tmp'
        try {
          if (output) await writeFile(join(directory, entry.id + '.webp'), output, { mode: 0o600 })
          await writeFile(temporary, JSON.stringify(next), { mode: 0o600 })
          signal?.throwIfAborted()
          await rename(temporary, configurationPath)
        } catch (error) {
          if (output) await rm(join(directory, entry.id + '.webp'), { force: true }).catch(() => {})
          throw error
        } finally { await rm(temporary, { force: true }).catch(() => {}) }
        const previous = state[data.slot]
        state = next
        if (previous && previous.id !== entry?.id) await rm(join(directory, previous.id + '.webp'), { force: true }).catch(() => {})
        for (const listener of listeners) { try { listener(state.revision) } catch {} }
        return snapshot()
      })
      queue = task.catch(() => {})
      return task
    },
    async dispose() { listeners.clear(); await queue },
  }
}

export function registerBackgroundApi(ctx, service) {
  const connection = ctx.connection
  let disposed = false
  const streams = createRevisionStreams({ revision: service })
  const unregister = ctx.webServer.register({ kind: 'prefix', path: BACKGROUND_API, auth: 'required', handler: async (req, res, peer) => {
    try {
      if (disposed) throw fault(503, '主题服务正在重新加载')
      if (!isThemeRequestAdmitted(connection, req, peer)) throw fault(401, '请先登录 DSH')
      const path = new URL(req.url, 'http://localhost').pathname.slice(BACKGROUND_API.length)
      if (req.method === 'GET' && path === '/events') return streams.open(res, peer?.signal)
      if (req.method === 'GET' && path === '/session-sand.png') {
        const bytes = await readFile(new URL('../../lib/session-sand.png', import.meta.url))
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=3600' })
        res.end(bytes)
        return
      }
      if (req.method === 'GET' && /^\/image\/[a-f0-9-]{36}$/.test(path)) {
        const bytes = await service.image(path.slice(7))
        res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' }); res.end(bytes); return
      }
      if (path !== '/configuration') throw fault(404, '接口不存在')
      if (req.method === 'GET') { json(res, 200, service.snapshot()); return }
      if (req.method !== 'POST') throw fault(405, '请求方法不支持')
      if (req.headers['x-prts-request'] !== '1') throw fault(403, '缺少请求标识')
      json(res, 200, await service.save(await body(req)))
    } catch (error) { if (!res.headersSent) json(res, error.status || 500, { error: error.message }); else res.end() }
  } })
  return () => { disposed = true; unregister(); streams.dispose() }
}
