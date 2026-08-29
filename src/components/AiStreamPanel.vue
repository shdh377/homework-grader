<template>
  <n-card size="small" :bordered="true">
    <template #header>
      <div class="flex gap8">
        <n-tag :type="statusType" size="small" :bordered="false">{{ statusText }}</n-tag>
        <span style="font-size: 13.5px">{{ stepText }}</span>
      </div>
    </template>
    <div ref="panelRef" class="stream-panel">{{ displayText || '等待 AI 输出…' }}</div>
  </n-card>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { NCard, NTag } from 'naive-ui'

const props = defineProps({
  text: { type: String, default: '' },
  status: { type: String, default: 'idle' }, // idle | preparing | ai | retry | done | error
  errorMsg: { type: String, default: '' }
})

const panelRef = ref(null)
const displayText = computed(() => {
  if (props.status === 'error') return props.errorMsg
  if (props.status === 'preparing') return '正在读取并预处理材料（图片压缩 / PDF 转图 / 文本提取）…'
  return props.text.slice(-4000)
})
const statusType = computed(() => ({
  idle: 'default', preparing: 'info', ai: 'info', retry: 'warning', done: 'success', error: 'error'
}[props.status] || 'default'))
const statusText = computed(() => ({
  idle: '待开始', preparing: '准备中', ai: 'AI 批改中', retry: '重试解析', done: '完成', error: '失败'
}[props.status] || props.status))
const stepText = computed(() => ({
  idle: '点击「开始批改」后，这里会实时显示 AI 的批改过程',
  preparing: '正在准备材料…',
  ai: 'AI 正在逐题批改，可实时查看输出',
  retry: '第一次输出解析失败，正在重试…',
  done: '批改完成，正在跳转到结果页…',
  error: props.errorMsg ? '批改失败' : ''
}[props.status] || ''))

watch(displayText, async () => {
  await nextTick()
  const el = panelRef.value
  if (el) el.scrollTop = el.scrollHeight
})
</script>
