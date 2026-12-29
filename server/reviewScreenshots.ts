import { promisify } from 'node:util'
import * as zlib from 'node:zlib'
import type { ReviewInput, ReviewMark, ReviewScreenshot } from '../shared/review.js'
import { AppError } from './errors.js'
import { exists, readJson, writeJson } from './filesystem.js'

const inflate = promisify(zlib.inflate)
const prefix = 'data:image/png;base64,'
const maxImageBytes = 16 * 1024 * 1024
const maxEncodedBytes = 32 * 1024 * 1024

function invalid(message = '需要有效的 PNG 游戏截图'): never {
  throw new AppError(400, 'INVALID_SCREENSHOT', message)
}

// Accept non-interlaced 8-bit screenshots. Bound decoded memory before inflating any pixel data.
async function validateImage(image: string) {
  if (!image.startsWith(prefix)) invalid()
  const encoded = image.slice(prefix.length)
  if (encoded.length > Math.ceil(maxImageBytes / 3) * 4) {
    throw new AppError(413, 'SCREENSHOT_TOO_LARGE', '单张截图不能超过 16 MiB')
  }
  const png = Buffer.from(encoded, 'base64')
  if (png.length > maxImageBytes || png.toString('base64') !== encoded || png.length < 57
    || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    || png.readUInt32BE(8) !== 13 || png.toString('ascii', 12, 16) !== 'IHDR') invalid()
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20)
  const channels = [1, 0, 3, 0, 2, 0, 4][png[25]]
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16777216
    || !channels || png[24] !== 8 || png[26] || png[27] || png[28]) {
    invalid('仅支持非交错 8 位灰度、RGB 或 RGBA 截图，长宽各不超过 8192 且总像素不超过 16777216')
  }
  const parts: Buffer[] = []
  let ended = false
  for (let pos = 8; pos + 12 <= png.length;) {
    const size = png.readUInt32BE(pos)
    const end = pos + 8 + size
    if (end + 4 > png.length) invalid()
    // Node 22+ additionally exposes the PNG chunk checksum directly.
    if (zlib.crc32 && zlib.crc32(png.subarray(pos + 4, end)) !== png.readUInt32BE(end)) invalid()
    const type = png.toString('latin1', pos + 4, pos + 8)
    if (type === 'IDAT') parts.push(png.subarray(pos + 8, end))
    else if (type === 'IEND') {
      ended = size === 0 && end + 4 === png.length
      break
    } else if (pos !== 8 && !/^[a-z][a-zA-Z]{3}$/.test(type)) invalid()
    pos = end + 4
  }
  if (!ended || !parts.length) invalid()
  const rowBytes = width * channels + 1
  const expected = height * rowBytes
  const pixels = await inflate(Buffer.concat(parts), { maxOutputLength: expected }).catch(() => invalid())
  if (pixels.length !== expected) invalid()
  for (let row = 0; row < height; row++) if (pixels[row * rowBytes] > 4) invalid()
}

function parseMarks(input: ReviewInput, value: unknown): ReviewMark[] {
  if (!Array.isArray(value) || !value.length || value.length > input.items.length) invalid('请提供有效的标注列表')
  const texts = new Map(input.items.map(item => [item.id, item.text.replace(/^@@/, '')]))
  const seen = new Set<string>()
  return value.map(mark => {
    if (!mark || typeof mark !== 'object') invalid('标注格式无效')
    const { id, text, x, y, width, height } = mark
    if (!texts.has(id) || seen.has(id)) invalid('标注编号不存在或重复')
    if (typeof text !== 'string' || text.replace(/^@@/, '') !== texts.get(id)) invalid('标注文案与任务不一致，请核对编号和原文')
    if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0
      || width <= 0 || height <= 0 || x + width > 1 || y + height > 1) invalid('标注矩形必须位于截图内')
    seen.add(id)
    return { id, x, y, width, height }
  })
}

export async function readScreenshots(path: string): Promise<ReviewScreenshot[] | undefined> {
  if (!await exists(path)) return undefined
  const screenshots = await readJson<ReviewScreenshot[]>(path)
  return screenshots.map(({ image, marks }) => ({
    image, marks: marks.map(({ id, x, y, width, height }) => ({ id, x, y, width, height })),
  }))
}

// The store serializes updates. Keep images out of both immutable definitions and reply history.
export async function saveScreenshots(path: string, input: ReviewInput, frames: unknown[]) {
  if (!frames.length || frames.length > input.items.length) invalid('请提供截图及标注')
  const ids = new Set<string>()
  const screenshots = await readScreenshots(path) ?? []
  // Validate and merge every frame in memory, then publish the complete batch with a single rename.
  for (const frame of frames) {
    const { image, marks } = (frame ?? {}) as { image?: unknown, marks?: unknown }
    if (typeof image !== 'string') invalid()
    const incoming = parseMarks(input, marks)
    const replacing = new Set(incoming.map(mark => mark.id))
    for (const id of replacing) {
      if (ids.has(id)) invalid('同一批次的截图中条目编号重复')
      ids.add(id)
    }
    await validateImage(image)
    for (const shot of screenshots) shot.marks = shot.marks.filter(mark => !replacing.has(mark.id))
    const existing = screenshots.find(shot => shot.image === image)
    if (existing) existing.marks.push(...incoming)
    else screenshots.push({ image, marks: incoming })
  }
  const result = screenshots.filter(shot => shot.marks.length)
  if (result.reduce((sum, shot) => sum + shot.image.length, 0) > maxEncodedBytes) {
    throw new AppError(413, 'SCREENSHOT_TOO_LARGE', '本版任务的截图编码合计不能超过 32 MiB，请降低截图分辨率')
  }
  await writeJson(path, result)
  return [...ids]
}
