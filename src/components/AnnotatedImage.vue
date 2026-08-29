<template>
  <div>
    <div class="flex spread" style="margin-bottom: 10px; flex-wrap: wrap">
      <div class="flex gap8">
        <span style="font-weight: 600">{{ title }}</span>
        <span class="muted">{{ marks.length ? `${marks.length} 个批改痕迹` : '暂无批注' }}</span>
      </div>
      <div class="flex gap8">
        <n-button v-if="marks.length" size="small" @click="resetMarks" :disabled="baking">恢复原始批注</n-button>
        <n-button v-if="marks.length" size="small" type="primary" :loading="baking" @click="bakeAndSave">
          {{ imagePath ? '重新生成图片' : '生成批改图片' }}
        </n-button>
        <n-button v-if="bakedUrl" size="small" @click="download">下载 PNG</n-button>
      </div>
    </div>

    <div v-if="!imageUrl" class="muted">预览图缺失</div>
    <div v-else class="anno-wrap" ref="wrapRef">
      <canvas ref="canvasRef" />
      <div
        v-for="(m, i) in marks" :key="i"
        class="anno-mark"
        :style="markStyle(m)"
        @mousedown="onMarkDown($event, m)"
        :title="`${MARK_LABELS[m.type] || m.type}${m.questionNo ? ' · 第' + m.questionNo + '题' : ''}（可拖动调整位置）`"
      >
        <button class="del-btn" @click.stop="removeMark(i)">✕</button>
      </div>
    </div>

    <div class="muted mt8">提示：拖动红框可微调批注位置，悬停后点 ✕ 可删除单个标记，然后点击「生成批改图片」。</div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount, computed } from 'vue'
import { NButton, useMessage } from 'naive-ui'
import { drawAnnotations, bakeAnnotatedImage, MARK_LABELS } from '../utils/annotate'
import { saveAnnotated, savePng, resUrl } from '../api'

const props = defineProps({
  taskId: String,
  imageKey: { type: String, required: true }, // 批注存储键：图片=fileId，PDF=fileId_p页码
  fileId: String,
  pageIndex: { type: Number, default: 0 },
  prePath: { type: String, required: true }, // 任务内预览图相对路径，如 pre/xxx.jpg 或 pre/xxx_p2.jpg
  fileName: String,
  annotations: { type: Array, default: () => [] },
  score: { type: Number, default: null },
  maxScore: { type: Number, default: null },
  imagePath: { type: String, default: null }
})

const message = useMessage()
const emit = defineEmits(['saved'])
const canvasRef = ref(null)
const wrapRef = ref(null)
const marks = ref([])
const bakedUrl = ref(props.imagePath ? resUrl(props.taskId, props.imagePath) : null)
const baking = ref(false)
const imageUrl = computed(() => resUrl(props.taskId, props.prePath))

const title = computed(() => props.fileName || '作答图')

watch(() => [props.annotations, imageUrl.value], () => {
  marks.value = (props.annotations || []).map(a => ({ ...a }))
  render()
}, { immediate: true, deep: false })

onMounted(() => render())

async function render() {
  const canvas = canvasRef.value
  if (!canvas) return
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
    drawAnnotations(ctx, canvas.width, canvas.height, marks.value, { score: props.score, maxScore: props.maxScore })
  }
  img.src = imageUrl.value
}

function markStyle(m) {
  return {
    left: m.x / 10 + '%',
    top: m.y / 10 + '%',
    width: Math.max(m.w || 40, 24) / 10 + '%',
    height: Math.max(m.h || 40, 24) / 10 + '%'
  }
}

// ---------- 拖动 ----------
let dragging = null
function onMarkDown(e, m) {
  e.preventDefault()
  const wrap = wrapRef.value
  if (!wrap) return
  dragging = { m, startX: e.clientX, startY: e.clientY, origX: m.x, origY: m.y, rect: wrap.getBoundingClientRect() }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
}
function onMove(e) {
  if (!dragging) return
  const { m, startX, startY, origX, origY, rect } = dragging
  const dx = (e.clientX - startX) / rect.width * 1000
  const dy = (e.clientY - startY) / rect.height * 1000
  m.x = Math.min(980, Math.max(0, Math.round(origX + dx)))
  m.y = Math.min(980, Math.max(0, Math.round(origY + dy)))
}
function onUp() {
  dragging = null
  window.removeEventListener('mousemove', onMove)
  window.removeEventListener('mouseup', onUp)
}
onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onMove)
  window.removeEventListener('mouseup', onUp)
})

function removeMark(i) {
  marks.value.splice(i, 1)
  render()
}
function resetMarks() {
  marks.value = (props.annotations || []).map(a => ({ ...a }))
  render()
}

async function bake() {
  return bakeAnnotatedImage(imageUrl.value, marks.value, { score: props.score, maxScore: props.maxScore })
}

async function bakeAndSave() {
  baking.value = true
  try {
    const { dataUrl } = await bake()
    const entry = await saveAnnotated(props.taskId, {
      key: props.imageKey,
      fileId: props.fileId,
      pageIndex: props.pageIndex || 0,
      dataUrl,
      annotations: null // 保留主进程已有的完整批注（含其他页）
    })
    bakedUrl.value = dataUrl
    emit('saved', entry)
    message.success('批改图片已生成并保存')
  } catch (e) {
    message.error('生成失败：' + e.message)
  } finally {
    baking.value = false
  }
}

async function download() {
  try {
    let dataUrl = bakedUrl.value
    if (!dataUrl || bakedUrl.value.startsWith('res://')) dataUrl = (await bake()).dataUrl
    const name = `${props.fileName || '作答图'}-批改痕迹.png`
    const r = await savePng(dataUrl, name)
    if (r.ok) message.success('已保存：' + r.filePath)
  } catch (e) {
    message.error('下载失败：' + e.message)
  }
}
</script>
