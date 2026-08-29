// 导出 PDF 报告：离屏窗口渲染 HTML → printToPDF
const path = require('node:path')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const { app, dialog, BrowserWindow } = require('electron')

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function buildReportHtml(task, b64Map = {}, studentId = null) {
  const meta = task.meta || {}
  const isBatch = task.type === 'batch'
  const date = new Date(task.createdAt || Date.now()).toLocaleString('zh-CN')
  let results = isBatch ? Object.entries(task.resultsByStudent || {}) : [['', task.result]]
  if (studentId) results = results.filter(([sid]) => sid === studentId)
  const overall = (!isBatch && task.result) ? task.result.summary : null

  const row = (k, v) => `<tr><td class="k">${k}</td><td>${esc(v)}</td></tr>`
  const lis = (arr, cls = '') => (arr || []).map(x => `<li class="${cls}">${esc(x)}</li>`).join('')

  const qCard = (q, i) => {
    const cls = q.correct === true ? 'ok' : q.correct === false ? 'bad' : 'na'
    const tag = q.correct === true ? '✔ 正确' : q.correct === false ? '✘ 错误' : '—'
    return `<div class="q">
      <div class="q-head"><b>第 ${esc(q.no || i + 1)} 题</b><span class="topic">${esc(q.topic)}</span>
        <span class="tag ${cls}">${tag}</span>
        ${q.score != null ? `<span class="score">${esc(q.score)}${q.maxScore != null ? ' / ' + esc(q.maxScore) : ''} 分</span>` : ''}
      </div>
      <table class="kv">
        ${q.studentAnswer ? row('学生作答', q.studentAnswer) : ''}
        ${q.errorType && q.errorType !== '无' ? row('错误类型', q.errorType) : ''}
        ${q.analysis ? row('批改分析', q.analysis) : ''}
        ${q.correctSolution ? row('正确解法', q.correctSolution) : ''}
        ${q.advice ? row('改进建议', q.advice) : ''}
      </table>
    </div>`
  }

  let studentsHtml = ''
  for (const [sid, result] of results) {
    if (!result) continue
    const st = isBatch ? task.students?.find(s => s.id === sid) : null
    const name = st?.name
    const s = result.summary || {}
    studentsHtml += `<div class="student">
      ${name ? `<h2>${esc(name)}</h2>
      <table class="kv">
        ${row('总分', s.totalScore != null ? `${s.totalScore} / ${s.maxScore ?? '?'}` : '未评分')}
        ${row('正确率', s.questionCount ? `${s.correctCount}/${s.questionCount} 题` : '—')}
        ${row('点评', s.comment || '—')}
      </table>` : ''}
      ${result.questions?.length ? `<h3>${esc(name || '')}逐题批改</h3>` + result.questions.map(qCard).join('') : ''}
    </div>`
  }

  let annotHtml = ''
  const entries = Object.entries(task.annotated || {}).filter(([key, v]) => v.imagePath && b64Map[key])
  if (entries.length) {
    const imgs = entries.map(([key, v]) => {
      const b64 = b64Map[key]
      if (!b64) return ''
      const f = task.files?.find(x => x.id === v.fileId)
      const cap = `${f?.name || v.fileId}${v.pageIndex > 0 ? ` 第${v.pageIndex + 1}页` : ''}`
      return `<figure><img src="data:image/png;base64,${b64}" /><figcaption>${esc(cap)}</figcaption></figure>`
    }).filter(Boolean)
    if (imgs.length) annotHtml = `<h1 class="h2">原卷批改痕迹</h1>` + imgs.join('')
  }

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; color: #23283b; margin: 0; padding: 32px 40px; font-size: 13px; }
    .doc-title { text-align: center; font-size: 26px; font-weight: 700; color: #2F54EB; margin: 0 0 4px; }
    .doc-sub { text-align: center; color: #667; margin-bottom: 24px; font-size: 14px; }
    h1.h2 { font-size: 17px; color: #2F54EB; border-bottom: 2px solid #E3E8F5; padding-bottom: 6px; margin: 26px 0 12px; }
    h2 { font-size: 18px; color: #2F54EB; margin: 8px 0; }
    h3 { font-size: 14px; margin: 18px 0 8px; color: #333; }
    table.kv { border-collapse: collapse; width: 100%; margin: 6px 0 10px; }
    table.kv td { border: 1px solid #E3E8F5; padding: 6px 10px; vertical-align: top; }
    table.kv td.k { width: 90px; background: #F2F5FF; font-weight: 600; color: #445; }
    .q { border: 1px solid #E3E8F5; border-radius: 8px; padding: 10px 14px; margin-bottom: 10px; page-break-inside: avoid; }
    .q-head { margin-bottom: 6px; }
    .q-head b { font-size: 14px; }
    .topic { color: #889; margin-left: 8px; font-size: 12px; }
    .tag { display: inline-block; margin-left: 10px; padding: 1px 10px; border-radius: 10px; font-size: 12px; font-weight: 600; }
    .tag.ok { background: #E8F7EF; color: #18A058; }
    .tag.bad { background: #FDEBEE; color: #D03050; }
    .tag.na { background: #F0F1F5; color: #889; }
    .score { margin-left: 10px; color: #2F54EB; font-weight: 700; }
    ul { margin: 4px 0 8px; padding-left: 20px; }
    li { margin-bottom: 3px; }
    li.ok { color: #18A058; } li.bad { color: #D03050; }
    figure { margin: 10px 0 16px; text-align: center; page-break-inside: avoid; }
    figure img { max-width: 100%; border: 1px solid #E3E8F5; border-radius: 6px; }
    figcaption { color: #99A; font-size: 11px; margin-top: 4px; }
    .meta-table { border-collapse: collapse; width: 100%; margin-bottom: 14px; }
    .meta-table td { border: 1px solid #E3E8F5; padding: 6px 10px; }
    .meta-table td:first-child { background: #F2F5FF; font-weight: 600; width: 110px; color: #445; }
  </style></head><body>
    <div class="doc-title">作业批改报告</div>
    <div class="doc-sub">${esc(meta.title || '未命名任务')}</div>
    <table class="meta-table">
      <tr><td>学科 / 学段</td><td>${esc(meta.subject)} / ${esc(meta.stage)}</td></tr>
      <tr><td>批改模式</td><td>${meta.mode === 'precise' ? '精批' : '普通批改'}</td></tr>
      <tr><td>使用批改标准</td><td>${esc(meta.standardName || '未使用')}</td></tr>
      <tr><td>批改时间</td><td>${esc(date)}</td></tr>
    </table>
    ${overall ? `<h1 class="h2">总体评价</h1>
    <table class="kv">
      ${row('总分', overall.totalScore != null ? `${overall.totalScore} / ${overall.maxScore ?? '?'}` : '未评分')}
      ${row('正确率', overall.questionCount ? `${overall.correctCount}/${overall.questionCount} 题` : '—')}
    </table>
    <p>${esc(overall.comment)}</p>
    ${overall.strengths?.length ? `<h3>亮点</h3><ul>${lis(overall.strengths, 'ok')}</ul>` : ''}
    ${overall.weaknesses?.length ? `<h3>不足</h3><ul>${lis(overall.weaknesses, 'bad')}</ul>` : ''}
    ${overall.suggestions?.length ? `<h3>学习建议</h3><ul>${lis(overall.suggestions)}</ul>` : ''}
    ${overall.scoringCriteria?.length ? `<h3>本次评分标准</h3><ul>${lis(overall.scoringCriteria)}</ul>` : ''}` : ''}
    ${studentsHtml}
    ${annotHtml}
  </body></html>`
}

async function exportPdf({ task, studentId }) {
  const isBatch = task.type === 'batch'
  const baseName = (task.meta?.title || '作业') + (isBatch ? (studentId ? '-报告' : '-批改报告') : '-批改报告') + '.pdf'
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: '导出 PDF 报告',
    defaultPath: path.join(app.getPath('documents') || '.', baseName),
    filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
  })
  if (canceled || !filePath) return { ok: false, canceled: true }

  // 批改痕迹图片先读成 base64 再嵌入 HTML
  const b64Map = {}
  for (const [fileId, v] of Object.entries(task.annotated || {})) {
    if (!v.imagePath) continue
    const abs = path.join(app.getPath('userData'), 'tasks', task.id, v.imagePath)
    if (fs.existsSync(abs)) b64Map[fileId] = (await fsp.readFile(abs)).toString('base64')
  }

  const html = buildReportHtml(task, b64Map, studentId)

  const win = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { sandbox: true } })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await new Promise(r => setTimeout(r, 300))
  const pdf = await win.webContents.printToPDF({
    printBackground: true,
    pageSize: 'A4',
    margins: { top: 0.4, bottom: 0.4, left: 0.3, right: 0.3 }
  })
  win.destroy()
  await fsp.writeFile(filePath, pdf)
  return { ok: true, filePath }
}

module.exports = { exportPdf }
