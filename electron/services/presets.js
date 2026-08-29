// AI 服务商预设（含 OpenAI / Anthropic 兼容协议标识）
const PRESETS = [
  {
    id: 'zhipu',
    name: '智谱 GLM',
    desc: '国内直连，GLM-4V 系列识图能力强，glm-4v-flash 有免费额度',
    protocol: 'openai',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4v-plus', 'glm-4v-flash', 'glm-4.5v', 'glm-4.6v'],
    keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys'
  },
  {
    id: 'qwen',
    name: '阿里通义 Qwen-VL',
    desc: '阿里云百炼平台，qwen-vl-max 效果好，qwen-vl-plus 价格低',
    protocol: 'openai',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-vl-max', 'qwen-vl-plus', 'qwen2.5-vl-72b-instruct'],
    keyUrl: 'https://bailian.console.aliyun.com/'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    desc: 'deepseek-v4-flash-vision-exp 识图模型，OpenAI 兼容接口',
    protocol: 'openai',
    baseURL: 'https://api.deepseek.com/v1',
    models: ['deepseek-v4-flash-vision-exp'],
    keyUrl: 'https://platform.deepseek.com/'
  },
  {
    id: 'openai',
    name: 'OpenAI',
    desc: 'GPT-4o 系列，需要能访问国际网络',
    protocol: 'openai',
    baseURL: 'https://api.openai.com/v1',
    models: ['gpt-4o', 'gpt-4.1', 'gpt-4o-mini'],
    keyUrl: 'https://platform.openai.com/api-keys'
  },
  {
    id: 'kimi',
    name: 'Kimi（月之暗面）',
    desc: 'moonshot-v1-vision 系列支持图片理解',
    protocol: 'openai',
    baseURL: 'https://api.moonshot.cn/v1',
    models: ['moonshot-v1-8k-vision-preview', 'moonshot-v1-32k-vision-preview'],
    keyUrl: 'https://platform.moonshot.cn/'
  },
  {
    id: 'xiaomi',
    name: '小米 MiMo（开放平台）',
    desc: 'mimo-v2.5 识图模型，OpenAI 兼容地址 api.xiaomimimo.com/v1',
    protocol: 'openai',
    baseURL: 'https://api.xiaomimimo.com/v1',
    models: ['mimo-v2.5'],
    keyUrl: 'https://platform.xiaomimimo.com/'
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    desc: '聚合平台，托管 Qwen-VL、DeepSeek-VL 等多模态模型',
    protocol: 'openai',
    baseURL: 'https://api.siliconflow.cn/v1',
    models: ['Qwen/Qwen2.5-VL-72B-Instruct', 'deepseek-ai/deepseek-vl2'],
    keyUrl: 'https://cloud.siliconflow.cn/'
  },
  {
    id: 'anthropic',
    name: 'Anthropic（Claude）',
    desc: 'Claude 系列，走 Anthropic 兼容 /v1/messages 协议',
    protocol: 'anthropic',
    baseURL: 'https://api.anthropic.com',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-3-5-sonnet-latest'],
    keyUrl: 'https://console.anthropic.com/'
  },
  {
    id: 'custom',
    name: '自定义',
    desc: '可选 OpenAI 兼容或 Anthropic 兼容协议，支持在线获取模型列表',
    protocol: 'openai',
    baseURL: '',
    models: [],
    keyUrl: ''
  }
]

module.exports = { PRESETS }
