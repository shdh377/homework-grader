// 全局状态：设置 / 批改标准库 / 任务列表（简单响应式单例，不引入 pinia）
import { reactive } from 'vue'
import api, {
  getSettings as apiGetSettings, listStandards as apiListStandards, listTasks as apiListTasks,
  saveStandard as apiSaveStandard, deleteStandard as apiDeleteStandard,
  addCategory as apiAddCategory, deleteCategory as apiDeleteCategory
} from './api'

export const settings = reactive({
  loaded: false,
  data: {
    provider: 'zhipu', baseURL: '', apiKey: '', model: '',
    theme: 'light', defaultAnnotations: false,
    defaultStandardId: '', customPrompt: ''
  },
  presets: [],
  dataDir: ''
})

export const standards = reactive({
  loaded: false,
  categories: [],
  list: []
})

export const tasks = reactive({
  loaded: false,
  list: []
})

export async function loadSettings(force = false) {
  if (settings.loaded && !force) return settings
  const { settings: s, presets, dataDir } = await apiGetSettings()
  Object.assign(settings.data, s)
  settings.presets = presets || []
  settings.dataDir = dataDir
  settings.loaded = true
  return settings
}

export async function persistSettings(patch) {
  const s = await api.saveSettings(patch)
  Object.assign(settings.data, s)
  return s
}

export async function loadStandards(force = false) {
  if (standards.loaded && !force) return standards
  const db = await apiListStandards()
  standards.categories = db.categories || []
  standards.list = db.standards || []
  standards.loaded = true
  return standards
}

export function categoryName(id) {
  return standards.categories.find(c => c.id === id)?.name || '未分类'
}

export function standardById(id) {
  return standards.list.find(s => s.id === id) || null
}

export async function loadTasks(force = false) {
  if (tasks.loaded && !force) return tasks
  tasks.list = await apiListTasks()
  tasks.loaded = true
  return tasks
}

export async function refreshTasks() {
  tasks.list = await apiListTasks()
  return tasks
}

// ---------- 标准库操作（同时刷新本地状态） ----------
export async function saveStandard(s) {
  const saved = await apiSaveStandard(s)
  await loadStandards(true)
  return saved
}

export async function deleteStandard(id) {
  await apiDeleteStandard(id)
  await loadStandards(true)
}

export async function addCategory(name) {
  const cat = await apiAddCategory(name)
  await loadStandards(true)
  return cat
}

export async function deleteCategory(id) {
  await apiDeleteCategory(id)
  await loadStandards(true)
}
