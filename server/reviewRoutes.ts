import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { languageAnswerStatus, languageResolutionOf, type AdminReview } from '../shared/review.js'
import type { LanguageStore } from './languageStore.js'
import { ReviewStore } from './reviewStore.js'
import { ReviewListener } from './reviewListener.js'

export async function exportReview(review: AdminReview) {
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('协作确认', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] })
  const language = review.kind === 'language'
  const custom = review.kind === 'custom'
  const labels = language
    ? ['编号', '页面', '使用场景', '类型', '当前 key 或配置字段', '当前文案', '建议文案格式', '参数说明', '代码位置', '最终 key', '最终文案', '参数说明（回填）', '备注', '中文缓存核对', '处理状态', '可按 key 核对']
    : custom ? ['分段序号', '自定义回复 JSON（按顺序拼接）'] : ['编号', '页面', '确认事项', '效果说明', '确认结果', '意见', '代码位置']
  const widths = language ? [16, 24, 34, 16, 22, 30, 30, 32, 54, 20, 30, 28, 28, 32, 18, 16] : custom ? [16, 80] : [16, 22, 32, 42, 16, 48, 50]
  sheet.columns = labels.map((header, i) => ({ header, width: widths[i] }))
  if (custom) {
    const data = JSON.stringify(review.answers.custom?.data ?? {}, null, 2)
    for (const chunk of data.match(/[\s\S]{1,15000}/gu) ?? []) sheet.addRow([sheet.rowCount, chunk])
  } else {
    for (const item of review.items) {
      const a = review.answers[item.id]
      const resolution = languageResolutionOf(a)
      const status = language ? languageAnswerStatus(a) : 'key'
      const statusLabel = status === 'hide' ? '不显示' : status === 'pending' ? '待定' : status === 'filled' ? '已填写 key' : status === 'todo' ? '待填写' : '—'
      const keyCheckable = language && status === 'filled' ? '是' : '否'
      sheet.addRow(language
        ? [item.id, item.page, item.scene, item.text.startsWith('@@') ? '临时文案' : '多语言', '', item.text, item.format, item.params, item.source,
          resolution === 'key' ? a?.key : '', a?.text, a?.params, a?.comment, review.checks[item.id], statusLabel, keyCheckable]
        : [item.id, item.page, item.scene, item.text, a?.decision === 'pass' ? '通过' : a?.decision === 'change' ? '需修改' : '待确认', a?.comment, item.source])
    }
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: sheet.rowCount, column: labels.length } }
  sheet.eachRow((row, i) => {
    row.height = i === 1 ? 30 : 54
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      cell.alignment = { vertical: 'middle', wrapText: true }
      cell.font = { name: 'Microsoft YaHei', size: 10, bold: i === 1, color: { argb: i === 1 ? 'FFFFFFFF' : 'FF193D49' } }
      const fill = language && column >= 10 && column <= 13 ? 'FFE5F6F1' : i % 2 === 0 ? 'FFF0F5FA' : 'FFFFFFFF'
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i === 1 ? 'FF155C60' : fill } }
    })
  })
  const info = book.addWorksheet('回填记录')
  info.columns = [{ width: 22 }, { width: 65 }]
  info.addRows([
    ['任务', review.title], ['版本', review.version],
    ...(language ? [] : [['填写人（自填）', review.author]]),
    ['状态', review.submitted ? '已提交' : '草稿'], ['更新时间', review.updatedAt], ['中文缓存时间', review.cacheTime],
  ])
  return Buffer.from(await book.xlsx.writeBuffer())
}

export function registerReviewRoutes(app: FastifyInstance, root: string, languages: LanguageStore) {
  const store = new ReviewStore(root, languages)
  const listener = new ReviewListener(store)
  app.register(async scope => {
    scope.addHook('onRequest', async (_r, reply) => { reply.header('cache-control', 'no-store') })
    type Route = { Params: { id: string } }
    scope.get('/api/reviews', async () => listener.list())
    scope.get<Route>('/api/reviews/:id', async r => store.admin(r.params.id))
    scope.post('/api/reviews', async r => store.createOrVersion(r.body))
    scope.put<Route>('/api/reviews/:id', async r => store.createOrVersion(r.body, r.params.id))
    scope.post<Route>('/api/reviews/:id/screenshots', async r => store.attachScreenshot(r.params.id, r.body))
    scope.post<Route & { Body: { address: string, hours: number } }>('/api/reviews/:id/share', async r =>
      listener.share(r.params.id, { address: r.body?.address, hours: r.body?.hours }))
    scope.post<Route>('/api/reviews/:id/stop', async r => listener.share(r.params.id, null))
    scope.post<Route & { Body: { readOnly: boolean } }>('/api/reviews/:id/lock', async r =>
      store.lock(r.params.id, r.body?.readOnly))
    scope.get<Route>('/api/reviews/:id/export.json', async (r, reply) => {
      const review = await store.admin(r.params.id)
      const { id, version, revision, kind, title, author, submitted, updatedAt, cacheTime } = review
      const rows = review.items.map(({ media: _media, ...item }) => {
        const sourceAnswer = review.answers[item.id] ?? null
        if (kind !== 'language') return { ...item, answer: sourceAnswer, check: review.checks[item.id] ?? null }
        const resolution = languageResolutionOf(sourceAnswer)
        const answer = sourceAnswer && resolution !== 'key' ? { ...sourceAnswer, key: undefined } : sourceAnswer
        const status = languageAnswerStatus(sourceAnswer)
        return { ...item, answer, resolution, status, keyCheckable: status === 'filled', check: review.checks[item.id] ?? null }
      })
      const result = { id, version, revision, kind, title, author, submitted, updatedAt, cacheTime,
        rows, custom: review.answers.custom?.data }
      return reply.type('application/json; charset=utf-8')
        .header('content-disposition', 'attachment; filename="review-' + id + '-v' + version + '.json"')
        .send(JSON.stringify(result, null, 2))
    })
    scope.get<Route>('/api/reviews/:id/export.xlsx', async (r, reply) => {
      const review = await store.admin(r.params.id)
      const filename = encodeURIComponent(review.title + '-v' + review.version + '.xlsx')
      return reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .header('content-disposition', "attachment; filename*=UTF-8''" + filename)
        .send(await exportReview(review))
    })
  })
  app.addHook('onClose', async () => listener.close())
  return { store, listener }
}
