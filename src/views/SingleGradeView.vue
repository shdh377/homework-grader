<template>
  <div class="page">
    <h1 class="page-title">单份批改</h1>
    <div class="page-sub">上传题目、参考答案与学生作答，AI 逐题批改</div>

    <n-steps :current="step" size="small" style="margin-bottom: 20px; max-width: 560px">
      <n-step title="基本信息" />
      <n-step title="上传材料" />
      <n-step title="AI 批改" />
    </n-steps>

    <!-- 步骤 1：基本信息 -->
    <div class="card" v-if="step === 1">
      <n-form label-placement="left" label-width="110">
        <n-form-item label="任务名称">
          <n-input v-model:value="meta.title" :placeholder="autoTitle" maxlength="50" />
        </n-form-item>
        <n-form-item label="学科">
          <n-select v-model:value="meta.subject" :options="SUBJECTS" placeholder="选择学科" style="width: 200px" />
        </n-form-item>
        <n-form-item label="学段">
          <n-select v-model:value="meta.stage" :options="STAGES" placeholder="选择学段" style="width: 200px" />
        </n-form-item>
        <n-form-item label="批改模式">
          <n-radio-group v-model:value="meta.mode">
            <n-radio-button value="normal">普通批改 <span class="muted">快速判对错</span></n-radio-button>
            <n-radio-button value="precise">精批 <span class="muted">逐题详细讲解</span></n-radio-button>
          </n-radio-group>
        </n-form-item>
        <n-form-item label="批改标准">
          <div style="width: 100%">
            <n-select
              v-model:value="meta.standardId" clearable placeholder="不使用（按学科通用标准）"
              :options="standardOptions" style="max-width: 420px"
            />
            <div v-if="selectedStdPref" class="muted mt8" style="font-size: 12.5px">
              🎯 偏好：{{ selectedStdPref }}
            </div>
            <div class="muted mt8">
              在「批改标准库」可上传已批改作业/智学网结果提炼老师的批改偏好（重过程/重思维/重答案）与规则，批改口径更一致
              <n-button text type="primary" size="tiny" @click="$router.push('/standards')">去管理 →</n-button>
            </div>
          </div>
        </n-form-item>
        <n-form-item label="原卷批改痕迹">
          <div class="flex gap12">
            <n-switch v-model:value="meta.useAnnotations" />
            <span class="muted">在学生作答图片上生成红笔批改痕迹（需要图片类材料）</span>
          </div>
        </n-form-item>
        <n-form-item label="附加要求">
          <n-input v-model:value="meta.extra" type="textarea" :rows="2"
            placeholder="可选。如：重点检查步骤分；书写不规范要提醒；作文按中考标准评分" />
        </n-form-item>
      </n-form>
      <div class="flex" style="justify-content: flex-end">
        <n-button type="primary" size="large" @click="step = 2">下一步：上传材料 →</n-button>
      </div>
    </div>

    <!-- 步骤 2：上传材料 -->
    <template v-if="step === 2">
      <div class="card">
        <FileDropZone title="学生作答" required hint="作业照片 / 扫描件 / PDF / 文档" :entries="answerEntries" @files="f => onFiles('answer', f)" @remove="id => onRemove(answerEntries, id)" />
        <n-divider style="margin: 18px 0" />
        <FileDropZone title="题目" hint="试卷 / 题目图片，帮助 AI 分题" :entries="questionEntries" @files="f => onFiles('question', f)" @remove="id => onRemove(questionEntries, id)" />
        <n-divider style="margin: 18px 0" />
        <FileDropZone title="参考答案" hint="提供后可自动打分" :entries="refEntries" @files="f => onFiles('reference', f)" @remove="id => onRemove(refEntries, id)" />
      </div>
      <div class="flex spread mt16">
        <n-button @click="step = 1">← 上一步</n-button>
        <n-button type="primary" size="large" :disabled="!answerEntries.length" @click="startGrading">
          🚀 开始批改（{{ answerEntries.length }} 个作答文件）
        </n-button>
      </div>
    </template>

    <!-- 步骤 3：批改中 -->
    <template v-if="step === 3">
      <n-card>
        <n-progress type="line" :percentage="preparePct" :show-indicator="false" style="margin-bottom: 12px" />
        <AiStreamPanel :text="streamText" :status="gradeStatus" :error-msg="gradeError" />
        <div class="flex spread mt16">
          <span class="muted">{{ prepareText || 'AI 处理中，请稍候…' }}</span>
          <n-button v-if="gradeStatus === 'error'" type="primary" @click="retry">重试批改</n-button>
        </div>
      </n-card>
    </template>
  </div>
</template>

<script setup>
import { reactive, ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import {
  NSteps, NStep, NForm, NFormItem, NInput, NSelect, NRadioGroup, NRadioButton,
  NSwitch, NButton, NCard, NProgress, NDivider, useDialog, useMessage
} from 'naive-ui'
import FileDropZone from '../components/FileDropZone.vue'
import AiStreamPanel from '../components/AiStreamPanel.vue'
import { settings, loadStandards, standards, refreshTasks } from '../store'
import { createTask, addFileBytes, gradeStart, onAiEvent } from '../api'
import { kindOf, fileToBufB64, compressImage, renderPdfPages, makeThumb } from '../utils/preprocess'

const SUBJECTS = ['语文', '数学', '英语', '物理', '化学', '生物', '政治', '历史', '地理', '科学', '信息技术', '其他'].map(s => ({ label: s, value: s }))
const STAGES = ['小学', '初中', '高中', '大学', '其他'].map(s => ({ label: s, value: s }))

const dialog = useDialog()
const message = useMessage()
const router = useRouter()

const step = ref(1)
const meta = reactive({
  title: '', subject: '数学', stage: '初中', mode: 'precise',
  useAnnotations: false, standardId: '', extra: ''
})

const questionEntries = ref([])
const refEntries = ref([])
const answerEntries = ref([])
let uiSeq = 1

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
const autoTitle = computed(() => `${meta.subject || ''}${meta.stage || ''}作业批改 ${new Date().toLocaleDateString('zh-CN')}`)

onMounted(async () => {
  await loadStandards()
  meta.useAnnotations = !!settings.data.defaultAnnotations
  if (settings.data.defaultStandardId) meta.standardId = settings.data.defaultStandardId
})

// ---------- 上传 ----------
async function onFiles(role, files) {
  const target = role === 'answer' ? answerEntries : role === 'question' ? questionEntries : refEntries
  for (const file of files) {
    const kind = kindOf(file.name)
    if (!kind) { message.warning(`不支持的类型：${file.name}`); continue }
    const entry = reactive({ uiId: 'u' + uiSeq++, file, name: file.name, kind, thumb: null, status: 'ready', icon: { image: '🖼️', pdf: '📕', docx: '📄', txt: '📃', table: '📊' }[kind] })
    target.value.push(entry)
    makeThumb(file).then(t => { entry.thumb = t }).catch(() => {})
  }
}

function onRemove(list, uiId) {
  // 模板内联处理器传入的是已解包的数组
  const idx = list.findIndex(e => e.uiId === uiId)
  if (idx >= 0) list.splice(idx, 1)
}

// ---------- 批改 ----------
let eventId = null
let unsub = null
const gradeStatus = ref('idle')
const gradeError = ref('')
const streamText = ref('')
const prepareText = ref('')
const preparePct = ref(0)
let currentTaskId = null

function checkApi() {
  if (!settings.data.apiKey || !settings.data.model) {
    dialog.warning({
      title: '需要先配置 AI',
      content: '尚未配置 API Key 和模型，请到「设置」完成配置后再开始批改。',
      positiveText: '去设置',
      negativeText: '取消',
      onPositiveClick: () => router.push('/settings')
    })
    return false
  }
  return true
}

function subscribe() {
  unsub && unsub()
  unsub = onAiEvent(data => {
    if (data.eventId !== eventId) return
    if (data.type === 'delta') streamText.value = data.data.full
    else if (data.type === 'status' && data.data.step === 'retry') gradeStatus.value = 'retry'
  })
}

async function uploadEntries(taskId) {
  const zones = [
    ['question', questionEntries.value],
    ['reference', refEntries.value],
    ['answer', answerEntries.value]
  ]
  const total = zones.reduce((a, [, l]) => a + l.length, 0)
  let done = 0
  for (const [role, list] of zones) {
    for (const en of list) {
      prepareText.value = `上传并处理：${en.name}`
      en.status = 'uploading'
      try {
        const bufB64 = await fileToBufB64(en.file)
        const extra = {}
        if (en.kind === 'image') {
          const { dataUrl } = await compressImage(en.file)
          extra.dataUrlJpg = dataUrl
        } else if (en.kind === 'pdf') {
          extra.pdfPages = await renderPdfPages(en.file)
        }
        const saved = await addFileBytes(taskId, role, { name: en.name, bufB64 }, extra)
        en.fileId = saved.id
        en.status = 'done'
      } catch (e) {
        en.status = 'error'
        en.err = e.message
        throw new Error(`处理 ${en.name} 失败：${e.message}`)
      } finally {
        done++
        preparePct.value = Math.round(done / total * 100)
      }
    }
  }
}

async function startGrading() {
  if (!checkApi()) return
  const taskId = await runGrading()
  if (taskId) {
    message.success('批改完成')
    refreshTasks()
    router.push(`/result/${taskId}`)
  }
}

async function runGrading() {
  step.value = 3
  gradeStatus.value = 'preparing'
  gradeError.value = ''
  streamText.value = ''
  preparePct.value = 0
  prepareText.value = '创建任务…'
  try {
    if (!currentTaskId) {
      const task = await createTask({
        type: 'single',
        title: (meta.title || autoTitle.value).trim(),
        subject: meta.subject, stage: meta.stage, mode: meta.mode,
        useAnnotations: meta.useAnnotations,
        standardId: meta.standardId || '',
        standardName: standards.list.find(s => s.id === meta.standardId)?.name || '',
        extra: meta.extra
      })
      currentTaskId = task.id
    }
    await uploadEntries(currentTaskId)

    gradeStatus.value = 'ai'
    prepareText.value = ''
    eventId = 'g' + Date.now()
    subscribe()
    const r = await gradeStart(eventId, currentTaskId)
    if (!r.ok) throw new Error(r.error || '批改失败')
    gradeStatus.value = 'done'
    return currentTaskId
  } catch (e) {
    gradeStatus.value = 'error'
    gradeError.value = e.message
    return null
  }
}

function retry() {
  currentTaskId = null // 重新走一遍（任务已创建则文件会重复？见下）
  startGrading()
}

onBeforeUnmount(() => { unsub && unsub() })
</script>
