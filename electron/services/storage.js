// 任务与批改标准存储：纯 JSON 文件
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const { app } = require('electron')

const DATA_ROOT = () => app.getPath('userData')
const TASKS_DIR = () => path.join(DATA_ROOT(), 'tasks')
const STANDARDS_FILE = () => path.join(DATA_ROOT(), 'standards.json')

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

function taskDir(id) { return path.join(TASKS_DIR(), id) }

// ---------- 任务 ----------
async function createTask(meta) {
  const id = uid()
  const dir = taskDir(id)
  for (const sub of ['originals', 'pre', 'annotated']) await fsp.mkdir(path.join(dir, sub), { recursive: true })
  const task = {
    id,
    type: meta.type || 'single',
    status: 'draft',
    createdAt: Date.now(),
    meta,
    files: [],               // 所有文件条目
    students: [],            // 批量模式：{id, name, fileIds: []}
    result: null,
    resultsByStudent: {},
    annotated: {}            // fileId -> {annotations, imagePath}
  }
  await writeTask(task)
  return task
}

function taskFilePath(id) { return path.join(taskDir(id), 'task.json') }

async function readTask(id) {
  const p = taskFilePath(id)
  if (!fs.existsSync(p)) return null
  return JSON.parse(await fsp.readFile(p, 'utf-8'))
}

async function writeTask(task) {
  await fsp.writeFile(taskFilePath(task.id), JSON.stringify(task, null, 2), 'utf-8')
}

async function getTask(id) { return readTask(id) }

async function updateTask(id, patch) {
  const task = await readTask(id)
  if (!task) throw new Error('任务不存在')
  Object.assign(task, patch)
  await writeTask(task)
  return task
}

async function listTasks() {
  const dir = TASKS_DIR()
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const name of await fsp.readdir(dir)) {
    try {
      const t = JSON.parse(await fsp.readFile(path.join(dir, name, 'task.json'), 'utf-8'))
      const scores = collectScores(t)
      out.push({
        id: t.id, type: t.type, status: t.status, createdAt: t.createdAt,
        title: t.meta?.title || '未命名任务',
        subject: t.meta?.subject, mode: t.meta?.mode,
        studentCount: t.type === 'batch' ? (t.students?.length || 0) : 1,
        gradedCount: t.type === 'batch' ? Object.keys(t.resultsByStudent || {}).length : (t.result ? 1 : 0),
        avgScore: scores.avg, avgPercent: scores.percent
      })
    } catch (e) { /* 跳过损坏任务 */ }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt)
}

function collectScores(t) {
  const rs = t.type === 'batch' ? Object.values(t.resultsByStudent || {}) : (t.result ? [t.result] : [])
  const pcts = []
  for (const r of rs) {
    const s = r?.summary
    if (s && typeof s.totalScore === 'number' && typeof s.maxScore === 'number' && s.maxScore > 0) {
      pcts.push(Math.round((s.totalScore / s.maxScore) * 100))
    }
  }
  const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null
  return { avg: avg != null ? avg : null, percent: avg }
}

async function deleteTask(id) {
  await fsp.rm(taskDir(id), { recursive: true, force: true })
}

// ---------- 批改标准库 ----------
function defaultStandards() {
  return {
    categories: [
      { id: 'cat_default', name: '未分类', builtIn: true },
      { id: 'cat_math', name: '数学', builtIn: false },
      { id: 'cat_chinese', name: '语文', builtIn: false },
      { id: 'cat_english', name: '英语', builtIn: false }
    ],
    standards: []
  }
}

async function loadStandards() {
  try {
    if (fs.existsSync(STANDARDS_FILE())) {
      const data = JSON.parse(await fsp.readFile(STANDARDS_FILE(), 'utf-8'))
      data.categories = data.categories?.length ? data.categories : defaultStandards().categories
      return data
    }
  } catch (e) { /* fallthrough */ }
  const d = defaultStandards()
  await fsp.writeFile(STANDARDS_FILE(), JSON.stringify(d, null, 2), 'utf-8')
  return d
}

async function saveStandardsDb(db) {
  await fsp.writeFile(STANDARDS_FILE(), JSON.stringify(db, null, 2), 'utf-8')
  return db
}

async function listStandards() { return loadStandards() }

async function saveStandard(std) {
  const db = await loadStandards()
  if (std.id) {
    const idx = db.standards.findIndex(s => s.id === std.id)
    if (idx >= 0) {
      db.standards[idx] = { ...db.standards[idx], ...std, updatedAt: Date.now() }
    } else {
      std.id = uid()
      db.standards.push(std)
    }
  } else {
    std.id = uid()
    std.createdAt = Date.now()
    std.useCount = std.useCount || 0
    db.standards.push(std)
  }
  await saveStandardsDb(db)
  return db.standards.find(s => s.id === std.id)
}

async function deleteStandard(id) {
  const db = await loadStandards()
  db.standards = db.standards.filter(s => s.id !== id)
  await saveStandardsDb(db)
  return db
}

async function addCategory(name) {
  const db = await loadStandards()
  const cat = { id: uid(), name }
  db.categories.push(cat)
  await saveStandardsDb(db)
  return cat
}

async function deleteCategory(id) {
  const db = await loadStandards()
  const cat = db.categories.find(c => c.id === id)
  if (cat?.builtIn) throw new Error('内置分类不可删除')
  const stdCount = db.standards.filter(s => s.categoryId === id).length
  if (stdCount > 0) throw new Error(`该分类下还有 ${stdCount} 个标准，请先移动或删除`)
  db.categories = db.categories.filter(c => c.id !== id)
  await saveStandardsDb(db)
  return db
}

async function touchStandard(id) {
  if (!id) return
  const db = await loadStandards()
  const s = db.standards.find(x => x.id === id)
  if (s) {
    s.useCount = (s.useCount || 0) + 1
    s.lastUsedAt = Date.now()
    await saveStandardsDb(db)
  }
}

module.exports = {
  createTask, getTask, updateTask, listTasks, deleteTask, writeTask, readTask,
  taskDir, DATA_ROOT, TASKS_DIR,
  listStandards, saveStandard, deleteStandard, addCategory, deleteCategory, touchStandard, uid
}
