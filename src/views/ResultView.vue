<template>
  <div class="page">
    <div v-if="loading" style="padding: 60px; text-align: center"><n-spin size="large" /></div>

    <template v-else-if="task">
      <div class="flex spread" style="margin-bottom: 14px; flex-wrap: wrap">
        <div>
          <h1 class="page-title">{{ viewTitle }}</h1>
          <div class="flex gap8 mt8" style="flex-wrap: wrap">
            <span class="chip">📚 {{ task.meta?.subject || '—' }}</span>
            <span class="chip" v-if="task.meta?.stage">{{ task.meta.stage }}</span>
            <span class="chip">{{ task.meta?.mode === 'precise' ? '精批' : '普通批改' }}</span>
            <span class="chip" v-if="task.meta?.standardName">📐 {{ task.meta.standardName }}</span>
          </div>
        </div>
        <div class="flex gap8" style="flex-wrap: wrap">
          <n-button v-if="isBatch && studentId" @click="$router.replace(`/result/${taskId}`)">← 返回汇总</n-button>
          <n-button @click="openSaveStandard" :disabled="!result && !isBatch">💾 保存为批改标准</n-button>
          <n-button @click="reExport('pdf')" :loading="exporting === 'pdf'" :disabled="!result && !isBatch">导出 PDF</n-button>
          <n-button type="primary" @click="reExport('word')" :loading="exporting === 'word'" :disabled="!result && !isBatch">导出 Word</n-button>
        </div>
      </div>

      <!-- 批量汇总视图 -->
      <div v-if="isBatch && !studentId" class="card">
        <div class="card-title">
          👥 学生成绩汇总
          <n-button size="small" type="primary" style="margin-left:auto" @click="exportExcelFile" :loading="exporting === 'excel'">
            导出 Excel 成绩表
          </n-button>
        </div>
        <n-table :bordered="false" :single-line="false" size="small">
          <thead><tr><th>学生</th><th>得分</th><th>正确率</th><th>主要问题</th><th>状态</th><th style="width:120px">操作</th></tr></thead>
          <tbody>
            <tr v-for="st in task.students || []" :key="st.id">
              <td style="font-weight:600">{{ st.name }}</td>
              <td>{{ rOf(st.id)?.summary?.totalScore ?? '—' }}<span class="muted" v-if="rOf(st.id)?.summary?.maxScore != null"> / {{ rOf(st.id).summary.maxScore }}</span></td>
              <td>{{ accText(st.id) }}</td>
              <td style="max-width: 380px">
                <span class="muted">{{ issueText(st.id) }}</span>
              </td>
              <td><n-tag size="small" :bordered="false" :type="rOf(st.id) ? 'success' : 'warning'">{{ rOf(st.id) ? '已批改' : '未批改' }}</n-tag></td>
              <td>
                <n-button text type="primary" size="small" :disabled="!rOf(st.id)" @click="$router.replace(`/result/${taskId}?student=${st.id}`)">查看详情</n-button>
              </td>
            </tr>
            <tr v-if="!(task.students || []).length"><td colspan="6" class="muted" style="text-align:center;padding:24px">暂无学生</td></tr>
          </tbody>
        </n-table>
      </div>

      <!-- 单份 / 单个学生结果 -->
      <template v-else-if="result">
        <div class="card">
          <div class="result-hero">
            <div class="hero-score">
              <div class="big">{{ summary.totalScore ?? '—' }}<small v-if="summary.maxScore != null"> / {{ summary.maxScore }}</small></div>
              <div class="lbl">总分</div>
            </div>
            <n-progress type="circle" :percentage="accPct" :stroke-width="10" style="flex:none">
              {{ accPct }}%
            </n-progress>
            <div style="flex: 1; min-width: 240px">
              <div style="font-size: 14px; line-height: 1.7">{{ summary.comment }}</div>
              <div class="muted mt8">{{ summary.correctCount ?? '—' }} / {{ summary.questionCount ?? '—' }} 题正确 · 批改时间 {{ fmtTime(result.gradedAt) }}</div>
            </div>
          </div>
        </div>

        <n-tabs type="line" style="margin-top: 16px" v-model:value="tab">
          <n-tab-pane name="questions" tab="逐题批改">
            <n-alert v-if="unresolvedQuestions.length" type="warning" :bordered="false" style="margin-bottom: 12px">
              有 {{ unresolvedQuestions.length }} 道题的分值未能从材料中识别，尚未批改分值（仅作解析）。
              <n-button size="small" type="primary" style="margin-left: 8px" @click="showResolve = true">去设置分值</n-button>
            </n-alert>
            <n-empty v-if="!(result.questions || []).length" description="AI 未识别出题目" style="padding: 40px" />
            <QuestionCard v-for="(q, i) in result.questions || []" :key="i" :q="q" :idx="i" />
          </n-tab-pane>

          <n-tab-pane name="annotated" tab="原卷与批改痕迹">
            <div v-if="imageItems.length === 0" class="muted" style="padding: 30px 0">
              本次作答没有图片类材料（图片/PDF），无法生成批改痕迹。
            </div>
            <template v-else>
              <div v-if="bakingNote" class="muted" style="margin-bottom: 10px">⏳ {{ bakingNote }}</div>
              <div class="card" v-for="item in imageItems" :key="item.key" style="margin-bottom: 14px; overflow-x: auto">
                <AnnotatedImage
                  :task-id="taskId"
                  :image-key="item.key"
                  :file-id="item.fileId"
                  :page-index="item.pageIndex"
                  :pre-path="item.prePath"
                  :file-name="item.fileName"
                  :annotations="item.marks"
                  :score="item.first ? summary.totalScore : null"
                  :max-score="item.first ? summary.maxScore : null"
                  :image-path="item.imagePath"
                  @saved="onAnnotatedSaved(item.key, $event)"
                />
              </div>
            </template>
          </n-tab-pane>

          <n-tab-pane name="overall" tab="综合评价">
            <div class="card">
              <div class="card-title">✨ 亮点</div>
              <ul><li v-for="(s, i) in summary.strengths || []" :key="i" style="color: var(--ok)">{{ s }}</li></ul>
              <div class="card-title" style="margin-top: 16px">⚠️ 不足</div>
              <ul><li v-for="(s, i) in summary.weaknesses || []" :key="i" style="color: var(--danger)">{{ s }}</li></ul>
              <div class="card-title" style="margin-top: 16px">💡 学习建议</div>
              <ul><li v-for="(s, i) in summary.suggestions || []" :key="i">{{ s }}</li></ul>
            </div>
            <div class="card">
              <div class="card-title">📐 本次评分标准</div>
              <div v-for="(r, i) in summary.scoringCriteria || []" :key="i" class="std-rule">
                <span class="idx">{{ i + 1 }}</span><span class="txt">{{ r }}</span>
              </div>
              <div v-if="!(summary.scoringCriteria || []).length" class="muted">AI 未总结评分标准</div>
            </div>
          </n-tab-pane>

          <n-tab-pane name="materials" tab="原始材料">
            <div class="card" v-for="f in scopeFiles" :key="f.id" style="margin-bottom: 12px">
              <div class="card-title">{{ roleLabel(f.role) }} · {{ f.name }}</div>
              <template v-if="f.kind === 'image' || f.kind === 'pdf'">
                <n-image
                  v-for="i in imageCountOf(f)" :key="i"
                  :src="resUrl(taskId, f.kind === 'image' ? `pre/${f.id}.jpg` : `pre/${f.id}_p${i}.jpg`)"
                  style="max-height: 420px; border-radius: 8px; margin-right: 10px"
                />
              </template>
              <pre v-else-if="f.text" class="stream-panel" style="max-height: 300px">{{ f.text.slice(0, 3000) }}</pre>
              <div v-else class="muted">（无预览）</div>
            </div>
            <n-empty v-if="!scopeFiles.length" description="没有材料文件" style="padding: 30px" />
          </n-tab-pane>
        </n-tabs>

        <!-- 重新批改（仅单份） -->
        <div class="flex mt16" style="justify-content: space-between">
          <n-button quaternary type="error" @click="regrade" v-if="!isBatch">🔄 重新批改</n-button>
          <span></span>
        </div>
        <n-modal v-model:show="showRegrade" preset="card" title="重新批改" style="width: 720px">
          <AiStreamPanel :text="regradeText" :status="regradeStatus" :error-msg="regradeError" />
          <template #footer>
            <div class="flex" style="justify-content: flex-end">
              <n-button type="primary" :disabled="regradeStatus !== 'done'" @click="finishRegrade">查看新结果</n-button>
            </div>
          </template>
        </n-modal>
      </template>

      <n-empty v-else description="该任务还没有批改结果" style="padding: 60px" />
    </template>
    <n-empty v-else description="任务不存在或已删除" style="padding: 60px" />

    <SaveStandardModal v-model:show="showSaveStd" :initial="stdInitial" @saved="onStdSaved" />
    <ScoreResolveModal v-model:show="showResolve" :questions="unresolvedQuestions" @confirm="applyResolve" />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import {
  NButton, NTabs, NTabPane, NTable, NTag, NCard, NEmpty, NProgress, NImage, NModal, NSpin, NAlert, useMessage, useDialog
} from 'naive-ui'
import QuestionCard from '../components/QuestionCard.vue'
import AnnotatedImage from '../components/AnnotatedImage.vue'
import AiStreamPanel from '../components/AiStreamPanel.vue'
import SaveStandardModal from '../components/SaveStandardModal.vue'
import ScoreResolveModal from '../components/ScoreResolveModal.vue'
import { settings, standards, refreshTasks } from '../store'
import { getTask, gradeStart, onAiEvent, exportWord, exportPdf, exportExcel, saveAnnotated, resUrl } from '../api'
import { bakeAnnotatedImage } from '../utils/annotate'

const route = useRoute()
const message = useMessage()
const dialog = useDialog()

const taskId = computed(() => route.params.taskId)
const studentId = computed(() => route.query.student || null)
const task = ref(null)
const loading = ref(true)
const tab = ref('questions')
const exporting = ref(null)
const bakingNote = ref('')
const showSaveStd = ref(false)
const stdInitial = ref(null)

const isBatch = computed(() => task.value?.type === 'batch')
const result = computed(() => {
  if (!task.value) return null
  return studentId.value ? task.value.resultsByStudent?.[studentId.value] : task.value.result
})
const summary = computed(() => result.value?.summary || {})
const viewTitle = computed(() => {
  if (!task.value) return ''
  const base = task.value.meta?.title || '批改结果'
  if (isBatch.value && studentId.value) {
    return `${base} · ${task.value.students?.find(s => s.id === studentId.value)?.name || ''}`
  }
  return base
})
const accPct = computed(() => {
  const s = summary.value
  if (typeof s.totalScore === 'number' && typeof s.maxScore === 'number' && s.maxScore > 0) {
    return Math.min(100, Math.round(s.totalScore / s.maxScore * 100))
  }
  const q = s.questionCount
  if (q && typeof s.correctCount === 'number') return Math.round(s.correctCount / q * 100)
  return 0
})

const rOf = sid => task.value?.resultsByStudent?.[sid] || null
const accText = sid => {
  const s = rOf(sid)?.summary
  if (s?.questionCount) return `${s.correctCount ?? '—'}/${s.questionCount}`
  return '—'
}
const issueText = sid => {
  const r = rOf(sid)
  if (!r) return '—'
  const bad = (r.questions || []).filter(q => q.correct === false)
  if (bad.length) return bad.slice(0, 3).map(q => `第${q.no}题 ${q.errorType && q.errorType !== '无' ? '（' + q.errorType + '）' : ''}`).join('、')
  return r.summary?.comment?.slice(0, 40) || '—'
}
const fmtTime = ts => ts ? new Date(ts).toLocaleString('zh-CN') : ''
const roleLabel = r => ({ question: '题目', reference: '参考答案', answer: '学生作答', sample: '样本' }[r] || r)

// 作答图片条目（含批注）
const imageItems = computed(() => {
  if (!task.value) return []
  const files = (task.value.files || []).filter(f =>
    (f.kind === 'image' || f.kind === 'pdf') &&
    f.role === 'answer' &&
    (studentId.value ? f.studentId === studentId.value : !f.studentId)
  )
  const items = []
  for (const f of files) {
    const n = f.kind === 'image' ? 1 : (f.pages || 0)
    for (let i = 0; i < n; i++) {
      const key = f.kind === 'pdf' ? `${f.id}_p${i}` : f.id
      const ann = task.value.annotated?.[key]
      items.push({
        key, fileId: f.id, pageIndex: f.kind === 'pdf' ? i : 0,
        prePath: f.kind === 'image' ? `pre/${f.id}.jpg` : `pre/${f.id}_p${i + 1}.jpg`,
        fileName: f.name + (f.kind === 'pdf' ? ` 第${i + 1}页` : ''),
        marks: ann?.annotations || [],
        imagePath: ann?.imagePath || null
      })
    }
  }
  items.forEach((it, i) => { it.first = i === 0 })
  return items
})

const scopeFiles = computed(() => {
  if (!task.value) return []
  return (task.value.files || []).filter(f =>
    studentId.value ? (!f.studentId || f.studentId === studentId.value) : !f.studentId
  )
})
const imageCountOf = f => f.kind === 'image' ? 1 : (f.pages || 0)

async function load() {
  loading.value = true
  try {
    task.value = await getTask(taskId.value)
    autoBake()
    maybeResolve()
  } finally {
    loading.value = false
  }
}

// ---------- 分值确认（精批模式下分值未识别的题目） ----------
const showResolve = ref(false)
const unresolvedQuestions = computed(() =>
  (result.value?.questions || []).filter(q => q && q.maxScore == null && q.noScore !== true)
)
function maybeResolve() {
  if (task.value?.meta?.mode !== 'precise') return
  if (unresolvedQuestions.value.length) showResolve.value = true
}
function scoreFromRatio(ms, ratio) {
  return Math.round(ms * ratio / 10) / 10
}
async function applyResolve({ choice, values }) {
  const r = result.value
  if (!r) return
  const qs = r.questions || []
  let qi = 0
  for (const q of qs) {
    if (!(q && q.maxScore == null && q.noScore !== true)) continue
    if (choice === 'none') {
      q.score = null
      q.maxScore = null
      q.noScore = true
    } else {
      const ms = choice === 'ai' ? (q.maxScoreGuess != null ? q.maxScoreGuess : 5) : values[qi]
      if (ms != null && ms > 0) {
        q.maxScore = ms
        if (typeof q.ratio === 'number') {
          q.score = scoreFromRatio(ms, q.ratio)
        } else if (typeof q.score !== 'number' || q.score > ms) {
          q.score = null
        }
      }
    }
    qi++
  }
  // 重算总分：仅统计参与批改分值的题目
  const scored = qs.filter(q => q.noScore !== true)
  const total = scored.reduce((a, q) => a + (typeof q.score === 'number' ? q.score : 0), 0)
  const max = scored.reduce((a, q) => a + (typeof q.maxScore === 'number' ? q.maxScore : 0), 0)
  r.summary = {
    ...r.summary,
    totalScore: total > 0 || scored.some(q => typeof q.score === 'number') ? Math.round(total * 10) / 10 : null,
    maxScore: max > 0 ? max : null
  }
  const plain = JSON.parse(JSON.stringify(r))
  try {
    if (isBatch.value && studentId.value) {
      const map = { ...(task.value.resultsByStudent || {}), [studentId.value]: plain }
      await window.api.updateTask(taskId.value, { resultsByStudent: map })
    } else {
      await window.api.updateTask(taskId.value, { result: plain })
    }
    message.success('题目分值已更新')
    await load()
  } catch (e) {
    message.error('保存失败：' + e.message)
  }
}

onMounted(load)
watch(() => [taskId.value, studentId.value], load)

// 自动生成未烘焙的批改图片（供导出与下载直接使用）
async function autoBake() {
  const t = task.value
  if (!t) return
  const pending = imageItems.value.filter(it => it.marks.length && !it.imagePath)
  if (!pending.length) return
  for (let i = 0; i < pending.length; i++) {
    const it = pending[i]
    bakingNote.value = `正在生成批改痕迹图片（${i + 1}/${pending.length}）…`
    try {
      const { dataUrl } = await bakeAnnotatedImage(
        resUrl(taskId.value, it.prePath), it.marks,
        { score: it.first ? summary.value.totalScore : null, maxScore: it.first ? summary.value.maxScore : null }
      )
      const saved = await saveAnnotated(taskId.value, {
        key: it.key, fileId: it.fileId, pageIndex: it.pageIndex, dataUrl, annotations: null
      })
      it.imagePath = saved.imagePath
    } catch (e) {
      console.warn('自动生成批改图失败', e)
    }
  }
  bakingNote.value = ''
}

function onAnnotatedSaved(key, payload) {
  const it = imageItems.value.find(x => x.key === key)
  if (it) it.imagePath = payload?.imagePath || it.imagePath
}

// ---------- 导出 ----------
async function reExport(kind) {
  exporting.value = kind
  try {
    const fn = kind === 'word' ? exportWord : exportPdf
    const r = await fn(taskId.value, studentId.value)
    if (r.ok) message.success('已导出：' + r.filePath)
  } catch (e) {
    message.error('导出失败：' + e.message)
  } finally {
    exporting.value = null
  }
}
async function exportExcelFile() {
  exporting.value = 'excel'
  try {
    const r = await exportExcel(taskId.value)
    if (r.ok) message.success('已导出：' + r.filePath)
  } catch (e) {
    message.error('导出失败：' + e.message)
  } finally {
    exporting.value = null
  }
}

// ---------- 保存标准 ----------
function openSaveStandard() {
  if (!result.value) return
  const rules = (summary.value.scoringCriteria || []).map(t => ({ text: t, enabled: true }))
  if (!rules.length) {
    (result.value?.questions || []).forEach(q => {
      if (q.maxScore != null) rules.push({ text: `第${q.no}题满分 ${q.maxScore} 分`, enabled: true })
    })
  }
  const cat = standards.categories.find(c => c.name === task.value.meta?.subject)
  stdInitial.value = {
    name: `${task.value.meta?.subject || ''}${task.value.meta?.title ? '·' + task.value.meta.title : ''}标准`.slice(0, 40),
    categoryId: cat?.id || standards.categories[0]?.id,
    rules, source: 'task'
  }
  showSaveStd.value = true
}
function onStdSaved() { refreshTasks() }

// ---------- 重新批改（单份） ----------
const showRegrade = ref(false)
const regradeText = ref('')
const regradeStatus = ref('idle')
const regradeError = ref('')
let unsubRe = null

function regrade() {
  dialog.warning({
    title: '重新批改',
    content: '将用相同材料重新调用 AI 批改，当前结果会被覆盖。继续吗？',
    positiveText: '重新批改',
    negativeText: '取消',
    onPositiveClick: async () => {
      showRegrade.value = true
      regradeStatus.value = 'ai'
      regradeText.value = ''
      const eventId = 'r' + Date.now()
      unsubRe && unsubRe()
      unsubRe = onAiEvent(data => {
        if (data.eventId !== eventId) return
        if (data.type === 'delta') regradeText.value = data.data.full
      })
      const r = await gradeStart(eventId, taskId.value)
      if (r.ok) {
        regradeStatus.value = 'done'
        task.value = await getTask(taskId.value)
        autoBake()
        maybeResolve()
      } else {
        regradeStatus.value = 'error'
        regradeError.value = r.error || '失败'
      }
    }
  })
}
function finishRegrade() {
  showRegrade.value = false
  tab.value = 'questions'
  refreshTasks()
}
</script>
