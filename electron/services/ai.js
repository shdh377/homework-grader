// AI 客户端：OpenAI/Anthropic 兼容协议、流式输出、提示词构建、结构化解析
const { getSettings } = require('./config')
const { PRESETS } = require('./presets')

const JSON_SCHEMA_NOTE = `请严格只输出一个 JSON 对象（不要输出任何解释、markdown 代码块或多余文字），结构如下：
{
  "summary": {
    "totalScore": 数字或null,          // 学生总得分（无评分依据时为 null）
    "maxScore": 数字或null,            // 总满分
    "questionCount": 数字,             // 题目总数
    "correctCount": 数字,              // 完全正确的题数
    "comment": "整份作业的综合点评（2-4句）",
    "strengths": ["亮点1", "亮点2"],
    "weaknesses": ["不足1", "不足2"],
    "suggestions": ["学习建议1", "学习建议2"],
    "scoringCriteria": ["本次实际采用的评分标准1", "评分标准2"]
  },
  "questions": [
    {
      "no": "题号，如 1 / 2 / 三(1)",
      "topic": "本题考查的知识点（10字内）",
      "studentAnswer": "学生作答内容摘要（简短）",
      "correct": true/false/null,      // 判定结果：对/错/部分对或无法判定
      "partial": true/false,           // 是否部分正确
      "maxScore": 数字或null,          // 本题分值：必须优先从题目/参考答案材料中识别（如"（5分）"标注、试卷分值表）；识别不到填 null
      "maxScoreGuess": 数字,           // maxScore 为 null 时必填：按题型与难度的估计分值
      "score": 数字或null,             // 本题得分；maxScore 识别不到时填 null
      "ratio": 数字,                   // 得分率 0-100；score 为 null 时必填
      "errorType": "概念 | 计算 | 审题 | 步骤 | 表达 | 书写 | 无",
      "analysis": "判定依据与错误分析（精批模式需详细）",
      "correctSolution": "正确解法/正确答案",
      "advice": "针对本题的改进建议"
    }
  ],
  "annotations": [
    {
      "imageIndex": 0,
      "questionNo": "对应题号",
      "type": "check | cross | circle | underline | text",
      "x": 0, "y": 0, "w": 0, "h": 0,
      "text": "批注文字（type 为 text/circle 时填写，≤10字）"
    }
  ]
}`

const ANNOTATION_NOTE = `## 批改痕迹标注要求
我会在学生作答图片前给出【学生作答图片索引】，从 0 开始编号。请在这些图片上标注批改痕迹，坐标使用相对图片宽高的千分比坐标（0-1000），x,y 为标记区域左上角，w,h 为区域宽高：
- type="check"：答对处打对勾，画在题目作答区域末尾，w/h 约 40-60
- type="cross"：错误处打叉，画在错误的具体位置，w/h 约 40-60
- type="circle"：圈出关键错误点（如算错的数字、用错的词），框住错误内容，text 填错误原因短语
- type="underline"：下划线标记需要重点注意的内容，w 为线长、h 为线高(约15)
- type="text"：红笔文字批注，写在题目附近空白处，text 填批语（≤10字，如"步骤分+2"）
坐标务必贴合图片中内容的实际位置；每道题至少一处标记；作答区域末尾要有 check 或 cross 总评标记。`

const FOCUS_DIMS = [
  ['answer', '答案正确性', '最终答案对错'],
  ['process', '解题过程', '步骤完整性与过程分'],
  ['thinking', '思维与方法', '大题的思路、方法选择与推理'],
  ['handwriting', '书写与表达', '卷面、书写规范、语言表达']
]
const LEVEL_TEXT = { core: '核心（评分主导）', important: '重要', normal: '一般', ignore: '不作要求' }
const STRICT_TEXT = { strict: '严格扣分', normal: '适中', lenient: '宽松给分' }

// 把一套批改标准渲染成提示词块：批改偏好（评分权重）优先，具体规则其次
function buildStandardBlock(standard) {
  const out = [`# 必须遵循的批改标准${standard.name ? `：${standard.name}` : ''}（由任课教师提供，评分口径需与其保持一致）`]
  const p = standard.preferences
  if (p && (p.focus || p.strictness || p.notes)) {
    out.push('【批改偏好】本题评分权重按以下偏好分配：')
    for (const [k, label, desc] of FOCUS_DIMS) {
      const lv = p.focus?.[k]
      if (lv) out.push(`- ${label}（${desc}）：${LEVEL_TEXT[lv] || lv}`)
    }
    if (p.strictness) out.push(`- 严格程度：${STRICT_TEXT[p.strictness] || p.strictness}`)
    if (p.notes) out.push(`- 偏好补充：${p.notes}`)
    out.push('给分时必须体现上述权重：若「解题过程/思维」为核心而最终答案错误，应给大部分过程分；若「答案正确性」为核心，则过程分占比要低。')
  }
  const rules = (standard.rules || []).filter(r => r && r.enabled !== false).map(r => r.text || r).filter(Boolean)
  if (rules.length) {
    out.push('【具体规则】')
    rules.forEach((r, i) => out.push(`${i + 1}. ${r}`))
  }
  return out.join('\n')
}

function buildGradeMessages(payload) {
  const { meta, images, texts, standard, imageRoles } = payload
  const isPrecise = meta.mode === 'precise'
  const lines = []

  lines.push(`# 任务\n你是一位经验丰富的${meta.subject || ''}${meta.stage || ''}教师，现在批改一份学生作业。批改模式：${isPrecise ? '【精批】（逐题详细批改）' : '【普通批改】（快速判定对错与简要点评）'}。`)

  lines.push(`# 材料说明`)
  if (images.length) lines.push(`- 图片材料共 ${images.length} 张，每张图片前有【】标签说明其身份（题目/参考答案/学生作答及索引）。`)
  if (texts.length) lines.push(`- 文本材料：${texts.map(t => `【${t.label}】`).join('、')}，内容附后。`)
  if (!images.length && !texts.length) lines.push('-（未提供任何材料）')

  if (standard) {
    lines.push(buildStandardBlock(standard))
  } else {
    lines.push(`# 评分依据\n${meta.hasReference ? '有参考答案，按参考答案判定。' : '未提供参考答案：按学科通用标准判定对错；无法确定分值时 totalScore/score 可为 null，但 correct 判定必须给出。'}`)
  }

  if (meta.extra) lines.push(`# 教师附加要求\n${meta.extra}`)

  lines.push(`# 批改要求
1. 逐题找出学生作答中的所有题目，按作答顺序编号；无法识别题号时按顺序编号。
2. 每题分值（maxScore）优先从题目、参考答案或试卷材料中识别（如"（5分）"标注、题号旁的分数、分值表）；确实识别不到时：maxScore 填 null、score 填 null、maxScoreGuess 填按题型与难度的估计分值，且必须给出 0-100 的得分率 ratio。
3. 将学生作答与参考答案（或学科标准）对照，判定每题正误；${isPrecise ? '精批模式下分析要具体到步骤，指出错误根源，并给出完整正确解法。' : '普通模式下 analysis 一两句话即可，correctSolution 给出关键正确答案。'}
4. summary.scoringCriteria 请总结"你本次实际采用的评分标准"（如：选择题每题2分；解答题按步骤给分，结果错误扣一半；作文按内容/结构/语言三项评分），3-6 条，用于保存为该教师的批改标准。
5. 用中文输出；studentAnswer 摘要要短；评语用鼓励性、专业的教师口吻。
6. ${JSON_SCHEMA_NOTE}`)

  if (payload.useAnnotations) lines.push(`7. ${ANNOTATION_NOTE}`)

  const content = [{ type: 'text', text: lines.join('\n\n') }]

  for (const t of texts) {
    content.push({ type: 'text', text: `【${t.label}】\n${t.text}` })
  }
  for (const img of images) {
    content.push({ type: 'text', text: `【${img.label}】` })
    content.push({ type: 'image_url', image_url: { url: img.dataUrl } })
  }

  return [
    { role: 'system', content: '你是中小学作业批改助手，专业、严谨、有耐心。你输出的内容必须是合法 JSON。' },
    { role: 'user', content }
  ]
}

function buildExtractMessages(payload) {
  const { images, texts } = payload
  const lines = [
    `# 任务
你是一位教研组长。下面提供的是这位教师"历史上已批改完的作业"（含批改痕迹、分数）和/或"智学网等系统的批改结果"。请从中提炼出该教师的**批改偏好与批改标准**，形成一套可复用的标准，供以后 AI 批改该教师班级作业时遵循。`,
    `# 提炼要求
1. 【最重要】推断老师的**批改偏好**（评分看重大方向）：
   - 答案正确性：评分是否以最终答案对错为主导？
   - 解题过程：是否重视步骤完整、按步骤给过程分？
   - 思维与方法：大题是否重视思路、方法选择与推理过程（即使答案不全对也给高分）？
   - 书写与表达：是否要求卷面工整、书写规范、表达完整？
   每个维度从「核心 / 重要 / 一般 / 不作要求」中选一个，并说明判断依据（如：解答题答案错但步骤清晰仍得高分 → 过程为核心）。
2. 严格程度：从扣分力度推断是「严格 / 适中 / 宽松」。
3. 具体规则：从分数给法中提炼"可执行的批改指令"，每条一句话，8-20条为宜。示例格式：
   - "选择题每题3分，共30分"
   - "解答题按步骤给分：思路正确但计算错误得一半分"
   - "语文作文错别字每个扣0.5分，扣满3分为止"
4. 从批改痕迹补充：老师习惯的标注方式（对勾/叉/圈划/分数）、批语风格（严格/鼓励）、常批注的内容，可写入偏好补充说明。
5. 同时给出：建议的标准名称（如"初一数学·张老师标准"）、建议分类（学科或班级名，5字内）、以及一段对该教师批改风格的整体概括。
6. ${`请严格只输出一个 JSON 对象（不要输出任何解释或 markdown 代码块）：
{
  "name": "建议的标准名称",
  "category": "建议分类",
  "summary": "教师批改风格概括（2-3句）",
  "preferences": {
    "focus": {
      "answer": "核心|重要|一般|不作要求",
      "process": "核心|重要|一般|不作要求",
      "thinking": "核心|重要|一般|不作要求",
      "handwriting": "核心|重要|一般|不作要求"
    },
    "strictness": "严格|适中|宽松",
    "notes": "偏好补充说明（批语风格、扣分习惯等，可为空字符串）"
  },
  "rules": ["规则1", "规则2", "..."]
}`}
7. 用中文。`
  ]

  const content = [{ type: 'text', text: lines.join('\n') }]
  for (const t of texts) content.push({ type: 'text', text: `【${t.label}】\n${t.text}` })
  for (const img of images) {
    content.push({ type: 'text', text: `【${img.label}】` })
    content.push({ type: 'image_url', image_url: { url: img.dataUrl } })
  }

  return [
    { role: 'system', content: '你是批改标准分析助手，输出必须是合法 JSON。' },
    { role: 'user', content }
  ]
}

// 从模型输出中提取 JSON（容忍 markdown 围栏、前后杂文）
function extractJson(text) {
  if (!text) throw new Error('AI 返回内容为空')
  let t = text.trim()
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) t = fence[1].trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) throw new Error('AI 返回中未找到 JSON 结构')
  return JSON.parse(t.slice(start, end + 1))
}

// Anthropic 兼容：规范化 base（容忍末尾 /v1），拼接 /v1/messages
function anthropicBase(baseURL) {
  return (baseURL || '').trim().replace(/\/+$/, '').replace(/\/v1$/, '')
}

// 将 OpenAI 风格 messages 转为 Anthropic 格式（system 独立、图片用 base64 block）
function toAnthropicPayload(messages) {
  let system = ''
  const msgs = []
  for (const m of messages) {
    if (m.role === 'system') {
      system += (system ? '\n' : '') + (typeof m.content === 'string' ? m.content : '')
      continue
    }
    const parts = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }]
    const blocks = []
    for (const p of parts) {
      if (p.type === 'text' && p.text) {
        blocks.push({ type: 'text', text: p.text })
      } else if (p.type === 'image_url') {
        const match = /^data:([^;]+);base64,(.*)$/.exec(p.image_url?.url || '')
        if (match) {
          blocks.push({ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } })
        }
      }
    }
    msgs.push({ role: m.role, content: blocks })
  }
  return { system, messages: msgs }
}

// 读取 SSE 流，逐条 JSON 事件回调
async function readSse(resp, onEvent) {
  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n')
    buffer = parts.pop()
    for (const line of parts) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const data = trimmed.slice(5).trim()
      if (data === '[DONE]') continue
      try {
        onEvent(JSON.parse(data))
      } catch (e) { /* 半包忽略 */ }
    }
  }
}

async function chatStream({ messages, onDelta, eventId, sender, temperature = 0.2, maxTokens, kind = 'grade' }) {
  const settings = getSettings()

  if (!settings.apiKey) throw new Error('未配置 API Key，请先到「设置」中填写')
  if (!settings.baseURL) throw new Error('未配置接口地址，请先到「设置」中填写')
  if (!settings.model) throw new Error('未配置模型名，请先到「设置」中填写')

  return settings.protocol === 'anthropic'
    ? chatStreamAnthropic({ settings, messages, onDelta, temperature, maxTokens })
    : chatStreamOpenAI({ settings, messages, onDelta, temperature, maxTokens })
}

async function chatStreamOpenAI({ settings, messages, onDelta, temperature, maxTokens }) {
  const url = settings.baseURL.replace(/\/+$/, '') + '/chat/completions'
  const body = { model: settings.model, messages, stream: true, temperature }
  if (maxTokens) body.max_tokens = maxTokens

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
    body: JSON.stringify(body)
  })
  if (!resp.ok) {
    let detail = ''
    try { detail = (await resp.text()).slice(0, 300) } catch (e) { /* ignore */ }
    throw new Error(`${httpErrorMessage(resp.status)}（HTTP ${resp.status}）${detail ? '\n' + detail : ''}`)
  }

  let full = ''
  await readSse(resp, (json) => {
    if (json.error) throw new Error(json.error.message || '接口返回错误')
    const delta = json.choices?.[0]?.delta?.content || ''
    if (delta) {
      full += delta
      onDelta && onDelta(delta, full)
    }
  })
  return full
}

async function chatStreamAnthropic({ settings, messages, onDelta, temperature, maxTokens }) {
  const url = anthropicBase(settings.baseURL) + '/v1/messages'
  const { system, messages: aMsgs } = toAnthropicPayload(messages)
  const body = {
    model: settings.model,
    max_tokens: maxTokens || 4096,
    stream: true,
    temperature,
    messages: aMsgs
  }
  if (system) body.system = system

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': settings.apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify(body)
  })
  if (!resp.ok) {
    let detail = ''
    try { detail = (await resp.text()).slice(0, 300) } catch (e) { /* ignore */ }
    throw new Error(`${httpErrorMessage(resp.status)}（HTTP ${resp.status}）${detail ? '\n' + detail : ''}`)
  }

  let full = ''
  await readSse(resp, (json) => {
    if (json.type === 'error') throw new Error(json.error?.message || '接口返回错误')
    if (json.type === 'content_block_delta' && json.delta?.text) {
      full += json.delta.text
      onDelta && onDelta(json.delta.text, full)
    }
  })
  return full
}

function httpErrorMessage(status) {
  if (status === 401 || status === 403) return 'API Key 无效或无权限'
  if (status === 404) return '接口地址或模型名不存在'
  if (status === 429) return '调用频率超限或余额不足'
  if (status >= 500) return 'AI 服务端错误'
  return '请求失败'
}

async function testConnection(cfg) {
  const settings = cfg || getSettings()
  if (!settings.apiKey) return { ok: false, message: '请先填写 API Key' }
  const isAnthropic = settings.protocol === 'anthropic'
  try {
    let resp
    if (isAnthropic) {
      resp = await fetch(anthropicBase(settings.baseURL) + '/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': settings.apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({ model: settings.model, max_tokens: 16, messages: [{ role: 'user', content: [{ type: 'text', text: '你好' }] }] })
      })
    } else {
      resp = await fetch(settings.baseURL.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
        body: JSON.stringify({ model: settings.model, messages: [{ role: 'user', content: '你好' }], max_tokens: 8, stream: false })
      })
    }
    if (resp.ok) {
      return { ok: true, message: `连接成功，模型 ${settings.model} 可用` }
    }
    let detail = ''
    try { detail = JSON.parse(await resp.text()).error?.message || '' } catch (e) { /* ignore */ }
    return { ok: false, message: `${httpErrorMessage(resp.status)}（HTTP ${resp.status}）${detail}` }
  } catch (e) {
    return { ok: false, message: '网络请求失败：' + e.message + '（请检查接口地址与网络）' }
  }
}

// 在线获取模型列表（OpenAI 兼容 GET /models；Anthropic 兼容 GET /v1/models）
async function fetchModels(cfg = {}) {
  const settings = cfg && cfg.apiKey !== undefined ? cfg : getSettings()
  const isAnthropic = (settings.protocol || 'openai') === 'anthropic'
  try {
    let resp
    if (isAnthropic) {
      if (!settings.baseURL) return { ok: false, message: '请先填写接口地址' }
      resp = await fetch(anthropicBase(settings.baseURL) + '/v1/models?limit=100', {
        headers: { 'x-api-key': settings.apiKey || '', 'anthropic-version': '2023-06-01' }
      })
    } else {
      if (!settings.baseURL) return { ok: false, message: '请先填写接口地址' }
      resp = await fetch(settings.baseURL.replace(/\/+$/, '') + '/models', {
        headers: { Authorization: `Bearer ${settings.apiKey || ''}` }
      })
    }
    if (!resp.ok) {
      return { ok: false, message: `${httpErrorMessage(resp.status)}（HTTP ${resp.status}），请检查接口地址与 API Key` }
    }
    const json = await resp.json()
    const models = (json.data || json.models || [])
      .map(m => m.id || m.name)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
    if (!models.length) return { ok: false, message: '接口返回的模型列表为空，请手动输入模型名' }
    return { ok: true, models }
  } catch (e) {
    return { ok: false, message: '网络请求失败：' + e.message }
  }
}

module.exports = { buildGradeMessages, buildExtractMessages, extractJson, chatStream, testConnection, fetchModels, PRESETS }
