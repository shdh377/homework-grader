// 导出 Word 批改报告
const fs = require('node:fs')
const path = require('node:path')
const fsp = require('node:fs/promises')
const { app, dialog } = require('electron')
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType,
  Table, TableRow, TableCell, WidthType, BorderStyle, ImageRun, ShadingType
} = require('docx')

const THEME = '2F54EB'

function readPngSize(buf) {
  // PNG IHDR: width @16, height @20
  if (buf.length > 24 && buf.toString('ascii', 12, 16) === 'IHDR') {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
  }
  return { width: 800, height: 600 }
}

function p(text, opts = {}) {
  return new Paragraph({
    spacing: { after: opts.after ?? 80, line: 300 },
    alignment: opts.align,
    children: [new TextRun({ text: String(text ?? ''), size: opts.size ?? 22, bold: opts.bold, color: opts.color, font: '微软雅黑' })]
  })
}

function labelValue(label, value) {
  return new Paragraph({
    spacing: { after: 60 },
    children: [
      new TextRun({ text: `${label}：`, size: 22, bold: true, color: '444444', font: '微软雅黑' }),
      new TextRun({ text: String(value ?? '—'), size: 22, font: '微软雅黑' })
    ]
  })
}

function kvTable(rows) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(([k, v]) => new TableRow({
      children: [
        new TableCell({
          width: { size: 22, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'F2F5FF' },
          margins: { top: 80, bottom: 80, left: 140, right: 140 },
          children: [p(k, { bold: true, size: 21 })]
        }),
        new TableCell({
          margins: { top: 80, bottom: 80, left: 140, right: 140 },
          children: [p(v, { size: 21 })]
        })
      ]
    }))
  })
}

function sectionTitle(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 120 },
    children: [new TextRun({ text, size: 28, bold: true, color: THEME, font: '微软雅黑' })]
  })
}

function listItems(items, color) {
  return (items || []).map((s, i) => new Paragraph({
    spacing: { after: 60 },
    bullet: { level: 0 },
    children: [new TextRun({ text: String(s), size: 22, font: '微软雅黑', color })]
  }))
}

const CORRECT_TEXT = { true: '✔ 正确', false: '✘ 错误', null: '—' }

function questionBlock(q, idx) {
  const children = []
  children.push(new Paragraph({
    spacing: { before: 200, after: 100 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E3E8F5' } },
    children: [
      new TextRun({ text: `第 ${q.no || idx + 1} 题`, size: 24, bold: true, font: '微软雅黑' }),
      new TextRun({ text: `　${q.topic || ''}`, size: 20, color: '888888', font: '微软雅黑' }),
      new TextRun({
        text: `　${CORRECT_TEXT[q.correct] || '—'}`,
        size: 22, bold: true,
        color: q.correct === true ? '18A058' : q.correct === false ? 'D03050' : '888888',
        font: '微软雅黑'
      }),
      ...(q.score != null ? [new TextRun({ text: `　得分：${q.score}${q.maxScore != null ? ` / ${q.maxScore}` : ''}`, size: 22, bold: true, color: THEME, font: '微软雅黑' })] : [])
    ]
  }))
  if (q.studentAnswer) children.push(labelValue('学生作答', q.studentAnswer))
  if (q.errorType && q.errorType !== '无') children.push(labelValue('错误类型', q.errorType))
  if (q.analysis) children.push(labelValue('批改分析', q.analysis))
  if (q.correctSolution) children.push(labelValue('正确解法', q.correctSolution))
  if (q.advice) children.push(labelValue('改进建议', q.advice))
  return children
}

async function exportWord({ task, studentId }) {
  const isBatch = task.type === 'batch'
  const meta = task.meta || {}
  const date = new Date(task.createdAt || Date.now()).toLocaleString('zh-CN')
  const baseName = (meta.title || '作业') + (isBatch ? (studentId ? `-报告` : '-批改报告') : '-批改报告')

  const { canceled, filePath } = await dialog.showSaveDialog({
    title: '导出 Word 批改报告',
    defaultPath: path.join(app.getPath('documents') || '.', baseName + '.docx'),
    filters: [{ name: 'Word 文档', extensions: ['docx'] }]
  })
  if (canceled || !filePath) return { ok: false, canceled: true }

  let results = isBatch ? Object.entries(task.resultsByStudent || {}) : [['', task.result]]
  if (studentId) results = results.filter(([sid]) => sid === studentId)
  const children = []
  const imagesToEmbed = []

  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 80 },
    children: [new TextRun({ text: '作业批改报告', size: 44, bold: true, color: THEME, font: '微软雅黑' })]
  }))
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 240 },
    children: [new TextRun({ text: meta.title || '未命名任务', size: 26, color: '666666', font: '微软雅黑' })]
  }))

  const overall = (!isBatch && task.result) ? task.result.summary : null
  children.push(kvTable([
    ['学科 / 学段', `${meta.subject || '—'} / ${meta.stage || '—'}`],
    ['批改模式', meta.mode === 'precise' ? '精批' : '普通批改'],
    ['使用批改标准', meta.standardName || '未使用'],
    ['批改时间', date]
  ]))

  if (overall) {
    children.push(sectionTitle('总体评价'))
    children.push(kvTable([
      ['总分', overall.totalScore != null ? `${overall.totalScore} / ${overall.maxScore ?? '?'}` : '未评分'],
      ['正确率', overall.questionCount ? `${overall.correctCount}/${overall.questionCount} 题` : '—']
    ]))
    children.push(p('', { after: 40 }))
    children.push(p(overall.comment || '', { size: 22 }))
    if (overall.strengths?.length) { children.push(sectionTitle('亮点')); children.push(...listItems(overall.strengths, '18A058')) }
    if (overall.weaknesses?.length) { children.push(sectionTitle('不足')); children.push(...listItems(overall.weaknesses, 'D03050')) }
    if (overall.suggestions?.length) { children.push(sectionTitle('学习建议')); children.push(...listItems(overall.suggestions, '444444')) }
    if (overall.scoringCriteria?.length) { children.push(sectionTitle('本次评分标准')); children.push(...listItems(overall.scoringCriteria, '666666')) }
  }

  for (const [studentId, result] of results) {
    if (!result) continue
    const studentName = isBatch ? (task.students?.find(s => s.id === studentId)?.name || studentId) : null
    if (isBatch) {
      children.push(new Paragraph({
        spacing: { before: 360, after: 120 },
        children: [new TextRun({ text: `学生：${studentName}`, size: 32, bold: true, color: THEME, font: '微软雅黑' })]
      }))
      const s = result.summary || {}
      children.push(kvTable([
        ['总分', s.totalScore != null ? `${s.totalScore} / ${s.maxScore ?? '?'}` : '未评分'],
        ['正确率', s.questionCount ? `${s.correctCount}/${s.questionCount} 题` : '—'],
        ['点评', s.comment || '—']
      ]))
    }
    if (result.questions?.length) {
      children.push(sectionTitle(studentName ? `${studentName} · 逐题批改` : '逐题批改'))
      result.questions.forEach((q, i) => children.push(...questionBlock(q, i)))
    }
  }

  // 批改痕迹图片
  const annotatedEntries = Object.entries(task.annotated || {}).filter(([, v]) => v.imagePath)
  if (annotatedEntries.length) {
    children.push(sectionTitle('原卷批改痕迹'))
    for (const [fileId, v] of annotatedEntries) {
      const abs = path.join(app.getPath('userData'), 'tasks', task.id, v.imagePath)
      if (!fs.existsSync(abs)) continue
      const buf = await fsp.readFile(abs)
      const { width, height } = readPngSize(buf)
      const targetW = 560
      const targetH = Math.round(height / width * targetW)
      children.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [new ImageRun({
          type: 'png',
          data: buf,
          transformation: { width: targetW, height: targetH }
        })]
      }))
      const f = task.files?.find(x => x.id === v.fileId)
      const student = f?.studentId ? task.students?.find(s => s.id === f.studentId) : null
      children.push(p(`（${student ? student.name + ' · ' : ''}${f?.name || v.fileId}${v.pageIndex > 0 ? ` 第${v.pageIndex + 1}页` : ''}）`, { align: AlignmentType.CENTER, size: 18, color: '999999', after: 160 }))
    }
  }

  const doc = new Document({
    styles: { default: { document: { run: { font: '微软雅黑' } } } },
    sections: [{ properties: { page: { margin: { top: 1200, bottom: 1200, left: 1300, right: 1300 } } }, children }]
  })

  const buffer = await Packer.toBuffer(doc)
  await fsp.writeFile(filePath, buffer)
  return { ok: true, filePath }
}

module.exports = { exportWord }
