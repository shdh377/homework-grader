<template>
  <div class="page">
    <h1 class="page-title">批量批改</h1>
    <div class="page-sub">同一份题目 + 整班学生作答，AI 逐份批改并汇总成绩</div>

    <n-steps :current="step" size="small" style="margin-bottom: 20px; max-width: 560px">
      <n-step title="基本信息" />
      <n-step title="材料与学生" />
      <n-step title="批改队列" />
    </n-steps>

    <!-- 步骤 1 -->
    <div class="card" v-if="step === 1">
      <n-form label-placement="left" label-width="110">
        <n-form-item label="任务名称">
          <n-input v-model:value="meta.title" :placeholder="autoTitle" maxlength="50" />
        </n-form-item>
        <n-form-item label="班级（可选）">
          <n-input v-model:value="meta.className" placeholder="如：初一（3）班" style="max-width: 260px" />
        </n-form-item>
        <n-form-item label="学科 / 学段">
          <div class="flex gap8">
            <n-select v-model:value="meta.subject" :options="SUBJECTS" style="width: 160px" />
            <n-select v-model:value="meta.stage" :options="STAGES" style="width: 160px" />
          </div>
        </n-form-item>
        <n-form-item label="批改模式">
          <n-radio-group v-model:value="meta.mode">
            <n-radio-button value="normal">普通批改</n-radio-button>
            <n-radio-button value="precise">精批</n-radio-button>
          </n-radio-group>
        </n-form-item>
        <n-form-item label="批改标准">
          <div style="width: 100%">
            <n-select v-model:value="meta.standardId" clearable placeholder="不使用" :options="standardOptions" style="max-width: 420px" />
            <div v-if="selectedStdPref" class="muted mt8" style="font-size: 12.5px">🎯 偏好：{{ selectedStdPref }}</div>
          </div>
        </n-form-item>
        <n-form-item label="原卷批改痕迹">
          <div class="flex gap12">
            <n-switch v-model:value="meta.useAnnotations" />
            <span class="muted">为每位学生的作答图片生成红笔痕迹（逐份生成会稍慢）</span>
          </div>
        </n-form-item>
        <n-form-item label="附加要求">
          <n-input v-model:value="meta.extra" type="textarea" :rows="2" placeholder="可选" />
        </n-form-item>
      </n-form>
      <div class="flex" style="justify-content: flex-end">
        <n-button type="primary" size="large" @click="step = 2">下一步 →</n-button>
      </div>
    </div>

    <!-- 步骤 2 -->
    <template v-if="step === 2">
      <div class="card">
        <FileDropZone title="题目" :entries="questionEntries" @files="f => onFiles('question', f)" @remove="id => onRemove(questionEntries, id)" />
        <n-divider style="margin: 16px 0" />
        <FileDropZone title="参考答案" hint="建议提供，可自动打分" :entries="refEntries" @files="f => onFiles('reference', f)" @remove="id => onRemove(refEntries, id)" />
      </div>

      <div class="card mt16">
        <div class="card-title">
          👥 学生作答（{{ groups.length }} 位学生）
          <div class="flex gap8" style="margin-left: auto">
            <n-button size="small" @click="fileInput?.click()">选择文件</n-button>
            <n-button size="small" @click="dirInput?.click()">选择文件夹</n-button>
          </div>
        </div>
        <div class="muted" style="margin-bottom: 10px">
          自动按学生分组：文件夹名即学生名；或文件名前缀（如「张三_1.jpg、张三_2.jpg」归为张三）。分组后可修改姓名。
        </div>

        <div class="table-wrap">
          <n-table :bordered="false" :single-line="false" size="small">
            <thead><tr><th style="width:220px">学生姓名</th><th>文件数</th><th>文件</th><th style="width:80px">操作</th></tr></thead>
            <tbody>
              <tr v-for="g in groups" :key="g.id">
                <td><n-input v-model:value="g.name" size="small" placeholder="学生姓名" /></td>
                <td>{{ g.files.length }}</td>
                <td class="muted" style="max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
                  {{ g.files.map(f => f.name).join('、') }}
                </td>
                <td><n-button text type="error" size="small" @click="removeGroup(g.id)">移除</n-button></td>
              </tr>
              <tr v-if="!groups.length"><td colspan="4" class="muted" style="text-align:center;padding:24px">尚未导入学生作答</td></tr>
            </tbody>
          </n-table>
        </div>

        <input ref="fileInputRef" type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.bmp,.gif,.pdf,.docx,.txt,.md,.xlsx,.csv" @change="onStudentPick" />
        <input ref="dirInputRef" type="file" multiple hidden webkitdirectory @change="onStudentPick" />
      </div>

      <div class="flex spread mt16">
        <n-button @click="step = 1">← 上一步</n-button>
        <n-button type="primary" size="large" :disabled="!groups.length" @click="startBatch">
          🚀 开始批量批改（{{ groups.length }} 名学生）
        </n-button>
      </div>
    </template>

    <!-- 步骤 3 -->
    <template v-if="step === 3">
      <n-card>
        <div class="flex spread" style="margin-bottom: 10px">
          <div class="flex gap8">
            <n-tag :type="batchDone ? 'success' : 'info'" :bordered="false">
              {{ batchDone ? '全部完成' : '批改中…' }}
            </n-tag>
            <span class="muted">完成 {{ doneCount }} / {{ groups.length }} · 失败 {{ errorCount }}</span>
          </div>
          <div class="flex gap8">
            <n-button v-if="!batchDone && !running" size="small" @click="runQueue">继续批改</n-button>
            <n-button v-if="running" size="small" type="warning" @click="abort = true">停止</n-button>
            <n-button v-if="batchDone" type="primary" size="small" @click="$router.push(`/result/${taskId}`)">查看汇总结果 →</n-button>
          </div>
        </div>
        <n-progress type="line" :percentage="Math.round(doneCount / Math.max(1, groups.length) * 100)" style="margin-bottom: 14px" />

        <n-table :bordered="false" :single-line="false" size="small" style="margin-bottom: 14px">
          <thead><tr><th>学生</th><th>文件数</th><th>状态</th><th>说明</th><th style="width:90px">操作</th></tr></thead>
          <tbody>
            <tr v-for="g in groups" :key="g.id">
              <td style="font-weight:600">{{ g.name }}</td>
              <td>{{ g.files.length }}</td>
              <td>
                <n-tag size="small" :bordered="false" :type="rowType(g.status)">{{ rowText(g.status) }}</n-tag>
              </td>
              <td class="muted" style="max-width: 300px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap">{{ g.note }}</td>
              <td>
                <n-button v-if="g.status === 'error'" text type="primary" size="small" @click="gradeOne(g)">重试</n-button>
                <n-button v-if="rDone(g)" text type="primary" size="small" @click="$router.push(`/result/${taskId}?student=${g.id}`)">详情</n-button>
              </td>
            </tr>
          </tbody>
        </n-table>

        <AiStreamPanel :text="streamText" :status="queueStatus" :error-msg="queueError" />
      </n-card>
    </template>
  </div>
</template>

<script setup>
import { reactive, ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import {
  NSteps, NStep, NForm, NFormItem, NInput, NSelect, NRadioGroup, NRadioButton, NSwitch,
  NButton, NCard, NProgress, NDivider, NTable, NTag, useDialog, useMessage
} from 'naive-ui'
import FileDropZone from '../components/FileDropZone.vue'
import AiStreamPanel from '../components/AiStreamPanel.vue'
import { settings, loadStandards, standards, refreshTasks } from '../store'
import { createTask, addFileBytes, gradeStart, onAiEvent } from '../api'
import { kindOf, fileToBufB64, compressImage, renderPdfPages, makeThumb } from '../utils/preprocess'

const SUBJECTS = ['语文', '数学', '英语', '物理', '化学', '生物', '政治', '历史', '地理', '科学', '信息技术', '其他'].map(s => ({ label: s, value: s }))
const STAGES = ['小学', '初中', '高中', '大学', '其他'].map(s => ({ label: s, value: s }))

const router = useRouter()
const dialog = useDialog()
const message = useMessage()

const step = ref(1)
const meta = reactive({
  title: '', className: '', subject: '数学', stage: '初中', mode: 'normal',
  useAnnotations: false, standardId: '', extra: ''
})
const autoTitle = computed(() => `${meta.className || ''}${meta.subject || ''}作业批改 ${new Date().toLocaleDateString('zh-CN')}`)

const LV_CN = { core: '核心', important: '重要', normal: '一般', ignore: '忽略' }
const ST_CN = { strict: '严格', normal: '适中', lenient: '宽松' }
const selectedStdPref = computed(() => {
  const s = standards.list.find(x => x.id === meta.standardId)
  const p = s?.preferences
  if (!p) return ''
  const dims = [['answer', '答案'], ['process', '过程'], ['thinking', '思维'], ['handwriting', '书写']]
  const parts = []
  for (const [k, label] of dims) {
    const lv = p.focus?.[k]
    if (lv) parts.push(`${label}·${LV_CN[lv] || lv}`)
  }
  if (p.strictness) parts.push(ST_CN[p.strictness] || p.strictness)
  return parts.join(' · ')
})

const standardOptions = computed(() => standards.list.map(s => ({
  label: s.preferences
    ? `${s.name}（偏好：${['answer', 'process', 'thinking', 'handwriting'].map(k => s.preferences.focus?.[k]).filter(Boolean).length} 项侧重）`
    : `${s.name}（${(s.rules || []).filter(r => r.enabled !== false).length} 条规则）`,
  value: s.id
})))

onMounted(async () => {
  await loadStandards()
  meta.useAnnotations = !!settings.data.defaultAnnotations
  if (settings.data.defaultStandardId) meta.standardId = settings.data.defaultStandardId
})

// ---------- 共用材料 ----------
const questionEntries = ref([])
const refEntries = ref([])
let uiSeq = 1

async function onFiles(role, files) {
  const target = role === 'question' ? questionEntries : refEntries
  for (const file of files) {
    if (!kindOf(file.name)) { message.warning(`不支持的类型：${file.name}`); continue }
    const entry = reactive({ uiId: 'u' + uiSeq++, file, name: file.name, kind: kindOf(file.name), thumb: null, status: 'ready', icon: { image: '🖼️', pdf: '📕', docx: '📄', txt: '📃', table: '📊' }[kindOf(file.name)] })
    target.value.push(entry)
    makeThumb(file).then(t => { entry.thumb = t }).catch(() => {})
  }
}
function onRemove(list, uiId) {
  // 模板内联处理器传入的是已解包的数组
  const idx = list.findIndex(e => e.uiId === uiId)
  if (idx >= 0) list.splice(idx, 1)
}

// ---------- 学生分组 ----------
const groups = ref([])
let stSeq = 1
const fileInputRef = ref(null)
const dirInputRef = ref(null)
const fileInput = computed(() => fileInputRef.value)
const dirInput = computed(() => dirInputRef.value)

function studentNameOf(file) {
  const rel = file.webkitRelativePath || ''
  if (rel && rel.includes('/')) return rel.split('/')[0]
  const base = file.name.replace(/\.[^.]+$/, '')
  const m = base.match(/^(.+?)[_－—\-\s(（(]/)
  return (m ? m[1] : base).trim() || '未命名'
}

function onStudentPick(e) {
  const files = Array.from(e.target.files || [])
  for (const file of files) {
    if (!kindOf(file.name)) continue
    const name = studentNameOf(file)
    let g = groups.value.find(x => x.name === name)
    if (!g) {
      g = reactive({ id: 'st' + stSeq++ + '_' + Date.now().toString(36), name, files: [], status: 'pending', note: '' })
      groups.value.push(g)
    }
    g.files.push(file)
  }
  e.target.value = ''
  if (files.length) message.success(`已导入 ${files.length} 个文件`)
}

function removeGroup(id) {
  groups.value = groups.value.filter(g => g.id !== id)
}

// ---------- 批改队列 ----------
const taskId = ref(null)
const running = ref(false)
const abort = ref(false)
const streamText = ref('')
const queueStatus = ref('idle')
const queueError = ref('')
const doneCount = computed(() => groups.value.filter(g => g.status === 'done').length)
const errorCount = computed(() => groups.value.filter(g => g.status === 'error').length)
const batchDone = computed(() => groups.value.length > 0 && doneCount.value === groups.value.length)
const rDone = g => g.status === 'done'
const rowType = s => ({ pending: 'default', uploading: 'info', grading: 'info', done: 'success', error: 'error' }[s] || 'default')
const rowText = s => ({ pending: '排队中', uploading: '上传中', grading: '批改中', done: '已完成', error: '失败' }[s] || s)

let unsub = null
function subscribe(evId) {
  unsub && unsub()
  unsub = onAiEvent(data => {
    if (data.eventId !== evId) return
    if (data.type === 'delta') streamText.value = data.data.full
  })
}

async function uploadOne(taskIdVal, role, file, studentIdVal) {
  const bufB64 = await fileToBufB64(file)
  const extra = { studentId: studentIdVal }
  const kind = kindOf(file.name)
  if (kind === 'image') extra.dataUrlJpg = (await compressImage(file)).dataUrl
  else if (kind === 'pdf') extra.pdfPages = await renderPdfPages(file)
  return addFileBytes(taskIdVal, role, { name: file.name, bufB64 }, extra)
}

async function uploadShared(id) {
  for (const [role, list] of [['question', questionEntries.value], ['reference', refEntries.value]]) {
    for (const en of list) {
      await uploadOne(id, role, en.file, null)
    }
  }
}

function checkApi() {
  if (!settings.data.apiKey || !settings.data.model) {
    dialog.warning({
      title: '需要先配置 AI',
      content: '尚未配置 API Key 和模型，请先到「设置」完成配置后再开始批量批改。',
      positiveText: '去设置',
      onPositiveClick: () => router.push('/settings')
    })
    return false
  }
  return true
}

async function startBatch() {
  if (!checkApi()) return
  step.value = 3
  queueStatus.value = 'preparing'
  queueError.value = ''
  abort.value = false
  try {
    if (!taskId.value) {
      const task = await createTask({
        type: 'batch',
        title: (meta.title || autoTitle.value).trim(),
        className: meta.className,
        subject: meta.subject, stage: meta.stage, mode: meta.mode,
        useAnnotations: meta.useAnnotations,
        standardId: meta.standardId || '',
        standardName: standards.list.find(s => s.id === meta.standardId)?.name || '',
        extra: meta.extra
      })
      taskId.value = task.id
      // 把学生分组（姓名）写入任务，addFileBytes 按 id 归档文件
      await window.api.updateTask(task.id, {
        students: groups.value.map(g => ({ id: g.id, name: g.name.trim() || '未命名', fileIds: [] }))
      })
      await uploadShared(task.id)
    }
    await runQueue()
  } catch (e) {
    queueStatus.value = 'error'
    queueError.value = e.message
  }
}

async function runQueue() {
  running.value = true
  queueStatus.value = 'ai'
  for (const g of groups.value) {
    if (g.status === 'done') continue
    if (abort.value) break
    try {
      await gradeOne(g)
    } catch (e) {
      g.status = 'error'
      g.note = e.message
    }
  }
  running.value = false
  if (!abort.value) {
    queueStatus.value = errorCount.value && !doneCount.value ? 'error' : 'done'
    refreshTasks()
  } else {
    queueStatus.value = 'idle'
  }
}

async function gradeOne(g) {
  g.status = 'uploading'
  g.note = '上传处理材料中…'
  const evId = 'b' + Date.now() + '_' + g.id
  subscribe(evId)
  try {
    const evTarget = groups.value.find(x => x.id === g.id)
    // 上传该学生文件（按文件粒度幂等，重试不会重复上传）
    if (!g.uploaded) {
      for (const f of g.files) {
        if (!f.__uploaded) {
          await uploadOne(taskId.value, 'answer', f, g.id)
          f.__uploaded = true
        }
      }
      g.uploaded = true
    }
    evTarget.status = 'grading'
    evTarget.note = ''
    const r = await gradeStart(evId, taskId.value, g.id)
    if (!r.ok) throw new Error(r.error || '批改失败')
    g.status = 'done'
    g.note = `得分 ${r.result?.summary?.totalScore ?? '—'}`
  } catch (e) {
    g.status = 'error'
    g.note = e.message
    throw e
  }
}

onBeforeUnmount(() => { unsub && unsub() })
</script>
