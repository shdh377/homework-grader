// 与主进程通信的封装 + AI 流式事件总线
const api = window.api

// AI 事件订阅（多流并发：eventId 区分）
const listeners = new Set()
if (api) {
  api.onAiEvent(data => {
    listeners.forEach(fn => { try { fn(data) } catch (e) { console.error(e) } })
  })
}

export function onAiEvent(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function getSettings() {
  return api.getSettings() // { settings, presets, dataDir }
}

export async function saveSettings(patch) {
  return api.saveSettings(patch)
}

export async function testConnection(cfg) {
  return api.testConnection(cfg)
}

export async function fetchModels(cfg) {
  return api.fetchModels(cfg)
}

export async function createTask(meta) { return api.createTask(meta) }
export async function getTask(id) { return api.getTask(id) }
export async function listTasks() { return api.listTasks() }
export async function deleteTask(id) { return api.deleteTask(id) }
export async function saveResult(taskId, result, studentId) { return api.saveResult({ taskId, result, studentId }) }
export async function saveAnnotated(taskId, payload) {
  // payload: { key, fileId, pageIndex, dataUrl, annotations }
  return api.saveAnnotated({ taskId, ...payload })
}

export async function addFileBytes(taskId, role, file, extra = {}) {
  // file: {name, bufB64}；extra: {dataUrlJpg?, pdfPages?, studentId?}
  return api.addFileBytes({
    taskId, role, name: file.name, bufB64: file.bufB64,
    dataUrlJpg: extra.dataUrlJpg, pdfPages: extra.pdfPages, studentId: extra.studentId
  })
}
export async function removeFile(taskId, fileId) { return api.removeFile({ taskId, fileId }) }

export async function listStandards() { return api.listStandards() }
export async function saveStandard(s) { return api.saveStandard(s) }
export async function deleteStandard(id) { return api.deleteStandard(id) }
export async function addCategory(name) { return api.addCategory(name) }
export async function deleteCategory(id) { return api.deleteCategory(id) }

export async function gradeStart(eventId, taskId, studentId) {
  return api.gradeStart({ eventId, taskId, studentId })
}
export async function extractStart(eventId, samples) {
  return api.extractStart({ eventId, samples })
}

export async function exportWord(taskId, studentId) { return api.exportWord({ taskId, studentId }) }
export async function exportPdf(taskId, studentId) { return api.exportPdf({ taskId, studentId }) }
export async function exportExcel(taskId) { return api.exportExcel({ taskId }) }
export async function savePng(dataUrl, defaultName) { return api.savePng({ dataUrl, defaultName }) }
export async function revealFile(filePath) { return api.showItemInFolder({ filePath }) }

// res:// 协议地址（渲染层 <img> 直接显示任务内文件）
export function resUrl(taskId, relPath) {
  return `res://files/tasks/${taskId}/${relPath}`
}

export default api
