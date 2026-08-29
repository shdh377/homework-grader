// 导出批量批改成绩汇总 Excel
const path = require('node:path')
const { app, dialog } = require('electron')
const fsp = require('node:fs/promises')
const ExcelJS = require('exceljs')

const HEADER_FILL = '2F54EB'

async function exportExcel({ task }) {
  const students = task.students || []
  const baseName = (task.meta?.title || '批量批改') + '-成绩汇总'
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: '导出成绩汇总',
    defaultPath: path.join(app.getPath('documents') || '.', baseName + '.xlsx'),
    filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }]
  })
  if (canceled || !filePath) return { ok: false, canceled: true }

  const wb = new ExcelJS.Workbook()
  wb.creator = '智能作业批改助手'

  // 成绩汇总
  const ws = wb.addWorksheet('成绩汇总')
  ws.columns = [
    { header: '学生', key: 'name', width: 16 },
    { header: '得分', key: 'score', width: 10 },
    { header: '满分', key: 'max', width: 10 },
    { header: '得分率', key: 'pct', width: 10 },
    { header: '判对题数', key: 'correct', width: 12 },
    { header: '总题数', key: 'total', width: 10 },
    { header: '主要问题', key: 'issue', width: 60 },
    { header: '批改时间', key: 'time', width: 20 }
  ]
  for (const st of students) {
    const r = task.resultsByStudent?.[st.id]
    const s = r?.summary || {}
    ws.addRow({
      name: st.name,
      score: s.totalScore ?? '',
      max: s.maxScore ?? '',
      pct: (typeof s.totalScore === 'number' && typeof s.maxScore === 'number' && s.maxScore > 0)
        ? Math.round(s.totalScore / s.maxScore * 100) + '%' : '',
      correct: s.correctCount ?? '',
      total: s.questionCount ?? '',
      issue: (r?.questions || []).filter(q => q.correct === false).map(q => `第${q.no}题：${q.errorType && q.errorType !== '无' ? q.errorType : '错误'}`).join('；') || s.comment || '',
      time: r ? new Date(r.gradedAt || Date.now()).toLocaleString('zh-CN') : '未批改'
    })
  }
  styleSheet(ws)

  // 逐题明细
  const ws2 = wb.addWorksheet('逐题明细')
  ws2.columns = [
    { header: '学生', key: 'name', width: 16 },
    { header: '题号', key: 'no', width: 10 },
    { header: '知识点', key: 'topic', width: 18 },
    { header: '判定', key: 'correct', width: 8 },
    { header: '得分', key: 'score', width: 8 },
    { header: '满分', key: 'max', width: 8 },
    { header: '错误类型', key: 'etype', width: 12 },
    { header: '分析', key: 'analysis', width: 70 }
  ]
  for (const st of students) {
    const r = task.resultsByStudent?.[st.id]
    for (const q of r?.questions || []) {
      ws2.addRow({
        name: st.name, no: q.no, topic: q.topic || '',
        correct: q.correct === true ? '✔' : q.correct === false ? '✘' : '—',
        score: q.score ?? '', max: q.maxScore ?? '',
        etype: q.errorType || '', analysis: (q.analysis || '').slice(0, 200)
      })
    }
  }
  styleSheet(ws2)

  const buf = await wb.xlsx.writeBuffer()
  await fsp.writeFile(filePath, buf)
  return { ok: true, filePath }
}

function styleSheet(ws) {
  const header = ws.getRow(1)
  header.height = 22
  header.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + HEADER_FILL } }
    cell.alignment = { vertical: 'middle', horizontal: 'center' }
  })
  ws.views = [{ state: 'frozen', ySplit: 1 }]
}

module.exports = { exportExcel }
