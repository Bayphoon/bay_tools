import { AppError } from './errors.js'
import { languageAnswerStatus, type ReviewAnswer, type ReviewInput, type ReviewItem, type ReviewRevision } from '../shared/review.js'

function invalid(message: string): never {
  throw new AppError(400, 'REVIEW_INPUT', message)
}

function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('需要 JSON 对象')
  return input as Record<string, unknown>
}

function field(input: unknown, name: string, limit = 4000, required = false): string {
  if (input === undefined && !required) return ''
  if (typeof input !== 'string' || input.length > limit || (required && !input.trim())) {
    invalid(name + '不能为空或超过 ' + limit + ' 个字符')
  }
  return input
}

function media(input: unknown): string | undefined {
  if (!input) return undefined
  if (typeof input !== 'string' || !/^data:(?:image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm));base64,[A-Za-z0-9+/]+={0,2}$/.test(input)) {
    invalid('仅支持内嵌 PNG、JPEG、WebP、GIF、MP4 或 WebM')
  }
  return input
}

export function reviewInput(value: unknown): ReviewInput {
  const { title, kind, description, items, html } = record(value)
  if (kind !== 'language' && kind !== 'effect' && kind !== 'custom') invalid('请选择任务类型')
  const result: ReviewInput = {
    title: field(title, '标题', 160, true).trim(), description: field(description, '任务说明', 8000), kind, items: [],
  }
  if (kind === 'custom') {
    result.html = field(html, '自定义 HTML', 32 * 1024 * 1024, true)
    return result
  }
  if (!Array.isArray(items) || !items.length || items.length > 500) invalid('请提供 1 至 500 条内容')
  const seen = new Set<string>()
  result.items = items.map((value): ReviewItem => {
    const row = record(value)
    const id = field(row.id, '编号', 64, true).trim()
    if (!/^[\p{L}\p{N}._-]+$/u.test(id) || id in Object.prototype || seen.has(id)) {
      invalid('编号不可重复，只能使用文字、数字、点、横线和下划线')
    }
    seen.add(id)
    return {
      id, page: field(row.page, '页面'), scene: field(row.scene, '使用场景', 4000, true),
      text: field(row.text, '当前文案', 4000, kind === 'language'),
      format: field(row.format, '建议文案'), params: field(row.params, '参数说明'),
      media: media(row.media), source: field(row.source, '代码位置'),
    }
  })
  return result
}

function checkCustomData(value: unknown, depth = 0) {
  if (!value || typeof value !== 'object') return
  if (depth >= 20) invalid('自定义数据最多嵌套 20 层')
  for (const child of Object.values(value)) checkCustomData(child, depth + 1)
}

export function completedCount(input: ReviewInput, answers: ReviewRevision['answers']): number {
  if (input.kind === 'custom') return Object.keys(answers.custom?.data ?? {}).length ? 1 : 0
  return input.items.filter(({ id }) => {
    const a = answers[id]
    return input.kind === 'language'
      ? languageAnswerStatus(a) !== 'todo'
      : a?.decision === 'pass' || (a?.decision === 'change' && a.comment?.trim())
  }).length
}

export function parseRevision(value: unknown, input: ReviewInput, version: number): ReviewRevision {
  const body = record(value)
  const submitted = body.submitted
  if (typeof submitted !== 'boolean' || !Number.isSafeInteger(body.revision)) invalid('缺少版本号或提交状态')
  const author = input.kind === 'language' ? '' : field(body.author, '填写人', 64, submitted).trim()
  const answers: ReviewRevision['answers'] = Object.create(null)
  const allowed = new Set(input.kind === 'custom' ? ['custom'] : input.items.map(row => row.id))
  for (const [id, item] of Object.entries(record(body.answers))) {
    if (!allowed.has(id)) invalid('未知条目')
    const row = record(item)
    const answer: ReviewAnswer = {}
    if (input.kind === 'custom') {
      const data = record(row.data)
      checkCustomData(data)
      if (Buffer.byteLength(JSON.stringify(data)) > 256 * 1024) invalid('自定义回填数据超过 256 KiB')
      answer.data = data
    } else {
      answer.comment = field(row.comment, '备注')
      if (input.kind === 'language') {
        const resolution = row.resolution === undefined ? 'key' : row.resolution
        if (resolution !== 'key' && resolution !== 'hide' && resolution !== 'pending') invalid('未知的多语言处理方式')
        answer.resolution = resolution
        answer.key = resolution === 'key' ? field(row.key, '正式 key', 128).trim() : ''
        answer.text = field(row.text, '最终文案')
        answer.params = field(row.params, '参数说明')
      } else if (row.decision !== undefined && row.decision !== '') {
        if (row.decision !== 'pass' && row.decision !== 'change') invalid('未知确认结果')
        answer.decision = row.decision
      }
    }
    answers[id] = answer
  }
  if (submitted && completedCount(input, answers) !== allowed.size) invalid('还有条目未完成，请补齐后提交')
  return { version, revision: Number(body.revision) + 1, author, submitted, answers, updatedAt: new Date().toISOString() }
}
