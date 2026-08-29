// IPC 路由：把渲染层请求接到各服务
const fs = require('node:fs')
const path = require('node:path')
const { ipcMain, dialog, shell } = require('electron')
const fsp = require('node:fs/promises')

const { getSettings, saveSettings, CONFIG_DIR } = require('./services/config')
const { PRESETS } = require('./services/presets')
const storage = require('./services/storage')
const files = require('./services/files')
const ai = require('./services/ai')
const { exportWord } = require('./services/exportWord')
const { exportPdf } = require('./services/exportPdf')
const { exportExcel } = require('./services/exportExcel')

function registerIpc() {
  // ---------- 基础 ----------
  ipcMain.handle('settings:get', () => ({ settings: getSettings(), presets: PRESETS, dataDir: CONFIG_DIR() }))
  ipcMain.handle('settings:save', (_e, patch) => saveSettings(patch || {}))
  ipcMain.handle('settings:test', (_e, cfg) => ai.testConnection(cfg))
  ipcMain.handle('settings:fetchModels', (_e, cfg) => ai.fetchModels(cfg))
  ipcMain.handle('app:openDataDir', () => { shell.openPath(CONFIG_DIR()); return true })

  ipcMain.handle('dialog:pickFiles', async (_e, opts = {}) => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: opts.title || '选择文件',
      properties: [opts.multiple === false ? 'openFile' : 'multiSelections', 'openFile'],
      filters: opts.filters || [{ name: '作业材料', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'pdf', 'docx', 'txt', 'md', 'xlsx', 'csv'] }]
    })
    return canceled ? [] : filePaths
  })
  ipcMain.handle('dialog:pickDirectory', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    return canceled ? null : filePaths[0]
  })

  // ---------- 任务 ----------
  ipcMain.handle('task:create', (_e, meta) => storage.createTask(meta || {}))
  ipcMain.handle('task:get', (_e, { id }) => storage.getTask(id))
  ipcMain.handle('task:list', () => storage.listTasks())
  ipcMain.handle('task:delete', (_e, { id }) => storage.deleteTask(id))
  ipcMain.handle('task:update', (_e, { id, patch }) => storage.updateTask(id, patch))
  ipcMain.handle('task:addFileBytes', (_e, payload) => files.addFileBytes(payload))
  ipcMain.handle('task:removeFile', (_e, p) => files.removeFile(p))

  ipcMain.handle('task:readFileText', async (_e, { taskId, fileId }) => {
    const p = path.join(storage.taskDir(taskId), 'pre', `${fileId}.txt`)
    if (!fs.existsSync(p)) return ''
    return fsp.readFile(p, 'utf-8')
  })

  ipcMain.handle('task:saveResult', async (_e, { taskId, result, studentId }) => {
    const task = await storage.readTask(taskId)
    if (!task) throw new Error('任务不存在')
    return saveResultToTask(taskId, result, studentId)
  })

  ipcMain.handle('task:saveAnnotated', async (_e, { taskId, key, fileId, pageIndex, dataUrl, annotations }) => {
    const task = await storage.readTask(taskId)
    if (!task) throw new Error('任务不存在')
    task.annotated = task.annotated || {}
    task.annotated[key] = task.annotated[key] || { fileId, pageIndex: pageIndex || 0, annotations: [], imagePath: null }
    if (Array.isArray(annotations)) task.annotated[key].annotations = annotations
    const rel = `annotated/${key}.png`
    await fsp.mkdir(path.join(storage.taskDir(taskId), 'annotated'), { recursive: true })
    await fsp.writeFile(path.join(storage.taskDir(taskId), 'annotated', `${key}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'))
    task.annotated[key].imagePath = rel
    await storage.writeTask(task)
    return task.annotated[key]
  })

  // ---------- 批改标准库 ----------
  ipcMain.handle('standards:list', () => storage.listStandards())
  ipcMain.handle('standards:save', (_e, s) => storage.saveStandard(s))
  ipcMain.handle('standards:delete', (_e, { id }) => storage.deleteStandard(id))
  ipcMain.handle('standards:addCategory', (_e, { name }) => storage.addCategory(name))
  ipcMain.handle('standards:deleteCategory', (_e, { id }) => storage.deleteCategory(id))

  // ---------- AI ----------
  ipcMain.handle('ai:grade', async (event, { eventId, taskId, studentId }) => {
    const sender = event.sender
    const send = (type, data) => { try { sender.send('ai:event', { eventId, type, data }) } catch (e) { /* 窗口已关 */ } }
    try {
      const task = await storage.readTask(taskId)
      if (!task) throw new Error('任务不存在')
      const meta = task.meta || {}

      // 组装材料
      const images = []
      const texts = []
      const pushFiles = (list, labelFn) => {
        for (const f of list) {
          if (f.text) texts.push({ label: labelFn(f, null, true), text: f.text })
          const dataUrls = fileImageDataUrls(task, f)
          dataUrls.forEach((du, i) => {
            images.push({ label: labelFn(f, i, false), dataUrl: du })
          })
        }
      }
      pushFiles(task.files.filter(f => f.role === 'question' && !f.studentId), (f, i) =>
        f.text ? '题目（文档）' : `题目图片${f.kind === 'pdf' ? `-第${i + 1}页` : ''}`)
      pushFiles(task.files.filter(f => f.role === 'reference' && !f.studentId), (f, i) =>
        f.text ? '参考答案（文档）' : `参考答案图片${f.kind === 'pdf' ? `-第${i + 1}页` : ''}`)

      const answerFiles = collectAnswerFiles(task, studentId)
      const answerImages = []
      for (const f of answerFiles) {
        if (f.text) texts.push({ label: `学生作答（文档）`, text: f.text })
        const dus = fileImageDataUrls(task, f)
        dus.forEach(du => answerImages.push({ label: '', dataUrl: du }))
      }
      answerImages.forEach((img, i) => {
        images.push({ label: `学生作答图片索引${i}${f_labelOf(task, answerFiles, i)}`, dataUrl: img.dataUrl })
      })

      // 批改标准注入（偏好 + 具体规则整包传入）
      let standard = null
      if (meta.standardId) {
        const db = await storage.listStandards()
        const std = db.standards.find(s => s.id === meta.standardId)
        if (std) standard = { name: std.name, preferences: std.preferences || null, rules: std.rules || [] }
      }

      const messages = ai.buildGradeMessages({
        meta: { ...meta, hasReference: task.files.some(f => f.role === 'reference') },
        images, texts, standard,
        useAnnotations: !!meta.useAnnotations && answerImages.length > 0
      })

      send('status', { step: 'ai' })
      let raw = await ai.chatStream({
        messages,
        onDelta: (delta, full) => send('delta', { delta, full })
      })

      let result
      try {
        result = ai.extractJson(raw)
      } catch (e1) {
        send('status', { step: 'retry' })
        // 追加纠错消息重试一次
        const retryMessages = [...messages, { role: 'assistant', content: raw.slice(0, 2000) }, { role: 'user', content: '你上一次的输出无法解析为合法 JSON。请重新输出，严格只输出一个合法的 JSON 对象，不要包含任何其他文字或代码块标记。' }]
        raw = await ai.chatStream({ messages: retryMessages, onDelta: (delta, full) => send('delta', { delta, full }) })
        result = ai.extractJson(raw)
      }

      result.annotations = normalizeAnnotations(result.annotations)
      await saveResultToTask(taskId, result, studentId)
      send('done', { ok: true })
      return { ok: true, result }
    } catch (e) {
      send('error', { message: e.message })
      return { ok: false, error: e.message }
    }
  })

  ipcMain.handle('ai:extractStandard', async (event, { eventId, samples }) => {
    const sender = event.sender
    const send = (type, data) => { try { sender.send('ai:event', { eventId, type, data }) } catch (e) { /* ignore */ } }
    try {
      const images = []
      const texts = []
      let imgIdx = 0
      for (const s of samples || []) {
        if (s.dataUrlJpg) {
          images.push({ label: `已批改作业样本图片索引${imgIdx++}`, dataUrl: s.dataUrlJpg })
        }
        if (s.pdfPages) for (const du of s.pdfPages) images.push({ label: `已批改作业样本图片索引${imgIdx++}（PDF页）`, dataUrl: du })
        if (s.bufB64) {
          const buf = Buffer.from(s.bufB64, 'base64')
          const kind = files.detectKind(s.name)
          const ext = path.extname(s.name).toLowerCase().replace('.', '')
          try {
            let text = ''
            if (kind === 'docx') text = await files.extractDocxText(buf)
            else if (kind === 'txt') text = files.decodeTextBuf(buf)
            else if (kind === 'table') text = ext === 'csv' ? await files.extractCsvText(buf) : await files.extractXlsxText(buf)
            if (text) texts.push({ label: `批改结果表（${s.name}）`, text })
          } catch (e) { /* 单个样本解析失败不影响整体 */ }
        }
      }
      if (!images.length && !texts.length) throw new Error('未提供有效样本')

      const messages = ai.buildExtractMessages({ images, texts })
      send('status', { step: 'ai' })
      let raw = await ai.chatStream({ messages, kind: 'extract', onDelta: (delta, full) => send('delta', { delta, full }) })
      let data
      try {
        data = ai.extractJson(raw)
      } catch (e1) {
        const retryMessages = [...messages, { role: 'assistant', content: raw.slice(0, 2000) }, { role: 'user', content: '你上一次的输出无法解析为合法 JSON。请重新输出，严格只输出一个合法的 JSON 对象，不要包含任何其他文字或代码块标记。' }]
        raw = await ai.chatStream({ messages: retryMessages, kind: 'extract', onDelta: (delta, full) => send('delta', { delta, full }) })
        data = ai.extractJson(raw)
      }
      send('done', { ok: true })
      return { ok: true, data }
    } catch (e) {
      send('error', { message: e.message })
      return { ok: false, error: e.message }
    }
  })

  // ---------- 导出 ----------
  ipcMain.handle('export:word', async (_e, { taskId, studentId }) => {
    const task = await storage.getTask(taskId)
    if (!task) throw new Error('任务不存在')
    return exportWord({ task, studentId })
  })
  ipcMain.handle('export:pdf', async (_e, { taskId, studentId }) => {
    const task = await storage.getTask(taskId)
    if (!task) throw new Error('任务不存在')
    return exportPdf({ task, studentId })
  })
  ipcMain.handle('export:excel', async (_e, { taskId }) => {
    const task = await storage.getTask(taskId)
    if (!task) throw new Error('任务不存在')
    return exportExcel({ task })
  })
  ipcMain.handle('export:savePng', async (_e, { dataUrl, defaultName }) => {
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: '保存批改痕迹图片',
      defaultPath: path.join(app_getDocuments(), defaultName || '批改痕迹.png'),
      filters: [{ name: 'PNG 图片', extensions: ['png'] }]
    })
    if (canceled || !filePath) return { ok: false, canceled: true }
    await fsp.writeFile(filePath, Buffer.from(dataUrl.split(',')[1], 'base64'))
    return { ok: true, filePath }
  })
  ipcMain.handle('export:reveal', (_e, { filePath }) => {
    if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath)
    return true
  })
}

// ---------- 工具 ----------
function app_getDocuments() {
  try { return require('electron').app.getPath('documents') } catch (e) { return '' }
}

// 某任务（单份或某学生）的作答类文件（含图片与文档），保持顺序
function collectAnswerFiles(task, studentId) {
  return (task.files || []).filter(f =>
    f.role === 'answer' && (studentId ? f.studentId === studentId : !f.studentId)
  )
}

// 文件对应的预览图片 dataURL（图片1张 / PDF多页）
function fileImageDataUrls(task, f) {
  const dir = storage.taskDir(task.id)
  const read = p => fs.readFileSync(p).toString('base64')
  const out = []
  if (f.kind === 'image') {
    const p = path.join(dir, 'pre', `${f.id}.jpg`)
    if (fs.existsSync(p)) out.push('data:image/jpeg;base64,' + read(p))
  } else if (f.kind === 'pdf') {
    for (let i = 1; i <= (f.pages || 0); i++) {
      const p = path.join(dir, 'pre', `${f.id}_p${i}.jpg`)
      if (fs.existsSync(p)) out.push('data:image/jpeg;base64,' + read(p))
    }
  }
  return out
}

// 根据作答图片全局序号找到来源文件名说明
function f_labelOf(task, answerFiles, imageIndex) {
  let idx = 0
  for (const f of answerFiles) {
    const n = f.kind === 'pdf' ? (f.pages || 0) : (f.kind === 'image' ? 1 : 0)
    if (imageIndex < idx + n) {
      const local = imageIndex - idx
      return `，来源文件：${f.name}${f.kind === 'pdf' ? ` 第${local + 1}页` : ''}`
    }
    idx += n
  }
  return ''
}

function normalizeAnnotations(list) {
  if (!Array.isArray(list)) return []
  const valid = ['check', 'cross', 'circle', 'underline', 'text']
  return list
    .filter(a => a && typeof a.imageIndex === 'number' && valid.includes(a.type))
    .map(a => ({
      imageIndex: Math.max(0, Math.floor(a.imageIndex)),
      questionNo: String(a.questionNo ?? ''),
      type: a.type,
      x: clamp(a.x), y: clamp(a.y), w: clamp(a.w ?? 80), h: clamp(a.h ?? 80),
      text: String(a.text || '').slice(0, 20)
    }))
}

function clamp(v) {
  v = Number(v)
  if (!isFinite(v)) return 0
  return Math.min(1000, Math.max(0, Math.round(v)))
}

async function saveResultToTask(taskId, result, studentId) {
  const task = await storage.readTask(taskId)
  const wrapped = { ...result, gradedAt: Date.now() }
  if (studentId) {
    task.resultsByStudent = task.resultsByStudent || {}
    task.resultsByStudent[studentId] = wrapped
  } else {
    task.result = wrapped
  }
  task.status = 'done'
  if (result?.annotations?.length) {
    task.annotated = task.annotated || {}
    const answerFiles = collectAnswerFiles(task, studentId)
    // 每个作答文件包含的图片数量（图片=1，PDF=页数），用于把全局 imageIndex 映射到 文件+页
    const counts = answerFiles.map(f => f.kind === 'pdf' ? (f.pages || 0) : (f.kind === 'image' ? 1 : 0))
    for (const a of result.annotations) {
      let running = 0, fi = -1, pageIndex = 0
      for (let k = 0; k < counts.length; k++) {
        if (a.imageIndex < running + counts[k]) { fi = k; pageIndex = a.imageIndex - running; break }
        running += counts[k]
      }
      if (fi === -1) continue
      const f = answerFiles[fi]
      const key = f.kind === 'pdf' ? `${f.id}_p${pageIndex}` : f.id
      task.annotated[key] = task.annotated[key] || { fileId: f.id, pageIndex, annotations: [], imagePath: null }
      task.annotated[key].annotations.push({ ...a, pageIndex })
    }
  }
  await storage.writeTask(task)
  if (task.meta?.standardId) await storage.touchStandard(task.meta.standardId)
}

module.exports = { registerIpc }
