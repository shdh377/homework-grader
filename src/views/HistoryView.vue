<template>
  <div class="page" style="max-width: 900px">
    <h1 class="page-title">历史记录</h1>
    <div class="page-sub">所有批改任务保存在本地，可随时回看或删除</div>

    <n-tabs type="segment" v-model:value="tab" style="margin-bottom: 14px">
      <n-tab name="all">全部</n-tab>
      <n-tab name="single">单份批改</n-tab>
      <n-tab name="batch">批量批改</n-tab>
    </n-tabs>

    <div class="table-wrap">
      <n-table :bordered="false" :single-line="false" size="small">
        <thead>
          <tr><th>任务</th><th>类型</th><th>学科</th><th>学生数</th><th>得分率</th><th>状态</th><th>时间</th><th style="width:130px">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="t in filtered" :key="t.id">
            <td style="font-weight:600">{{ t.title }}</td>
            <td>{{ t.type === 'batch' ? '批量' : '单份' }}</td>
            <td>{{ t.subject || '—' }}</td>
            <td>{{ t.gradedCount }}/{{ t.studentCount }}</td>
            <td>{{ t.avgPercent != null ? t.avgPercent + '%' : '—' }}</td>
            <td>
              <n-tag size="small" :bordered="false" :type="t.status === 'done' ? 'success' : t.status === 'error' ? 'error' : 'default'">
                {{ t.status === 'done' ? '已完成' : t.status === 'error' ? '失败' : '草稿' }}
              </n-tag>
            </td>
            <td class="muted">{{ fmtTime(t.createdAt) }}</td>
            <td>
              <n-button text type="primary" size="small" @click="$router.push(`/result/${t.id}`)">查看</n-button>
              <n-button text type="error" size="small" style="margin-left:8px" @click="del(t)">删除</n-button>
            </td>
          </tr>
          <tr v-if="!filtered.length"><td colspan="8" style="text-align:center; padding:30px; color:#98a1b2">暂无记录</td></tr>
        </tbody>
      </n-table>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { NTabs, NTab, NTable, NTag, NButton, useDialog, useMessage } from 'naive-ui'
import { tasks, loadTasks, refreshTasks } from '../store'
import { deleteTask } from '../api'

const dialog = useDialog()
const message = useMessage()
const tab = ref('all')

onMounted(() => loadTasks(true))

const filtered = computed(() => tasks.list.filter(t => tab.value === 'all' || t.type === tab.value))

function del(t) {
  dialog.warning({
    title: '删除任务',
    content: `确定删除「${t.title}」吗？该任务的全部材料与批改结果将被删除，不可恢复。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      await deleteTask(t.id)
      await refreshTasks()
      message.success('已删除')
    }
  })
}

const fmtTime = ts => ts ? new Date(ts).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
</script>
