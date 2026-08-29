import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import naive from 'naive-ui'
import App from './App.vue'
import './assets/styles.css'

import HomeView from './views/HomeView.vue'
import SingleGradeView from './views/SingleGradeView.vue'
import BatchGradeView from './views/BatchGradeView.vue'
import StandardsView from './views/StandardsView.vue'
import HistoryView from './views/HistoryView.vue'
import SettingsView from './views/SettingsView.vue'
import ResultView from './views/ResultView.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/single', component: SingleGradeView },
    { path: '/batch', component: BatchGradeView },
    { path: '/standards', component: StandardsView },
    { path: '/history', component: HistoryView },
    { path: '/settings', component: SettingsView },
    { path: '/result/:taskId', component: ResultView, props: true }
  ]
})

const app = createApp(App)
app.use(naive)
app.use(router)
app.mount('#app')
