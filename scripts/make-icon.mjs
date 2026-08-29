// 生成应用图标：纯 JS 绘制 256x256 PNG（渐变圆角方块 + 白色对勾 + 红笔点缀），转 ico
// 运行：node scripts/make-icon.mjs
import zlib from 'node:zlib'
import fs from 'node:fs'
import path from 'node:path'

const SIZE = 256

// ---------- 图像生成 ----------
function clamp01(v) { return Math.min(1, Math.max(0, v)) }
function smooth(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}
function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1
  const len2 = dx * dx + dy * dy || 1
  let t = ((px - x1) * dx + (py - y1) * dy) / len2
  t = clamp01(t)
  const cx = x1 + t * dx, cy = y1 + t * dy
  return Math.hypot(px - cx, py - cy)
}

const pixels = new Uint8Array(SIZE * SIZE * 4)
const R = 52 // 圆角半径

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const idx = (y * SIZE + x) * 4
    // 圆角方块 mask
    const rx = Math.max(R - x, 0, x - (SIZE - 1 - R))
    const ry = Math.max(R - y, 0, y - (SIZE - 1 - R))
    const cornerDist = Math.hypot(rx, ry)
    const alpha = 1 - smooth(R - 1.2, R + 0.4, cornerDist)
    if (alpha <= 0) { pixels[idx + 3] = 0; continue }

    // 渐变背景 135°: #2F54EB -> #6A8BFF
    const t = clamp01((x + y) / (SIZE * 2))
    let r = Math.round(0x2f + (0x6a - 0x2f) * t)
    let g = Math.round(0x54 + (0x8b - 0x54) * t)
    let b = Math.round(0xeb + (0xff - 0xeb) * t)

    // 白色对勾（手绘感：两段线，略带弧度采样）
    const cx = SIZE * 0.5, cy = SIZE * 0.52
    const s = SIZE / 256
    const p1x = cx - 42 * s, p1y = cy + 6 * s
    const p2x = cx - 10 * s, p2y = cy + 34 * s
    const p3x = cx + 46 * s, p3y = cy - 30 * s
    const midx = (p1x + p2x) / 2 + 3 * s, midy = (p1y + p2y) / 2 + 2 * s
    const mid2x = (p2x + p3x) / 2 + 2 * s, mid2y = (p2y + p3y) / 2 - 3 * s
    const d1 = Math.min(distToSeg(x, y, p1x, p1y, midx, midy), distToSeg(x, y, midx, midy, p2x, p2y))
    const d2 = Math.min(distToSeg(x, y, p2x, p2y, mid2x, mid2y), distToSeg(x, y, mid2x, mid2y, p3x, p3y))
    const d = Math.min(d1, d2)
    const w = 11 * s
    const checkA = 1 - smooth(w - 1.4, w + 0.6, d)
    if (checkA > 0) {
      r = Math.round(r * (1 - checkA) + 255 * checkA)
      g = Math.round(g * (1 - checkA) + 255 * checkA)
      b = Math.round(b * (1 - checkA) + 255 * checkA)
    }

    // 右下角红笔点（呼应红笔批改）
    const dotCx = SIZE * 0.815, dotCy = SIZE * 0.815, dotR = 15 * s
    const dd = Math.hypot(x - dotCx, y - dotCy)
    const dotA = 1 - smooth(dotR - 1.2, dotR + 0.5, dd)
    if (dotA > 0) {
      r = Math.round(r * (1 - dotA) + 0xe0 * dotA)
      g = Math.round(g * (1 - dotA) + 0x2b * dotA)
      b = Math.round(b * (1 - dotA) + 0x2b * dotA)
    }

    pixels[idx] = r; pixels[idx + 1] = g; pixels[idx + 2] = b
    pixels[idx + 3] = Math.round(alpha * 255)
  }
}

// ---------- PNG 编码 ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePng(rgba, w, h) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8  // bit depth
  ihdr[9] = 6  // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0 // filter none
    Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const png = encodePng(pixels, SIZE, SIZE)
const buildDir = path.resolve(import.meta.dirname, '../build')
fs.mkdirSync(buildDir, { recursive: true })
fs.writeFileSync(path.join(buildDir, 'icon.png'), png)

// ---------- ICO 容器（内嵌单张 PNG）----------
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
const entry = Buffer.alloc(16)
entry[0] = 0 // 256px
entry[1] = 0
entry[2] = 0; entry[3] = 0
entry[4] = 1; entry[5] = 0 // planes
entry[6] = 32; entry[7] = 0 // bpp
entry.writeUInt32LE(png.length, 8)
entry.writeUInt32LE(22, 12) // offset
const ico = Buffer.concat([header, entry, png])
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico)
console.log('icon 生成完成：build/icon.ico (' + png.length + ' bytes png)')
