// 文件预处理：读取为 base64、图片压缩、PDF 逐页转图、类型识别
import * as pdfjsLib from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = PdfWorker

export const KIND_MAP = {
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', bmp: 'image', gif: 'image',
  pdf: 'pdf', docx: 'docx', txt: 'txt', md: 'txt', xlsx: 'table', csv: 'table'
}

export function extOf(name) {
  return (name.split('.').pop() || '').toLowerCase()
}

export function kindOf(name) {
  return KIND_MAP[extOf(name)] || null
}

export function isSupported(name) {
  return !!kindOf(name)
}

export function fileToBufB64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const ab = reader.result
      const bytes = new Uint8Array(ab)
      let bin = ''
      const chunk = 0x8000
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
      }
      resolve(btoa(bin))
    }
    reader.onerror = () => reject(new Error('读取文件失败：' + file.name))
    reader.readAsArrayBuffer(file)
  })
}

// 图片压缩：最长边 ≤ maxSide，转 JPEG
export function compressImage(fileOrBlob, maxSide = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob)
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
        const w = Math.max(1, Math.round(img.naturalWidth * scale))
        const h = Math.max(1, Math.round(img.naturalHeight * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        resolve({ dataUrl, width: w, height: h })
      } catch (e) {
        reject(e)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片解码失败')) }
    img.src = url
  })
}

// PDF 每页渲染为 JPEG dataURL
export async function renderPdfPages(fileOrBlob, maxSide = 1700) {
  const buf = await fileOrBlob.arrayBuffer()
  const doc = await pdfjsLib.getDocument({ data: buf }).promise
  const pages = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const vp0 = page.getViewport({ scale: 1 })
    const scale = Math.min(3, Math.max(1, maxSide / Math.max(vp0.width, vp0.height)))
    const viewport = page.getViewport({ scale: scale * 1.6 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    pages.push(canvas.toDataURL('image/jpeg', 0.82))
  }
  return pages
}

// 缩略图（UI 展示用）
export async function makeThumb(fileOrBlob) {
  const kind = fileOrBlob instanceof File ? kindOf(fileOrBlob.name) : 'image'
  if (kind === 'image') {
    const { dataUrl } = await compressImage(fileOrBlob, 320, 0.7)
    return dataUrl
  }
  if (kind === 'pdf') {
    const pages = await renderPdfPages(fileOrBlob, 320)
    return pages[0] || null
  }
  return null
}

export function fmtSize(n) {
  if (n == null) return ''
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 / 1024).toFixed(1) + ' MB'
}

export const KIND_ICON = { image: '🖼️', pdf: '📕', docx: '📄', txt: '📃', table: '📊' }
