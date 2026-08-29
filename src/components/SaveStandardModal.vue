<template>
  <n-modal
    v-model:show="visible"
    preset="card"
    :title="isEdit ? '编辑批改标准' : '保存为批改标准'"
    style="width: 680px"
  >
    <n-form label-placement="left" label-width="86">
      <n-form-item label="标准名称" required>
        <n-input v-model:value="form.name" placeholder="如：初一数学·张老师标准" maxlength="40" />
      </n-form-item>
      <n-form-item label="所属分类">
        <n-select v-model:value="form.categoryId" :options="categoryOptions" placeholder="选择分类" />
      </n-form-item>
      <n-form-item label="来源">
        <n-tag size="small" :bordered="false">{{ sourceLabel }}</n-tag>
      </n-form-item>

      <n-form-item label="批改偏好">
        <div style="width: 100%">
          <div class="pref-hint">批改偏好决定评分权重侧重，是标准的核心；适配老师的批改习惯（如注重过程书写 / 注重大题思维 / 注重答案）</div>
          <div v-for="d in FOCUS_DIMS" :key="d.key" class="pref-row">
            <span class="pref-label" :title="d.desc">{{ d.label }}</span>
            <n-select
              v-model:value="form.preferences.focus[d.key]"
              size="small"
              clearable
              :options="LEVEL_OPTIONS"
              placeholder="不设置"
              style="width: 180px"
            />
          </div>
          <div class="pref-row">
            <span class="pref-label">严格程度</span>
            <n-select
              v-model:value="form.preferences.strictness"
              size="small"
              clearable
              :options="STRICT_OPTIONS"
              placeholder="不设置"
              style="width: 180px"
            />
          </div>
          <n-input
            v-model:value="form.preferences.notes"
            type="textarea"
            size="small"
            rows="2"
            placeholder="偏好补充说明：批语风格、扣分习惯等（可选）"
            style="margin-top: 8px"
          />
        </div>
      </n-form-item>

      <n-form-item label="具体规则">
        <div style="width: 100%">
          <div v-for="(r, i) in form.rules" :key="i" class="std-rule" :class="{ off: !r.enabled }">
            <span class="idx">{{ i + 1 }}</span>
            <n-input v-model:value="r.text" size="small" style="flex:1" :disabled="!r.enabled" />
            <n-switch v-model:value="r.enabled" size="small" />
            <n-button quaternary size="tiny" type="error" @click="form.rules.splice(i, 1)">删</n-button>
          </div>
          <div class="flex gap8 mt8">
            <n-input v-model:value="newRule" placeholder="输入一条具体规则（如分值、扣分习惯），回车添加" size="small" @keyup.enter="addRule" style="flex:1" />
            <n-button size="small" @click="addRule" :disabled="!newRule.trim()">添加</n-button>
          </div>
          <div class="pref-hint" style="margin-top: 6px">具体规则可留空；偏好与规则至少设置一项</div>
        </div>
      </n-form-item>
    </n-form>
    <template #footer>
      <div class="flex" style="justify-content: flex-end; gap: 10px">
        <n-button @click="visible = false">取消</n-button>
        <n-button type="primary" :disabled="!canSave" @click="save">
          保存到标准库
        </n-button>
      </div>
    </template>
  </n-modal>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { NModal, NForm, NFormItem, NInput, NSelect, NButton, NSwitch, NTag, useMessage } from 'naive-ui'
import { saveStandard, standards } from '../store'

const props = defineProps({
  show: Boolean,
  initial: { type: Object, default: null },
  isEdit: Boolean
})
const emit = defineEmits(['update:show', 'saved'])

const message = useMessage()
const visible = computed({
  get: () => props.show,
  set: v => emit('update:show', v)
})

const FOCUS_DIMS = [
  { key: 'answer', label: '答案正确性', desc: '最终答案对错' },
  { key: 'process', label: '解题过程', desc: '步骤完整性与过程分' },
  { key: 'thinking', label: '思维与方法', desc: '大题的思路、方法选择与推理' },
  { key: 'handwriting', label: '书写与表达', desc: '卷面、书写规范、语言表达' }
]
const LEVEL_OPTIONS = [
  { label: '核心（评分主导）', value: 'core' },
  { label: '重要', value: 'important' },
  { label: '一般', value: 'normal' },
  { label: '不作要求', value: 'ignore' }
]
const STRICT_OPTIONS = [
  { label: '严格扣分', value: 'strict' },
  { label: '适中', value: 'normal' },
  { label: '宽松给分', value: 'lenient' }
]
// 兼容 AI 提炼直接输出的中文档位
const LV_MAP = { 核心: 'core', 重要: 'important', 一般: 'normal', 不作要求: 'ignore' }
const ST_MAP = { 严格: 'strict', 适中: 'normal', 宽松: 'lenient' }

const form = reactive({
  id: null, name: '', categoryId: null, rules: [], source: 'manual',
  preferences: { focus: { answer: null, process: null, thinking: null, handwriting: null }, strictness: null, notes: '' }
})
const newRule = ref('')

const categoryOptions = computed(() => standards.categories.map(c => ({ label: c.name, value: c.id })))
const sourceLabel = computed(() => ({ sample: '样本提炼', task: '批改任务保存', manual: '手动创建' }[form.source] || '手动创建'))
const hasPref = computed(() =>
  FOCUS_DIMS.some(d => form.preferences.focus[d.key]) || form.preferences.strictness || (form.preferences.notes || '').trim()
)
const canSave = computed(() => !!form.name.trim() && (form.rules.length > 0 || hasPref.value))

watch(visible, v => {
  if (!v) return
  const ini = props.initial || {}
  form.id = ini.id || null
  form.name = ini.name || ''
  form.categoryId = ini.categoryId || standards.categories[0]?.id
  form.source = ini.source || 'manual'
  form.rules = (ini.rules || []).map(r => typeof r === 'string' ? { text: r, enabled: true } : { ...r })
  const p = ini.preferences || {}
  const f = p.focus || {}
  form.preferences = {
    focus: {
      answer: LV_MAP[f.answer] || f.answer || null,
      process: LV_MAP[f.process] || f.process || null,
      thinking: LV_MAP[f.thinking] || f.thinking || null,
      handwriting: LV_MAP[f.handwriting] || f.handwriting || null
    },
    strictness: ST_MAP[p.strictness] || p.strictness || null,
    notes: p.notes || ''
  }
})

function addRule() {
  const t = newRule.value.trim()
  if (!t) return
  form.rules.push({ text: t, enabled: true })
  newRule.value = ''
}

async function save() {
  const prefs = { focus: { ...form.preferences.focus }, strictness: form.preferences.strictness, notes: form.preferences.notes.trim() }
  // reactive Proxy 不能直接过 IPC 结构化克隆，先转纯对象
  const payload = JSON.parse(JSON.stringify({
    id: form.id || undefined,
    name: form.name.trim(),
    categoryId: form.categoryId,
    source: form.source,
    preferences: hasPref.value ? prefs : null,
    rules: form.rules
  }))
  const saved = await saveStandard(payload)
  message.success('批改标准已保存')
  visible.value = false
  emit('saved', saved)
}
</script>

<style scoped>
.pref-hint {
  font-size: 12px; color: var(--text-3, #999); margin-bottom: 8px; line-height: 1.5;
}
.pref-row {
  display: flex; align-items: center; gap: 10px; margin-bottom: 6px;
}
.pref-label {
  width: 84px; font-size: 13px; color: var(--text-2, #666); flex: none;
}
</style>
