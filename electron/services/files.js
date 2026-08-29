// 文件导入管线：保存原始文件、识别类型、提取文本（docx/xlsx/csv/txt）
const fsp = require('node:fs/promises')
const path = require('node:path')
const { readTask, writeTask, taskDir, uid } = require('./storage')

const KIND_MAP = {
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', bmp: 'image', gif: 'image',
  pdf: 'pdf',
  docx: 'docx',
  txt: 'txt', md: 'txt',
  xlsx: 'table', csv: 'table'
}

function detectKind(name) {
  const ext = path.extname(name).toLowerCase().replace('.', '')
  return KIND_MAP[ext] || null
}

function textToTableMarkdown(rows) {
  // rows: string[][]
  if (!rows.length) return ''
  const esc = s => String(s ?? '').replace(/\|/g, '｜').replace(/\n/g, ' ')
  const head = `| ${rows[0].map(esc).join(' | ')} |`
  const sep = `| ${rows[0].map(() => '---').join(' | ')} |`
  const body = rows.slice(1, 200).map(r => `| ${r.map(esc).join(' | ')} |`).join('\n')
  return [head, sep, body].join('\n')
}

async function extractCsvText(buf) {
  // 兼容 GBK（Excel 导出）与 UTF-8，含 BOM
  let text
  if (buf[0] === 0xff && buf[1] === 0xfe) text = buf.toString('utf16le').slice(1)
  else if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) text = buf.slice(3).toString('utf-8')
  else {
    const utf8 = buf.toString('utf-8')
    const iconv = require('iconv-lite')
    const gbk = iconv.decode(buf, 'gbk')
    // 乱码字符多则认为不是 UTF-8
    const bad = (utf8.match(/\uFFFD/g) || []).length
    text = bad > 2 ? gbk : utf8
  }
  const rows = []
  let row = [], cell = '', inQ = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else inQ = false }
      else cell += ch
    } else if (ch === '"') inQ = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(c => c.trim())) rows.push(row)
      row = []
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); if (row.some(c => c.trim())) rows.push(row) }
  return textToTableMarkdown(rows)
}

async function extractDocxText(buf) {
  const mammoth = require('mammoth')
  const result = await mammoth.extractRawText({ buffer: buf })
  return result.value || ''
}

async function extractXlsxText(buf) {
  const ExcelJS = require('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  const out = []
  wb.eachSheet(ws => {
    const rows = []
    ws.eachRow({ includeEmpty: false }, row => {
      const cells = []
      row.eachCell({ includeEmpty: false }, cell => {
        let v = cell.value
        if (v && typeof v === 'object' && 'text' in v) v = v.text
        else if (v && typeof v === 'object' && 'result' in v) v = v.result
        cells.push(String(v ?? '').slice(0, 60))
      })
      if (cells.some(c => c.trim())) rows.push(cells)
    })
    out.push(`【工作表：${ws.name}】\n` + textToTableMarkdown(rows))
  })
  return out.join('\n\n')
}

function normalizeText(s) {
  return String(s || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * 添加文件（渲染层传来的字节）
 * payload: { taskId, role: question|reference|answer|sample, studentId?, name, bufB64, dataUrlJpg? , pdfPages?: [dataUrl...] }
 * 返回文件条目
 */
function decodeTextBuf(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf-8')
  const utf8 = buf.toString('utf-8')
  const bad = (utf8.match(/\uFFFD/g) || []).length
  if (bad > 2) {
    const iconv = require('iconv-lite')
    return iconv.decode(buf, 'gbk')
  }
  return utf8
}

async function addFileBytesSafe(payload) {
  const { taskId, role, name, bufB64, studentId } = payload
  const task = await readTask(taskId)
  if (!task) throw new Error('任务不存在')
  const kind = detectKind(name)
  const ext = path.extname(name).toLowerCase().replace('.', '')
  if (!kind) throw new Error(`不支持的文件类型：${path.extname(name) || name}（支持图片 / PDF / DOCX / TXT / XLSX / CSV）`)

  const buf = Buffer.from(bufB64, 'base64')
  const id = uid()
  const dir = taskDir(taskId)
  const safeName = `${id}${path.extname(name) || ''}`
  await fsp.writeFile(path.join(dir, 'originals', safeName), buf)

  const entry = {
    id, name: name.replace(/[\\/]/g, '_'), kind, role,
    studentId: studentId || null,
    size: buf.length, path: 'originals/' + safeName,
    pages: 0, text: ''
  }

  if (kind === 'image' && payload.dataUrlJpg) {
    await fsp.writeFile(path.join(dir, 'pre', `${id}.jpg`), Buffer.from(payload.dataUrlJpg.split(',')[1], 'base64'))
    entry.pages = 1
  } else if (kind === 'pdf') {
    const pages = payload.pdfPages || []
    entry.pages = pages.length
    let i = 0
    for (const du of pages) {
      i++
      await fsp.writeFile(path.join(dir, 'pre', `${id}_p${i}.jpg`), Buffer.from(du.split(',')[1], 'base64'))
    }
  } else if (kind === 'docx') {
    entry.text = normalizeText(await extractDocxText(buf))
  } else if (kind === 'txt') {
    entry.text = normalizeText(decodeTextBuf(buf))
  } else if (kind === 'table') {
    entry.text = ext === 'csv' ? normalizeText(await extractCsvText(buf)) : normalizeText(await extractXlsxText(buf))
  }

  if (entry.text) await fsp.writeFile(path.join(dir, 'pre', `${id}.txt`), entry.text, 'utf-8')

  task.files.push(entry)
  if (studentId) {
    let st = task.students.find(s => s.id === studentId)
    if (!st) { st = { id: studentId, name: studentId, fileIds: [] }; task.students.push(st) }
    st.fileIds.push(id)
  }
  await writeTask(task)
  return entry
}

async function removeFile({ taskId, fileId }) {
  const task = await readTask(taskId)
  if (!task) throw new Error('任务不存在')
  const f = task.files.find(x => x.id === fileId)
  task.files = task.files.filter(x => x.id !== fileId)
  if (task.students) for (const s of task.students) s.fileIds = s.fileIds.filter(x => x !== fileId)
  if (f) {
    await fsp.rm(path.join(taskDir(taskId), 'originals', f.path.split('/')[1]), { force: true })
    if (f.kind === 'image') await fsp.rm(path.join(taskDir(taskId), 'pre', `${f.id}.jpg`), { force: true })
    if (f.kind === 'pdf') {
      for (let i = 1; i <= (f.pages || 0); i++) {
        await fsp.rm(path.join(taskDir(taskId), 'pre', `${f.id}_p${i}.jpg`), { force: true })
      }
    }
    if (f.text) await fsp.rm(path.join(taskDir(taskId), 'pre', `${f.id}.txt`), { force: true })
  }
  await writeTask(task)
  return task
}

module.exports = {
  addFileBytes: addFileBytesSafe, removeFile, detectKind,
  extractCsvText, extractDocxText, extractXlsxText, decodeTextBuf
}
