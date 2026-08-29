// 生成测试用"作业照片"PNG（模拟试卷布局，纯像素绘制）
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const W = 800, H = 1060

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1
  const len2 = dx * dx + dy * dy || 1
  let t = ((px - x1) * dx + (py - y1) * dy) / len2
  t = Math.min(1, Math.max(0, t))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

function makePage(seed) {
  const px = new Uint8Array(W * H * 3)
  const put = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const i = (y * W + x) * 3
    px[i] = r; px[i + 1] = g; px[i + 2] = b
  }
  // 白底
  for (let i = 0; i < W * H; i++) { px[i * 3] = 250; px[i * 3 + 1] = 250; px[i * 3 + 2] = 248 }
  // 顶部标题条
  for (let y = 24; y < 64; y++) for (let x = 24; x < W - 24; x++) put(x, y, 47, 84, 235)
  // "题号"方块与文本行（模拟题目与手写作答）
  let rng = seed * 9301 + 49297
  const rand = () => { rng = (rng * 9301 + 49297) % 233280; return rng / 233280 }
  const sections = [130, 360, 600, 830]
  sections.forEach((sy, si) => {
    // 题号圆圈
    for (let y = sy; y < sy + 34; y++) for (let x = 30; x < 64; x++) {
      if (Math.hypot(x - 47, y - sy + 17 - 17) < 17) put(x, y, 60, 60, 66)
    }
    // 题目行（打印体灰线）
    for (let ln = 0; ln < 2; ln++) {
      const y = sy + 12 + ln * 26
      for (let x = 80; x < 560 + rand() * 120; x++) {
        for (let t = 0; t < 3; t++) put(x, y + t, 70, 74, 84)
      }
    }
    // 手写作答（深蓝斜线与字符块）
    const ay = sy + 90
    for (let k = 0; k < 5 + Math.floor(rand() * 4); k++) {
      const bx = 90 + k * 62 + rand() * 14
      const bh = 26 + rand() * 16
      for (let t = 0; t < bh; t++) {
        put(bx + t * 0.6, ay - t, 25, 55, 170)
        put(bx + 8 + t * 0.4, ay - t + 6, 25, 55, 170)
      }
    }
  })
  // 页脚横线
  for (let x = 24; x < W - 24; x++) for (let t = 0; t < 2; t++) put(x, H - 40 + t, 200, 202, 210)
  return px
}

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
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function encodePng(rgb, w, h) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0
    Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))
  ])
}

const outDir = path.resolve(import.meta.dirname, '../test-assets')
fs.mkdirSync(outDir, { recursive: true })
for (const [name, seed] of [['张三_1.png', 1], ['张三_2.png', 2], ['李四_1.png', 3], ['试卷题目.png', 9]]) {
  fs.writeFileSync(path.join(outDir, name), encodePng(makePage(seed), W, H))
  console.log('生成', name)
}

// 智学网样例 CSV（成绩表）
const csv = [
  '姓名,总分,选择题,填空题,解答题,作文,评语',
  '张三,82,25,20,37,,基础扎实，注意审题',
  '李四,74,20,15,39,,计算能力需加强',
  '王五,91,30,25,36,,优秀',
  '赵六,63,15,10,38,,概念不清，需复习第一章'
].join('\r\n')
fs.writeFileSync(path.join(outDir, '智学网批改结果.csv'), Buffer.from(csv, 'utf-8'))
console.log('生成 智学网批改结果.csv')
