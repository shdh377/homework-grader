// 批改痕迹绘制引擎：把 AI 返回的归一化批注(0-1000)用红笔风格画到原卷图片上
// 不依赖任何生图模型，纯本地 Canvas 绘制

export const MARK_LABELS = {
  check: '对勾', cross: '叉', circle: '圈错误', underline: '下划线', text: '文字批注'
}

const RED = '#e02b2b'

/**
 * 在 canvas 上绘制批注
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w 图片宽(px)
 * @param {number} h 图片高(px)
 * @param {Array} annotations [{type,x,y,w,h,text,questionNo}]
 * @param {object} opts { scores: {总得分, 总满分} }
 */
export function drawAnnotations(ctx, w, h, annotations, opts = {}) {
  const s = w / 1000 // 千分比 → 像素
  ctx.save()
  ctx.strokeStyle = RED
  ctx.fillStyle = RED
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (const a of annotations || []) {
    const x = a.x * s, y = a.y * s, ww = Math.max((a.w || 40) * s, 8), hh = Math.max((a.h || 40) * s, 8)
    ctx.lineWidth = Math.max(2.2, w * 0.0038)
    switch (a.type) {
      case 'check': drawCheck(ctx, x, y, ww, hh); break
      case 'cross': drawCross(ctx, x, y, ww, hh); break
      case 'circle': drawCircle(ctx, x, y, ww, hh, a.text, h); break
      case 'underline': drawUnderline(ctx, x, y, ww, hh); break
      case 'text': drawText(ctx, x, y, a.text || '订正', h); break
    }
  }

  if (opts.score != null) drawScoreBox(ctx, w, h, opts.score, opts.maxScore)
  ctx.restore()
}

// 手绘感对勾（两笔，略带弧度）
function drawCheck(ctx, x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2
  const r = Math.min(w, h) / 2
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.9, cy + r * 0.05)
  ctx.quadraticCurveTo(cx - r * 0.35, cy + r * 0.55, cx - r * 0.1, cy + r * 0.75)
  ctx.quadraticCurveTo(cx + r * 0.15, cy + r * 0.2, cx + r * 0.95, cy - r * 0.7)
  ctx.stroke()
}

// 手绘感叉
function drawCross(ctx, x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2
  const r = Math.min(w, h) / 2 * 0.8
  ctx.beginPath()
  ctx.moveTo(cx - r, cy - r)
  ctx.quadraticCurveTo(cx, cy + r * 0.15, cx + r, cy + r)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx + r, cy - r)
  ctx.quadraticCurveTo(cx, cy - r * 0.15, cx - r, cy + r)
  ctx.stroke()
}

// 椭圆圈出 + 可选短语
function drawCircle(ctx, x, y, w, h, text, imgH) {
  ctx.beginPath()
  ctx.ellipse(x + w / 2, y + h / 2, w / 2 + 3, h / 2 + 3, 0.12, 0, Math.PI * 2)
  ctx.stroke()
  if (text) drawText(ctx, x + w + 6, y - 4, text, imgH)
}

// 波浪下划线
function drawUnderline(ctx, x, y, w, h) {
  const yy = y + h / 2
  ctx.beginPath()
  ctx.moveTo(x, yy)
  const seg = Math.max(w / 6, 8)
  for (let px = x; px < x + w; px += seg) {
    ctx.quadraticCurveTo(px + seg / 2, yy + (Math.floor(px / seg) % 2 ? 4 : -4), Math.min(px + seg, x + w), yy)
  }
  ctx.stroke()
}

// 红笔文字（楷体，老师批语感）
function drawText(ctx, x, y, text, imgH) {
  const size = Math.max(14, imgH * 0.022)
  ctx.font = `bold ${size}px KaiTi, STKaiti, "Microsoft YaHei", serif`
  ctx.save()
  ctx.translate(x, y + size)
  ctx.rotate(-0.03)
  ctx.fillText(text, 0, 0)
  // 下面加一条小横线，更像老师批注
  const tw = ctx.measureText(text).width
  ctx.beginPath()
  ctx.moveTo(2, 4)
  ctx.lineTo(tw * 0.9, 4)
  ctx.lineWidth = Math.max(1.2, size * 0.09)
  ctx.stroke()
  ctx.restore()
}

// 右上角得分框
function drawScoreBox(ctx, w, h, score, maxScore) {
  const label = maxScore != null ? `得分：${score}/${maxScore}` : `得分：${score}`
  const size = Math.max(16, h * 0.028)
  ctx.font = `bold ${size}px "Microsoft YaHei", sans-serif`
  const tw = ctx.measureText(label).width
  const padX = size * 0.7, padY = size * 0.45
  const bw = tw + padX * 2, bh = size + padY * 2
  const bx = w - bw - Math.max(10, w * 0.02), by = Math.max(10, h * 0.015)

  ctx.save()
  ctx.lineWidth = Math.max(2.4, h * 0.004)
  roundRect(ctx, bx, by, bw, bh, 8)
  ctx.fillStyle = 'rgba(255, 245, 245, 0.92)'
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = RED
  ctx.textBaseline = 'middle'
  ctx.fillText(label, bx + padX, by + bh / 2 + 1)
  ctx.restore()
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/**
 * 烘焙：原图 + 批注 → PNG dataURL
 * @param {string} imgUrl 原图 dataURL 或 res:// 地址
 * @param {Array} annotations 批注
 * @param {object} scoreOpts {score, maxScore}
 * @returns {Promise<{dataUrl, width, height}>}
 */
export function bakeAnnotatedImage(imgUrl, annotations, scoreOpts = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      drawAnnotations(ctx, canvas.width, canvas.height, annotations, scoreOpts)
      resolve({ dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height })
    }
    img.onerror = () => reject(new Error('图片加载失败：' + imgUrl))
    img.src = imgUrl
  })
}
