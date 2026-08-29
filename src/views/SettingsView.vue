<template>
  <div class="page" style="max-width: 860px">
    <h1 class="page-title">设置</h1>
    <div class="page-sub">配置 AI 服务商、默认选项与外观。API Key 仅保存在本机（加密存储）</div>

    <div class="card">
      <div class="card-title">🤖 AI 服务商</div>
      <div class="preset-grid">
        <div
          v-for="p in settings.presets" :key="p.id"
          class="preset-card" :class="{ active: form.provider === p.id }"
          @click="selectPreset(p)"
        >
          <div style="font-weight: 600">{{ p.name }}</div>
          <div class="muted" style="margin-top: 4px; line-height: 1.5">{{ p.desc }}</div>
        </div>
      </div>

      <n-form label-placement="left" label-width="96" style="margin-top: 16px">
        <n-form-item label="接口协议">
          <div>
            <n-radio-group v-model:value="form.protocol">
              <n-radio-button value="openai">OpenAI 兼容</n-radio-button>
              <n-radio-button value="anthropic">Anthropic 兼容</n-radio-button>
            </n-radio-group>
            <div class="muted mt8">
              {{ form.protocol === 'anthropic'
                ? '走 POST {地址}/v1/messages（x-api-key 鉴权），地址填到域名即可，如 https://api.anthropic.com'
                : '走 POST {地址}/chat/completions（Bearer 鉴权），地址需包含 /v1，如 https://api.openai.com/v1' }}
            </div>
          </div>
        </n-form-item>
        <n-form-item label="接口地址">
          <n-input v-model:value="form.baseURL" :placeholder="baseURLPlaceholder" />
        </n-form-item>
        <n-form-item label="API Key">
          <n-input v-model:value="form.apiKey" type="password" show-password-on="click" placeholder="sk-…" />
        </n-form-item>
        <n-form-item label="模型">
          <div class="flex gap8" style="width: 100%">
            <n-select
              v-model:value="form.model"
              tag
              filterable
              clearable
              :options="modelOptions"
              :placeholder="modelPlaceholder"
              style="flex: 1"
            />
            <n-button :loading="fetchingModels" :disabled="!form.baseURL" @click="loadModelList">获取模型列表</n-button>
          </div>
        </n-form-item>
        <n-form-item label=" " v-if="presetKeyUrl">
          <a class="muted" :href="presetKeyUrl" @click.prevent="openExternal(presetKeyUrl)">获取 API Key →</a>
        </n-form-item>
      </n-form>

      <div class="flex gap12">
        <n-button type="primary" :loading="testing" @click="test">测试连接</n-button>
        <n-tag v-if="testResult" :type="testResult.ok ? 'success' : 'error'" :bordered="false">{{ testResult.message }}</n-tag>
      </div>
    </div>

    <div class="card">
      <div class="card-title">📐 默认选项</div>
      <n-form label-placement="left" label-width="96">
        <n-form-item label="批改痕迹">
          <div class="flex gap12">
            <n-switch v-model:value="form.defaultAnnotations" />
            <span class="muted">新建批改任务时默认开启「原卷批改痕迹」</span>
          </div>
        </n-form-item>
        <n-form-item label="默认标准">
          <n-select v-model:value="form.defaultStandardId" :options="standardOptions" />
        </n-form-item>
        <n-form-item label="补充提示词">
          <n-input
            v-model:value="form.customPrompt" type="textarea" :rows="3"
            placeholder="（高级）追加到 AI 批改指令末尾的自定义要求，如：请用红笔风格给出鼓励性评语"
          />
        </n-form-item>
      </n-form>
    </div>

    <div class="card">
      <div class="card-title">🎨 外观与数据</div>
      <n-form label-placement="left" label-width="96">
        <n-form-item label="主题">
          <n-radio-group v-model:value="form.theme">
            <n-radio value="light">☀️ 亮色</n-radio>
            <n-radio value="dark">🌙 暗色</n-radio>
          </n-radio-group>
        </n-form-item>
        <n-form-item label="数据目录">
          <div class="flex gap12" style="width:100%">
            <span class="muted mono" style="flex:1; word-break: break-all">{{ settings.dataDir }}</span>
            <n-button size="small" @click="openDir">打开</n-button>
          </div>
        </n-form-item>
      </n-form>
    </div>

    <div class="flex" style="justify-content: flex-end; margin-top: 16px; gap: 10px">
      <n-button @click="reload">放弃修改</n-button>
      <n-button type="primary" size="large" @click="saveAll">保存设置</n-button>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, computed, onMounted } from 'vue'
import {
  NForm, NFormItem, NInput, NSelect, NButton, NTag, NSwitch, NRadioGroup, NRadioButton, NRadio, useMessage
} from 'naive-ui'
import { settings, loadSettings, persistSettings, standards, loadStandards } from '../store'
import { testConnection, fetchModels } from '../api'

const message = useMessage()
const form = reactive({ ...settings.data })
const testing = ref(false)
const testResult = ref(null)
const fetchingModels = ref(false)
const fetchedModels = ref([])

onMounted(async () => {
  await loadSettings(true)
  Object.assign(form, settings.data)
  loadStandards()
})

const currentPreset = computed(() => settings.presets.find(p => p.id === form.provider))
const modelOptions = computed(() => {
  const base = currentPreset.value?.models || []
  const all = [...new Set([...base, ...fetchedModels.value])]
  return all.map(m => ({ label: m, value: m }))
})
const baseURLPlaceholder = computed(() => form.protocol === 'anthropic'
  ? 'https://api.anthropic.com（Anthropic 兼容地址，填到域名即可）'
  : 'https://…（OpenAI 兼容地址，需包含 /v1）')
const modelPlaceholder = computed(() => currentPreset.value?.id === 'custom'
  ? '手动输入模型名，或点右侧「获取模型列表」'
  : '选择或输入模型名')
const presetKeyUrl = computed(() => currentPreset.value?.keyUrl || '')
const standardOptions = computed(() => [
  { label: '无（不使用批改标准）', value: '' },
  ...standards.list.map(s => ({ label: `${s.name}（${(s.rules || []).length} 条规则）`, value: s.id }))
])

function selectPreset(p) {
  form.provider = p.id
  form.protocol = p.protocol || 'openai'
  if (p.baseURL) form.baseURL = p.baseURL
  if (p.models?.length && !p.models.includes(form.model)) form.model = p.models[0]
  fetchedModels.value = []
}

async function loadModelList() {
  fetchingModels.value = true
  try {
    const r = await fetchModels({ ...form })
    if (r.ok) {
      fetchedModels.value = r.models
      message.success(`获取到 ${r.models.length} 个模型，已更新下拉列表`)
      if (!form.model && r.models.length) form.model = r.models[0]
    } else {
      message.error(r.message)
    }
  } catch (e) {
    message.error('获取失败：' + e.message)
  } finally {
    fetchingModels.value = false
  }
}

async function test() {
  testing.value = true
  testResult.value = null
  try {
    testResult.value = await testConnection({ ...form })
  } catch (e) {
    testResult.value = { ok: false, message: e.message }
  } finally {
    testing.value = false
  }
}

function openExternal(url) { window.open(url, '_blank') }
function openDir() { window.api.openDataDir() }

async function saveAll() {
  await persistSettings({ ...form })
  testResult.value = null
  message.success('设置已保存')
}

async function reload() {
  await loadSettings(true)
  Object.assign(form, settings.data)
}
</script>

<style scoped>
.preset-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.preset-card {
  border: 1.5px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
  cursor: pointer;
  transition: all .15s;
  font-size: 13px;
}
.preset-card:hover { border-color: var(--primary); }
.preset-card.active {
  border-color: var(--primary);
  background: var(--primary-soft);
  box-shadow: 0 0 0 1px var(--primary) inset;
}
</style>
