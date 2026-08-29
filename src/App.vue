<template>
  <n-config-provider
    :theme="theme === 'dark' ? darkTheme : undefined"
    :theme-overrides="overrides"
    :locale="zhCN"
    :date-locale="dateZhCN"
    style="height: 100%"
  >
    <n-dialog-provider>
      <n-message-provider placement="top-right">
        <n-layout class="app-shell" :native-scrollbar="false" content-style="display:flex">
          <AppSidebar />
          <div class="app-main">
            <router-view />
          </div>
        </n-layout>
      </n-message-provider>
    </n-dialog-provider>
  </n-config-provider>
</template>

<script setup>
import { computed, provide, ref } from 'vue'
import { NConfigProvider, NDialogProvider, NMessageProvider, NLayout, darkTheme, zhCN, dateZhCN } from 'naive-ui'
import AppSidebar from './components/AppSidebar.vue'
import { loadSettings, settings, persistSettings } from './store'

const ready = ref(false)
loadSettings().finally(() => { ready.value = true })

const theme = computed(() => settings.data.theme)
const darkRoot = computed(() => theme.value === 'dark')

// 给 body 挂暗色类（自定义 CSS 变量用）
if (typeof document !== 'undefined') {
  const sync = () => document.body.classList.toggle('dark-root', darkRoot.value)
  const timer = setInterval(sync, 800)
  sync()
}

const overrides = {
  common: {
    primaryColor: '#2f54eb',
    primaryColorHover: '#5a76f0',
    primaryColorPressed: '#2443c9',
    primaryColorSuppl: '#5a76f0',
    borderRadius: '8px',
    fontWeightStrong: '600'
  },
  Card: { borderRadius: '12px' }
}

provide('toggleTheme', async () => {
  const next = settings.data.theme === 'dark' ? 'light' : 'dark'
  await persistSettings({ theme: next })
})
</script>
