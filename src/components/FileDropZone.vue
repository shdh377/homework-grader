<template>
  <div>
    <div class="flex spread" style="margin-bottom: 8px">
      <div class="flex gap8">
        <span style="font-weight: 600; font-size: 14px">{{ title }}</span>
        <n-tag v-if="required" size="small" type="error" :bordered="false">必填</n-tag>
        <n-tag v-else size="small" :bordered="false">可选</n-tag>
        <span class="muted">{{ hint }}</span>
      </div>
      <span class="muted">{{ entries.length ? `${entries.length} 个文件` : '' }}</span>
    </div>

    <div
      class="dropzone" :class="{ drag: isDrag, disabled: busy }"
      @click="pick" @dragover.prevent="isDrag = true" @dragleave="isDrag = false" @drop.prevent="onDrop"
    >
      <div class="dz-icon">📎</div>
      <div class="dz-main">点击选择或拖拽文件到此处</div>
      <div class="dz-hint">支持 图片 / PDF / DOCX / TXT / XLSX / CSV，可多选</div>
      <input ref="inputRef" type="file" multiple hidden
        accept=".jpg,.jpeg,.png,.webp,.bmp,.gif,.pdf,.docx,.txt,.md,.xlsx,.csv"
        @change="onChange" />
    </div>

    <div v-if="entries.length" class="thumb-grid">
      <div v-for="en in entries" :key="en.uiId" class="thumb" :title="en.name">
        <template v-if="en.thumb"><img :src="en.thumb" /></template>
        <template v-else><span class="doc-ico">{{ en.icon || '📄' }}</span></template>
        <span class="t-name">{{ en.name }}</span>
        <button v-if="!busy" class="t-del" @click.stop="$emit('remove', en.uiId)">✕</button>
        <n-spin v-if="en.status === 'uploading'" size="small" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.5)" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { NTag, NSpin } from 'naive-ui'

const props = defineProps({
  title: String,
  hint: { type: String, default: '' },
  required: Boolean,
  entries: { type: Array, default: () => [] },
  busy: Boolean
})
const emit = defineEmits(['files', 'remove'])

const inputRef = ref(null)
const isDrag = ref(false)

function pick() { if (!props.busy) inputRef.value?.click() }
function onChange(e) {
  const files = Array.from(e.target.files || [])
  if (files.length) emit('files', files)
  e.target.value = ''
}
function onDrop(e) {
  isDrag.value = false
  const files = Array.from(e.dataTransfer.files || [])
  if (files.length) emit('files', files)
}
</script>
