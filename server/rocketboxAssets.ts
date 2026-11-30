import { createReadStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'

const ORIGIN = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/'
const TEXTURE_EDGE = 1024
const inflight = new Map<string, Promise<unknown>>()


/** The studio cache when this repo sits beside Microsoft-Rocketbox-UI, otherwise a local cache. */
export function rocketboxCacheRoot(): string {
  const sibling = path.resolve(process.cwd(), '..', 'Microsoft-Rocketbox-UI', '.cache', 'rocketbox')
  if (existsSync(sibling)) return sibling
  return path.resolve(process.cwd(), '.cache', 'rocketbox')
}

/** Serve a Rocketbox FBX or converted texture. False leaves the request for the site. */
export async function serveRocketbox(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = req.url ?? ''
  if (!url.startsWith('/rocketbox/') && !url.startsWith('/rocketbox-img/')) return false
  const root = rocketboxCacheRoot()
  try {
    if (url.startsWith('/rocketbox-img/')) {
      const rel = safePath(url.slice('/rocketbox-img/'.length))
      if (!rel?.endsWith('.tga.png')) return send(res, 404, 'Not a texture')
      const png = await cachedPng(root, rel.slice(0, -4))
      res.statusCode = 200
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=31536000')
      res.end(png)
      return true
    }
    const rel = safePath(url.slice('/rocketbox/'.length))
    if (!rel || (!rel.endsWith('.fbx') && !rel.endsWith('.png'))) return send(res, 404, 'Unsupported file')
    const file = await cachedRaw(root, rel)
    res.statusCode = 200
    res.setHeader('Content-Type', rel.endsWith('.png') ? 'image/png' : 'application/octet-stream')
    res.setHeader('Cache-Control', 'public, max-age=31536000')
    await pipeFile(res, file)
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Asset fetch failed'
    if (!res.headersSent) return send(res, 502, message)
    res.end()
    return true
  }
}

function safePath(urlPath: string): string | null {
  let raw = ''
  try {
    raw = decodeURIComponent(urlPath.split('?')[0] ?? '').replace(/^\/+/, '')
  } catch {
    return null
  }
  if (!raw || raw.includes('..') || raw.includes('\\')) return null
  if (!raw.startsWith('Assets/Avatars/') && !raw.startsWith('Assets/Animations/')) return null
  return raw
}

async function cachedRaw(root: string, rel: string): Promise<string> {
  const file = path.join(root, 'raw', rel)
  if (await exists(file)) return file
  const key = `raw:${rel}`
  const pending = inflight.get(key) ?? fetchRemote(rel).then(async (buf) => {
    await writeAtomic(file, buf)
    return file
  })
  inflight.set(key, pending)
  try {
    return (await pending) as string
  } finally {
    inflight.delete(key)
  }
}

async function cachedPng(root: string, tgaRel: string): Promise<Buffer> {
  const file = path.join(root, `png${TEXTURE_EDGE}`, `${tgaRel}.png`)
  if (await exists(file)) return readFile(file)
  const key = `png:${tgaRel}`
  const pending = inflight.get(key) ?? (async () => {
    const raw = await fetchRemote(tgaRel)
    const { tgaToPng } = await import('./tga.mjs')
    const png = await tgaToPng(raw, TEXTURE_EDGE)
    await writeAtomic(file, png)
    return png
  })()
  inflight.set(key, pending)
  try {
    return (await pending) as Buffer
  } finally {
    inflight.delete(key)
  }
}

async function fetchRemote(rel: string): Promise<Buffer> {
  const remote = ORIGIN + rel.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(remote, {
    headers: { 'User-Agent': 'burbank-walkabout' },
    signal: AbortSignal.timeout(180000),
    redirect: 'follow',
  })
  if (!response.ok) throw new Error(`GitHub returned ${response.status} for ${rel}`)
  return Buffer.from(await response.arrayBuffer())
}

async function writeAtomic(file: string, data: Buffer): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.part`
  await writeFile(temp, data)
  await rename(temp, file)
}

async function exists(file: string): Promise<boolean> {
  try {
    const info = await stat(file)
    return info.isFile() && info.size > 0
  } catch {
    return false
  }
}

function pipeFile(res: ServerResponse, file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const stream = createReadStream(file)
    stream.on('error', reject)
    stream.on('end', () => resolve())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  })
}

function send(res: ServerResponse, status: number, message: string): true {
  res.statusCode = status
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.end(message)
  return true
}
