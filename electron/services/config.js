// 设置存储：settings.json + Electron safeStorage 加密 API Key
const fs = require('node:fs')
const path = require('node:path')
const { app, safeStorage } = require('electron')

const CONFIG_DIR = () => app.getPath('userData')
const SETTINGS_FILE = () => path.join(CONFIG_DIR(), 'settings.json')

const DEFAULTS = {
  provider: 'zhipu',
  protocol: 'openai',
  baseURL: 'https://open.bigmodel.cn/api/paas/v4',
  apiKey: '',
  model: 'glm-4v-plus',
  theme: 'light',
  defaultAnnotations: false,
  defaultStandardId: '',
  customPrompt: ''
}

let cache = null

function loadRaw() {
  try {
    if (fs.existsSync(SETTINGS_FILE())) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf-8'))
    }
  } catch (e) { /* 损坏则重置 */ }
  return {}
}

function encryptKey(key) {
  if (!key) return ''
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(key).toString('base64')
    }
  } catch (e) { /* fallthrough */ }
  return 'plain:' + Buffer.from(key, 'utf-8').toString('base64')
}

function decryptKey(stored) {
  if (!stored) return ''
  if (stored.startsWith('enc:')) {
    try {
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'))
    } catch (e) { return '' }
  }
  if (stored.startsWith('plain:')) {
    try { return Buffer.from(stored.slice(6), 'base64').toString('utf-8') } catch (e) { return '' }
  }
  return stored
}

function getSettings() {
  if (!cache) {
    const raw = loadRaw()
    cache = { ...DEFAULTS, ...raw }
  }
  return { ...cache, apiKey: decryptKey(cache.apiKey) }
}

function saveSettings(patch) {
  const cur = getSettings()
  const next = { ...cur, ...patch }
  if ('apiKey' in patch) {
    next.apiKey = encryptKey(patch.apiKey || '')
  }
  // 剔除运行期派生字段与已废弃字段
  delete next.__decrypted
  delete next.demoMode
  cache = next
  fs.mkdirSync(CONFIG_DIR(), { recursive: true })
  fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(cache, null, 2), 'utf-8')
  return { ...cache, apiKey: decryptKey(cache.apiKey) }
}

module.exports = { getSettings, saveSettings, CONFIG_DIR }
