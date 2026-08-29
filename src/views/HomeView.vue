<template>
  <div class="page">
    <h1 class="page-title">首页</h1>
    <div class="page-sub">接入多模态 AI，让批改又快又准</div>

    <div class="stat-grid">
      <div class="stat-card"><div class="num">{{ stats.taskCount }}</div><div class="lbl">批改任务</div></div>
      <div class="stat-card"><div class="num">{{ stats.gradedCount }}</div><div class="lbl">已批作业份数</div></div>
      <div class="stat-card"><div class="num">{{ stats.avgPercent != null ? stats.avgPercent + '%' : '—' }}</div><div class="lbl">平均得分率</div></div>
      <div class="stat-card"><div class="num">{{ standards.list.length }}</div><div class="lbl">批改标准</div></div>
    </div>

    <div class="card mt16">
      <div class="card-title">⚡ 快捷操作</div>
      <div class="flex gap12" style="flex-wrap: wrap">
        <n-button type="primary" size="large" @click="$router.push('/single')">📝 单份精批</n-button>
        <n-button size="large" @click="$router.push('/batch')">👥 整班批量批改</n-button>
        <n-button size="large" @click="$router.push('/standards')">📚 样本提炼批改标准</n-button>
        <n-button v-if="!settings.data.apiKey" quaternary type="warning" size="large" @click="$router.push('/settings')">⚠️ 尚未配置 AI，去设置</n-button>
      </div>
    </div>

    <div class="card mt16">
      <div class="card-title">🕘 最近任务 <n-button text type="primary" size="small" @click="$router.push('/history')">全部 →</n-button></div>
      <n-empty v-if="!recent.length" description="还没有批改任务，点击上方「单份精批」开始" style="padding: 30px 0" />
      <div v-else>
        <div v-for="t in recent" :key="t.id" class="task-row" @click="$router.push(`/result/${t.id}`)">
          <div>
            <div style="font-weight: 600">{{ t.title }}</div>
            <div class="muted">{{ typeLabel(t.type) }} · {{ t.subject || '—' }} · {{ fmtTime(t.createdAt) }}</div>
          </div>
          <div class="flex gap8">
            <n-tag size="small" :bordered="false" :type="t.status === 'done' ? 'success' : t.status === 'error' ? 'error' : 'default'">
              {{ statusLabel(t) }}
            </n-tag>
            <span v-if="t.avgPercent != null" class="chip">{{ t.avgPercent }}%</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { NButton, NTag, NEmpty } from 'naive-ui'
import { tasks, loadTasks, standards, loadStandards, settings } from '../store'

onMounted(() => { loadTasks(); loadStandards() })

const recent = computed(() => tasks.list.slice(0, 6))
const stats = computed(() => {
  const list = tasks.list
  const graded = list.reduce((a, t) => a + (t.gradedCount || 0), 0)
  const percents = list.map(t => t.avgPercent).filter(v => v != null)
  return {
    taskCount: list.length,
    gradedCount: graded,
    avgPercent: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : null
  }
})

const typeLabel = t => t === 'batch' ? '批量批改' : '单份批改'
const statusLabel = t => t.status === 'done' ? `已批 ${t.gradedCount}/${t.studentCount}` : t.status === 'error' ? '失败' : '草稿'
const fmtTime = ts => ts ? new Date(ts).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
</script>

<style scoped>
.task-row {
  display: flex; align-items: center; justify-content: space-between;
  padding: 11px 12px; border-radius: 10px; cursor: pointer;
}
.task-row:hover { background: var(--primary-soft); }
.task-row + .task-row { border-top: 1px solid var(--border); border-top-left-radius: 0; border-top-right-radius: 0; }
</style>
