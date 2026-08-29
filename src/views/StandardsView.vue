<template>
  <div class="page">
    <div class="flex spread" style="margin-bottom: 6px">
      <div>
        <h1 class="page-title">批改标准库</h1>
        <div class="page-sub" style="margin-bottom: 0">
          提炼老师的批改偏好（重过程 / 重思维 / 重答案）与具体规则；批改时选用某套标准，让 AI 按该老师的口径打分
        </div>
      </div>
      <div class="flex gap8">
        <n-button @click="openExtract">🧪 从样本提炼</n-button>
        <n-button type="primary" @click="createNew">＋ 新建标准</n-button>
      </div>
    </div>

    <div style="display: flex; gap: 16px; margin-top: 18px; align-items: flex-start">
      <!-- 分类 -->
      <div class="card" style="width: 220px; flex: none">
        <div class="card-title">📁 分类</div>
        <div
          v-for="c in [{ id: '', name: '全部' }, ...standards.categories]" :key="c.id || 'all'"
          class="cat-item" :class="{ active: currentCat === c.id }"
          @click="currentCat = c.id"
        >
          <span>{{ c.name }}</span>
          <span class="flex gap8">
            <span class="muted">{{ countOf(c.id) }}</span>
            <n-button v-if="c.id && deletable(c.id)" text size="tiny" type="error" @click.stop="delCategory(c)">✕</n-button>
          </span>
        </div>
        <div class="flex gap8 mt16">
          <n-input v-model:value="newCat" size="small" placeholder="新分类名" @keyup.enter="addCat" />
          <n-button size="small" @click="addCat" :disabled="!newCat.trim()">添加</n-button>
        </div>
      </div>

      <!-- 标准列表 -->
      <div style="flex: 1; min-width: 0">
        <n-empty v-if="!filtered.length" description="该分类下还没有批改标准，点击右上角「新建标准」或「从样本提炼」" style="padding: 60px 0" />
        <div v-for="s in filtered" :key="s.id" class="card std-card" style="margin-bottom: 12px">
          <div class="flex spread">
            <div>
              <div class="flex gap8">
                <span style="font-weight: 700; font-size: 15px">{{ s.name }}</span>
                <n-tag size="small" :bordered="false">{{ categoryName(s.categoryId) }}</n-tag>
                <n-tag size="small" :bordered="false" :type="sourceType(s.source)">{{ sourceText(s.source) }}</n-tag>
              </div>
              <div class="muted mt8">
                {{ (s.rules || []).length }} 条规则 · 使用 {{ s.useCount || 0 }} 次
                <template v-if="s.lastUsedAt"> · 最近使用 {{ fmtTime(s.lastUsedAt) }}</template>
              </div>
              <div v-if="prefSummary(s)" class="flex gap8 mt8" style="flex-wrap: wrap">
                <span class="muted" style="font-size: 12.5px">🎯 偏好：</span>
                <n-tag v-for="(t, i) in prefSummary(s)" :key="i" size="small" :bordered="false" type="info">{{ t }}</n-tag>
              </div>
            </div>
            <div class="flex gap8">
              <n-button size="small" @click="editStd(s)">编辑</n-button>
              <n-button size="small" type="error" ghost @click="delStd(s)">删除</n-button>
            </div>
          </div>
          <div style="margin-top: 10px">
            <div v-for="(r, i) in (s.rules || []).slice(0, 3)" :key="i" class="std-rule" :class="{ off: r.enabled === false }">
              <span class="idx">{{ i + 1 }}</span><span class="txt">{{ r.text }}</span>
            </div>
            <div v-if="(s.rules || []).length > 3" class="muted" style="margin-top: 6px">
              …还有 {{ s.rules.length - 3 }} 条，编辑查看全部
            </div>
          </div>
        </div>
      </div>
    </div>

    <SaveStandardModal v-model:show="showEdit" :initial="editInitial" :is-edit="!!editInitial?.id" />

    <!-- 样本提炼 -->
    <n-modal v-model:show="showExtract" preset="card" title="从样本提炼批改标准" style="width: 760px">
      <n-alert type="info" :bordered="false" style="margin-bottom: 14px">
        上传<b>已批改的作业</b>（照片/扫描件，含老师批改痕迹和分数）或<b>智学网导出的批改结果</b>（Excel/CSV/PDF 报告截图），
        AI 将分析该老师的<b>批改偏好</b>（重答案 / 重过程 / 重思维 / 重书写、严格程度）和具体评分规则，生成一套批改标准。
      </n-alert>
      <FileDropZone title="批改样本" :entries="sampleEntries" @files="onSampleFiles" @remove="id => onRemove(sampleEntries, id)" />

      <template v-if="extractStatus !== 'idle'">
        <div style="margin-top: 14px">
          <AiStreamPanel :text="extractText" :status="extractStatus" :error-msg="extractError" />
        </div>
      </template>

      <template #footer>
        <div class="flex spread">
          <span class="muted">{{ extractNote }}</span>
          <n-button type="primary" :loading="extractStatus === 'ai' || extractStatus === 'retry'" :disabled="!sampleEntries.length" @click="doExtract">
            开始提炼
          </n-button>
        </div>
      </template>
    </n-modal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import {
  NButton, NTag, NInput, NEmpty, NModal, NAlert, useMessage, useDialog
} from 'naive-ui'
import FileDropZone from '../components/FileDropZone.vue'
import AiStreamPanel from '../components/AiStreamPanel.vue'
import SaveStandardModal from '../components/SaveStandardModal.vue'
import { standards, loadStandards, categoryName, saveStandard, deleteStandard, addCategory, deleteCategory } from '../store'
import { extractStart, onAiEvent } from '../api'
import { kindOf, fileToBufB64, compressImage, renderPdfPages, makeThumb } from '../utils/preprocess'

const message = useMessage()
const dialog = useDialog()

const currentCat = ref('')
const newCat = ref('')
const showEdit = ref(false)
const editInitial = ref(null)

onMounted(() => loadStandards())

const filtered = computed(() =>
  standards.list.filter(s => !currentCat.value || s.categoryId === currentCat.value)
)
const countOf = catId => standards.list.filter(s => !catId || s.categoryId === catId).length
const deletable = catId => {
  const c = standards.categories.find(x => x.id === catId)
  return c && !c.builtIn && countOf(catId) === 0
}
const fmtTime = ts => ts ? new Date(ts).toLocaleDateString('zh-CN') : ''
const LV_CN = { core: '核心', important: '重要', normal: '一般', ignore: '忽略' }
const ST_CN = { strict: '严格', normal: '适中', lenient: '宽松' }
// 标准的偏好摘要 → 标签数组
function prefSummary(s) {
  const p = s.preferences
  if (!p) return []
  const out = []
  const dims = [['answer', '答案'], ['process', '过程'], ['thinking', '思维'], ['handwriting', '书写']]
  for (const [k, label] of dims) {
    const lv = p.focus?.[k]
    if (lv) out.push(`${label}·${LV_CN[lv] || lv}`)
  }
  if (p.strictness) out.push(ST_CN[p.strictness] || p.strictness)
  return out
}
const sourceText = s => ({ sample: '样本提炼', task: '批改保存', manual: '手动创建' }[s] || s)
const sourceType = s => ({ sample: 'info', task: 'success', manual: 'default' }[s] || 'default')

// ---------- 分类 ----------
async function addCat() {
  const name = newCat.value.trim()
  if (!name) return
  await addCategory(name)
  newCat.value = ''
  await loadStandards(true)
  message.success('分类已添加')
}
function delCategory(c) {
  dialog.warning({
    title: '删除分类',
    content: `确定删除分类「${c.name}」吗？`,
    positiveText: '删除',
    onPositiveClick: async () => {
      try {
        await deleteCategory(c.id)
        if (currentCat.value === c.id) currentCat.value = ''
        await loadStandards(true)
      } catch (e) {
        message.error(e.message)
      }
    }
  })
}

// ---------- 标准 ----------
function createNew() {
  editInitial.value = { name: '', categoryId: currentCat.value || standards.categories[0]?.id, rules: [], source: 'manual' }
  showEdit.value = true
}
function editStd(s) {
  editInitial.value = { ...s, rules: (s.rules || []).map(r => ({ ...r })) }
  showEdit.value = true
}
function delStd(s) {
  dialog.warning({
    title: '删除标准',
    content: `确定删除标准「${s.name}」吗？`,
    positiveText: '删除',
    onPositiveClick: async () => {
      await deleteStandard(s.id)
      await loadStandards(true)
      message.success('已删除')
    }
  })
}

// ---------- 样本提炼 ----------
const showExtract = ref(false)
const sampleEntries = ref([])
let uiSeq = 1
const extractStatus = ref('idle')
const extractText = ref('')
const extractError = ref('')
const extractNote = ref('')

function openExtract() {
  showExtract.value = true
}

async function onSampleFiles(files) {
  for (const file of files) {
    if (!kindOf(file.name)) { message.warning(`不支持的类型：${file.name}`); continue }
    const entry = reactive({ uiId: 'u' + uiSeq++, file, name: file.name, kind: kindOf(file.name), thumb: null, status: 'ready', icon: { image: '🖼️', pdf: '📕', docx: '📄', txt: '📃', table: '📊' }[kindOf(file.name)] })
    sampleEntries.value.push(entry)
    makeThumb(file).then(t => { entry.thumb = t }).catch(() => {})
  }
}
function onRemove(list, uiId) {
  // 模板内联处理器传入的是已解包的数组
  const idx = list.findIndex(e => e.uiId === uiId)
  if (idx >= 0) list.splice(idx, 1)
}

async function doExtract() {
  extractStatus.value = 'preparing'
  extractError.value = ''
  extractText.value = ''
  extractNote.value = '读取样本中…'
  try {
    const samples = []
    for (const en of sampleEntries.value) {
      const s = { name: en.name }
      const kind = kindOf(en.name)
      if (kind === 'image') {
        s.dataUrlJpg = (await compressImage(en.file)).dataUrl
      } else if (kind === 'pdf') {
        s.pdfPages = await renderPdfPages(en.file)
      } else {
        s.bufB64 = await fileToBufB64(en.file)
      }
      samples.push(s)
    }
    extractNote.value = ''
    extractStatus.value = 'ai'
    const evId = 'e' + Date.now()
    const unsub = onAiEvent(data => {
      if (data.eventId !== evId) return
      if (data.type === 'delta') extractText.value = data.data.full
      if (data.type === 'status' && data.data.step === 'retry') extractStatus.value = 'retry'
    })
    try {
      const r = await extractStart(evId, samples)
      if (!r.ok) throw new Error(r.error || '提炼失败')
      extractStatus.value = 'done'
      const data = r.data
      showExtract.value = false
      sampleEntries.value = []
      const cat = standards.categories.find(c => c.name === data.category)
      editInitial.value = {
        name: data.name || '提炼的批改标准',
        categoryId: cat?.id || standards.categories[0]?.id,
        rules: (data.rules || []).map(t => ({ text: t, enabled: true })),
        preferences: data.preferences || null,
        source: 'sample',
        __summary: data.summary
      }
      if (data.summary) {
        dialog.success({
          title: '提炼完成',
          content: data.summary,
          positiveText: '查看并保存标准',
          onPositiveClick: () => { showEdit.value = true }
        })
      } else {
        showEdit.value = true
      }
    } finally {
      unsub()
    }
  } catch (e) {
    extractStatus.value = 'error'
    extractError.value = e.message
  }
}
</script>

<style scoped>
.cat-item {
  display: flex; align-items: center; justify-content: space-between;
  padding: 9px 12px; border-radius: 8px; cursor: pointer;
  font-size: 13.5px; color: var(--text-2);
}
.cat-item:hover { background: var(--primary-soft); color: var(--primary); }
.cat-item.active { background: var(--primary-soft); color: var(--primary); font-weight: 600; }
</style>
