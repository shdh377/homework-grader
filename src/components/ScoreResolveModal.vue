<template>
  <n-modal
    :show="show"
    preset="card"
    title="题目分值确认"
    style="width: 640px"
    :mask-closable="false"
    @update:show="v => emit('update:show', v)"
  >
    <n-alert type="warning" :bordered="false" style="margin-bottom: 12px">
      以下 {{ questions.length }} 道题的分值<b>未能从题目 / 参考答案材料中识别</b>，请选择处理方式。
      选择「手动填写」或「由 AI 估计」后将按得分率换算得分；「仅作解析」的题目不批改分值，只给出对错与分析。
    </n-alert>

    <n-radio-group v-model:value="choice" style="margin-bottom: 12px">
      <n-radio value="manual">手动填写分值</n-radio>
      <n-radio value="ai">由 AI 估计分值</n-radio>
      <n-radio value="none">仅作解析，不批改分值</n-radio>
    </n-radio-group>

    <div class="q-list">
      <div v-for="(q, i) in questions" :key="i" class="q-row">
        <div class="q-info">
          <span class="q-no">第 {{ q.no || i + 1 }} 题</span>
          <span class="q-topic">{{ q.topic || '' }}</span>
        </div>
        <div class="q-side">
          <span v-if="typeof q.ratio === 'number'" class="muted ratio">AI 得分率 {{ q.ratio }}%</span>
          <n-input-number
            v-if="choice === 'manual'"
            v-model:value="inputs[i]"
            size="small"
            :min="0.5"
            :max="1000"
            :step="1"
            :precision="1"
            :placeholder="q.maxScoreGuess != null ? `AI 估计 ${q.maxScoreGuess} 分` : '填写分值'"
            style="width: 160px"
          />
          <n-tag v-else-if="choice === 'ai'" size="small" :bordered="false">
            估计 {{ q.maxScoreGuess != null ? q.maxScoreGuess + ' 分' : '5 分' }}
          </n-tag>
          <n-tag v-else size="small" :bordered="false" type="default">不评分</n-tag>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex" style="justify-content: flex-end; gap: 10px">
        <n-button @click="emit('update:show', false)">稍后处理</n-button>
        <n-button type="primary" :disabled="choice === 'manual' && !allFilled" @click="confirm">
          确认
        </n-button>
      </div>
    </template>
  </n-modal>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { NModal, NAlert, NRadioGroup, NRadio, NInputNumber, NButton, NTag } from 'naive-ui'

const props = defineProps({
  show: Boolean,
  // 未识别分值的题目列表 [{no, topic, maxScoreGuess, ratio, score}]
  questions: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:show', 'confirm'])

const choice = ref('manual')
const inputs = ref([])

watch(() => props.show, v => {
  if (!v) return
  choice.value = 'manual'
  inputs.value = props.questions.map(q => (q.maxScoreGuess != null ? q.maxScoreGuess : null))
})

const allFilled = computed(() => inputs.value.length > 0 && inputs.value.every(v => v != null && v > 0))

function confirm() {
  emit('confirm', { choice: choice.value, values: [...inputs.value] })
  emit('update:show', false)
}
</script>

<style scoped>
.q-list {
  max-height: 300px; overflow-y: auto; border: 1px solid var(--border, #eee);
  border-radius: 8px; padding: 4px 0;
}
.q-row {
  display: flex; align-items: center; justify-content: space-between;
  padding: 8px 14px; gap: 12px;
}
.q-row + .q-row { border-top: 1px dashed var(--border, #eee); }
.q-info { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.q-no { font-weight: 700; flex: none; }
.q-topic { color: var(--text-2, #666); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.q-side { display: flex; align-items: center; gap: 10px; flex: none; }
.ratio { font-size: 12.5px; }
</style>
