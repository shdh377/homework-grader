<template>
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-logo">批</div>
      <div>
        <div class="brand-name">作业批改助手</div>
        <div class="brand-sub">多模态 AI 智能批改</div>
      </div>
    </div>

    <button
      v-for="item in navs" :key="item.path"
      class="nav-item" :class="{ active: isActive(item) }"
      @click="$router.push(item.path)"
    >
      <span class="ico">{{ item.icon }}</span>
      <span>{{ item.label }}</span>
    </button>

    <div class="sidebar-foot">
      <div class="flex spread" style="padding: 0 8px 10px">
        <span class="muted">{{ providerName }}</span>
        <n-button quaternary size="tiny" @click="toggleTheme" title="切换亮/暗主题">
          {{ isDark ? '🌙 暗色' : '☀️ 亮色' }}
        </n-button>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { computed, inject } from 'vue'
import { useRoute } from 'vue-router'
import { NButton } from 'naive-ui'
import { settings } from '../store'

const route = useRoute()
const toggleTheme = inject('toggleTheme')

const navs = [
  { path: '/', label: '首页', icon: '🏠' },
  { path: '/single', label: '单份批改', icon: '📝' },
  { path: '/batch', label: '批量批改', icon: '👥' },
  { path: '/standards', label: '批改标准库', icon: '📚' },
  { path: '/history', label: '历史记录', icon: '🗂️' },
  { path: '/settings', label: '设置', icon: '⚙️' }
]

const isActive = item => route.path === item.path || (item.path !== '/' && route.path.startsWith(item.path))
const isDark = computed(() => settings.data.theme === 'dark')
const providerName = computed(() => settings.presets.find(p => p.id === settings.data.provider)?.name || '未配置 AI')
</script>
