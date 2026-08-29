<template>
  <div class="q-card">
    <div class="q-head">
      <span class="q-no">第 {{ q.no || idx + 1 }} 题</span>
      <span class="q-topic">{{ q.topic }}</span>
      <n-tag :type="tagType" size="small" :bordered="false">{{ tagText }}</n-tag>
      <n-tag v-if="q.noScore" size="small" type="default" :bordered="false">仅解析 · 不评分</n-tag>
      <n-tag v-else-if="q.score != null" size="small" type="info" :bordered="false">
        {{ q.score }}<template v-if="q.maxScore != null"> / {{ q.maxScore }}</template> 分
      </n-tag>
      <n-tag v-else-if="q.maxScore == null" size="small" type="warning" :bordered="false">分值未定</n-tag>
      <n-tag v-if="q.errorType && q.errorType !== '无'" size="small" type="warning" :bordered="false">
        {{ q.errorType }}
      </n-tag>
    </div>
    <div class="q-body">
      <div v-if="q.studentAnswer" class="q-row"><span class="k">学生作答</span><span>{{ q.studentAnswer }}</span></div>
      <div v-if="q.analysis" class="q-row"><span class="k">批改分析</span><span>{{ q.analysis }}</span></div>
      <div v-if="q.correctSolution" class="q-row"><span class="k">正确解法</span><span>{{ q.correctSolution }}</span></div>
      <div v-if="q.advice" class="q-row"><span class="k">改进建议</span><span>{{ q.advice }}</span></div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { NTag } from 'naive-ui'

const props = defineProps({
  q: { type: Object, required: true },
  idx: { type: Number, default: 0 }
})

const tagType = computed(() => props.q.correct === true ? 'success' : props.q.correct === false ? 'error' : 'default')
const tagText = computed(() => {
  if (props.q.correct === true) return '✔ 正确'
  if (props.q.correct === false) return props.q.partial ? '◐ 部分正确' : '✘ 错误'
  return '— 未判定'
})
</script>
