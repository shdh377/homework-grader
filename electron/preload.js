const { contextBridge, ipcRenderer } = require('electron')

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload)

contextBridge.exposeInMainWorld('api', {
  // 设置
  getSettings: () => invoke('settings:get'),
  saveSettings: (patch) => invoke('settings:save', patch),
  testConnection: (cfg) => invoke('settings:test', cfg),
  fetchModels: (cfg) => invoke('settings:fetchModels', cfg),
  openDataDir: () => invoke('app:openDataDir'),

  // 文件选择（批量导入文件夹等）
  pickFiles: (opts) => invoke('dialog:pickFiles', opts),
  pickDirectory: () => invoke('dialog:pickDirectory'),

  // 任务
  createTask: (meta) => invoke('task:create', meta),
  getTask: (id) => invoke('task:get', { id }),
  listTasks: () => invoke('task:list'),
  deleteTask: (id) => invoke('task:delete', { id }),
  updateTask: (id, patch) => invoke('task:update', { id, patch }),
  addFileBytes: (p) => invoke('task:addFileBytes', p),
  removeFile: (p) => invoke('task:removeFile', p),
  saveResult: (p) => invoke('task:saveResult', p),
  saveAnnotated: (p) => invoke('task:saveAnnotated', p),  readFileText: (p) => invoke('task:readFileText', p),

  // 批改标准库
  listStandards: () => invoke('standards:list'),
  saveStandard: (s) => invoke('standards:save', s),
  deleteStandard: (id) => invoke('standards:delete', { id }),
  addCategory: (name) => invoke('standards:addCategory', { name }),
  deleteCategory: (id) => invoke('standards:deleteCategory', { id }),

  // AI
  gradeStart: (payload) => invoke('ai:grade', payload),
  extractStart: (payload) => invoke('ai:extractStandard', payload),
  onAiEvent: (cb) => {
    const listener = (_e, data) => cb(data)
    ipcRenderer.on('ai:event', listener)
    return () => ipcRenderer.removeListener('ai:event', listener)
  },

  // 导出
  exportWord: (p) => invoke('export:word', p),
  exportPdf: (p) => invoke('export:pdf', p),
  exportExcel: (p) => invoke('export:excel', p),
  savePng: (p) => invoke('export:savePng', p),
  showItemInFolder: (p) => invoke('export:reveal', p)
})
