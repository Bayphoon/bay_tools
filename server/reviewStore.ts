import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { AppError, ConflictError } from './errors.js'
import { exists, readJson, writeJson } from './filesystem.js'
import type { LanguageStore } from './languageStore.js'
import { readScreenshots, saveScreenshots } from './reviewScreenshots.js'
import { completedCount, parseRevision, reviewInput } from './reviewInput.js'
import { languageAnswerStatus, type AdminReview, type PublicReview, type ReviewInput, type ReviewRevision, type ReviewSummary } from '../shared/review.js'

function parseReviewSearch(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some(key => !['query', 'mode', 'page', 'exact'].includes(key))) {
    throw new AppError(400, 'INVALID_SEARCH', '无效的查询参数')
  }
  const { query, mode, page, exact } = body as Record<string, unknown>
  if (typeof query !== 'string' || !query.trim() || query.length > 128 || /[\x00-\x1f\x7f]/.test(query)) {
    throw new AppError(400, 'INVALID_SEARCH', '请输入 1 至 128 个字符的 key 或文案')
  }
  // Already-open pages still send the original query/exact pair.
  if (mode === undefined && page === undefined && (exact === undefined || typeof exact === 'boolean')) {
    return { query: query.trim(), options: { exact: exact === true } }
  }
  if (exact !== undefined || (mode !== 'fuzzy' && mode !== 'exact')
    || typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) {
    throw new AppError(400, 'INVALID_SEARCH', '请选择有效的匹配模式和页码')
  }
  return { query: query.trim(), options: { mode, page } as const }
}

interface Grant {
  address: string
  expiresAt: string
  secret: string
}

interface State extends ReviewRevision {
  id: string
  readOnly: boolean
  title: string
  kind: ReviewInput['kind']
  total: number
  completed: number
  grant: Grant | null
  history: ReviewRevision[]
}

function revisionOf(s: ReviewRevision): ReviewRevision {
  const { version, revision, author, answers, submitted, updatedAt } = s
  return { version, revision, author, answers, submitted, updatedAt }
}

function empty(): ReviewRevision {
  return { version: 1, revision: 0, author: '', answers: {}, submitted: false, updatedAt: new Date().toISOString() }
}

function publicView(input: ReviewInput, state: State): PublicReview {
  // Never spread the stored task, access grant, code locations or history onto the wire.
  const items = input.items.map(({ id, page, text, format, scene, params, media }) =>
    ({ id, page, text, format, scene, params, media }))
  return {
    title: input.title, description: input.description, kind: input.kind, html: input.html,
    items, readOnly: state.readOnly, ...revisionOf(state), author: input.kind === 'language' ? '' : state.author,
  }
}

function notFound(): never {
  throw new AppError(404, 'REVIEW_NOT_FOUND', '链接无效或已停止分享')
}

function active(s: State): Grant | null {
  return s.grant && Date.parse(s.grant.expiresAt) > Date.now() ? s.grant : null
}

function authorize(s: State, address: string, authorization?: string) {
  const grant = active(s)
  if (!grant || grant.address !== address || !authorization || !/^Bearer [A-Za-z0-9_-]{43}$/.test(authorization)
    || !timingSafeEqual(Buffer.from(grant.secret), Buffer.from(authorization.slice(7)))) notFound()
}

function summary(s: State): ReviewSummary {
  const { id, title, kind, readOnly, author, updatedAt, submitted, version, revision, completed, total } = s
  const grant = active(s)
  return {
    id, title, kind, readOnly, author, updatedAt, submitted, version, revision, completed, total,
    expiresAt: grant?.expiresAt ?? null,
    link: grant ? 'http://' + grant.address + ':4320/r/' + id + '#' + grant.secret : null,
  }
}

function previous(s: State): ReviewRevision[] {
  const list = [revisionOf(s), ...s.history]
  let bytes = 0
  // Coalesce autosaves from the same writer, but retain submissions and handovers.
  return list.filter((row, i) => {
    if (i && !row.submitted && row.author === list[i - 1].author && row.version === list[i - 1].version) return false
    bytes += Buffer.byteLength(JSON.stringify(row))
    return i === 0 || bytes <= 4 * 1024 * 1024
  }).slice(0, 50)
}

export class ReviewStore {
  private readonly root: string
  private readonly states = new Map<string, State>()
  private pending = Promise.resolve()
  warning: string | null = null

  constructor(projectRoot: string, private languages: LanguageStore) {
    this.root = join(projectRoot, 'Doc', 'reviews')
  }

  async init() {
    if (!await exists(this.root)) return
    for (const name of await readdir(this.root)) {
      if (!/^[a-f0-9-]{36}$/.test(name)) continue
      try {
        const s = await readJson<State>(join(this.root, name, 'state.json'))
        if (s.id !== name || !Number.isSafeInteger(s.version) || !await exists(this.definition(s))) throw new Error()
        this.states.set(name, s)
      } catch {
        this.warning = '部分任务数据不完整，已跳过。请检查 Doc/reviews 下的本机记录。'
      }
    }
  }

  // Serialize the whole check-and-save transaction, including administrative changes.
  run<T>(work: () => Promise<T>): Promise<T> {
    const result = this.pending.then(work)
    this.pending = result.then(() => undefined, () => undefined)
    return result
  }

  list() {
    return [...this.states.values()].map(summary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  grants(): Grant[] {
    return [...this.states.values()].map(active).filter((g): g is Grant => !!g)
  }

  hasPage(id: string, address: string): boolean {
    const s = this.states.get(id)
    return !!s && active(s)?.address === address
  }

  private state(id: string) {
    return this.states.get(id) ?? notFound()
  }

  private definition(s: State) {
    return join(this.root, s.id, 'v' + s.version + '.json')
  }

  private screenshotsPath(s: State) {
    return join(this.root, s.id, 'v' + s.version + '.screenshots.json')
  }

  attachScreenshot(id: string, body: unknown) {
    return this.attachScreenshots(id, (body as { version?: number } | null)?.version, [body])
  }

  attachScreenshots(id: string, version: number | undefined, frames: unknown[]) {
    return this.run(async () => {
      const s = this.state(id)
      if (s.kind !== 'language') throw new AppError(400, 'INVALID_KIND', '仅多语言回填任务可关联截图')
      if (version !== s.version) {
        throw new ConflictError('多语言任务版本已变化，请重新获取任务后截图')
      }
      const input = await readJson<ReviewInput>(this.definition(s))
      const attached = await saveScreenshots(this.screenshotsPath(s), input, frames)
      return { version: s.version, attached }
    })
  }

  private async persist(s: State, input?: ReviewInput) {
    // Immutable definitions keep embedded media out of autosaves and preserve old source mappings.
    if (input) await writeJson(this.definition(s), input)
    await writeJson(join(this.root, s.id, 'state.json'), s)
    this.states.set(s.id, s)
  }

  private async chineseSource() {
    return (await this.languages.listSources()).find(item => item.fileName === 'zh_CN.txt' || item.title === 'zh_CN.txt')
  }

  private checkLanguage(id: string, address: string, auth: string | undefined) {
    const s = this.state(id)
    authorize(s, address, auth)
    if (s.kind !== 'language') notFound()
  }

  async sync(id: string, address: string, auth: string | undefined, body: unknown) {
    const check = () => this.checkLanguage(id, address, auth)
    check()
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 0) {
      throw new AppError(400, 'INVALID_SYNC', '同步不接受任何参数')
    }
    const source = await this.chineseSource()
    if (!source?.url) throw new AppError(503, 'REVIEW_SYNC_CONFIG', '请联系发起人配置简体中文数据源')
    try {
      const result = await this.languages.syncForReview(source.id, check)
      check()
      return result
    } catch (error) {
      check()
      // The normal download errors can include the upstream URL or server response.
      if (error instanceof AppError && ['LANGUAGE_SYNC_COOLDOWN', 'REVIEW_SYNC_CONFIG', 'REVIEW_NOT_FOUND'].includes(error.code)) throw error
      throw new AppError(502, 'REVIEW_SYNC_FAILED', '中文缓存同步失败，请稍后重试或联系发起人')
    }
  }

  async search(id: string, address: string, auth: string | undefined, body: unknown) {
    this.checkLanguage(id, address, auth)
    const { query, options } = parseReviewSearch(body)
    const source = await this.chineseSource()
    if (!source) throw new AppError(503, 'LANGUAGE_CACHE_UNAVAILABLE', '中文多语言缓存尚未同步，请联系发起人')
    const result = await this.languages.searchForReview(source.id, query, options)
    this.checkLanguage(id, address, auth)
    return { ...result, cacheTime: source.lastSyncedAt ?? null }
  }

  async admin(id: string): Promise<AdminReview> {
    const s = this.state(id)
    const input = await readJson<ReviewInput>(this.definition(s))
    const checks: Record<string, string> = {}
    let cacheTime: string | null = null
    if (input.kind === 'language') {
      const source = await this.chineseSource()
      cacheTime = source?.lastSyncedAt ?? null
      const keys = new Set(Object.values(s.answers)
        .filter(item => languageAnswerStatus(item) === 'filled').map(item => item.key).filter((k): k is string => !!k))
      const texts = source && keys.size ? await this.languages.lookupKeys(source.id, keys) : new Map<string, string>()
      for (const item of input.items) {
        const a = s.answers[item.id]
        if (!a?.key || languageAnswerStatus(a) !== 'filled') continue
        const text = texts.get(a.key)
        const notes: string[] = []
        if (text === undefined) notes.push('中文缓存未命中，请同步后复核')
        else if (text !== a.text) notes.push('与缓存中文不一致')
        const markers = (value: string) => (value.match(/\{\d+\}/g) ?? []).join(',')
        const format = item.format || item.text
        if ([a.text ?? '', text ?? format].some(value =>
          markers(format) !== markers(value) || /[{}]/.test(value.replace(/\{\d+\}/g, '')))) {
          notes.push('占位符需复核')
        }
        if (a.text !== format) notes.push('文案有调整')
        checks[item.id] = notes.join(' · ') || '与中文缓存一致'
      }
    }
    const screenshots = input.kind === 'language' ? await readScreenshots(this.screenshotsPath(s)) : undefined
    return { ...summary(s), ...input, answers: s.answers, history: s.history, checks, cacheTime, screenshots }
  }

  async createOrVersion(body: unknown, id?: string) {
    const input = reviewInput(body)
    return this.run(async () => {
      const old = id ? this.state(id) : undefined
      const next: State = {
        ...empty(), id: old?.id ?? randomUUID(), title: input.title, kind: input.kind, readOnly: old?.readOnly ?? false,
        version: old ? old.version + 1 : 1, revision: old ? old.revision + 1 : 0,
        total: input.kind === 'custom' ? 1 : input.items.length, completed: 0,
        grant: old?.grant ?? null, history: old ? previous(old) : [],
      }
      await this.persist(next, input)
      return this.admin(next.id)
    })
  }

  async lock(id: string, readOnly: unknown) {
    if (typeof readOnly !== 'boolean') throw new AppError(400, 'INVALID_LOCK', '请选择只读状态')
    return this.run(async () => {
      const s = this.state(id)
      await this.persist({ ...s, readOnly, updatedAt: new Date().toISOString() })
      return this.admin(id)
    })
  }

  // Called within the listener's serialized start/stop transaction.
  async setSharing(id: string, settings: { address: string, hours: number } | null) {
    const s = this.state(id)
    const grant = settings ? {
      address: settings.address, expiresAt: new Date(Date.now() + settings.hours * 3600000).toISOString(),
      secret: randomBytes(32).toString('base64url'),
    } : null
    await this.persist({ ...s, grant, updatedAt: new Date().toISOString() })
  }

  check(id: string, address: string, auth?: string) {
    authorize(this.state(id), address, auth)
  }

  async read(id: string, address: string, auth?: string) {
    const s = this.state(id)
    authorize(s, address, auth)
    const input = await readJson<ReviewInput>(this.definition(s))
    const screenshots = input.kind === 'language' ? await readScreenshots(this.screenshotsPath(s)) : undefined
    this.check(id, address, auth)
    if (this.state(id).version !== s.version) notFound()
    return { ...publicView(input, s), screenshots }
  }

  save(id: string, address: string, auth: string | undefined, body: unknown) {
    return this.run(async () => {
      const s = this.state(id)
      authorize(s, address, auth)
      if (s.readOnly) throw new AppError(403, 'REVIEW_LOCKED', '任务已锁定为只读')
      if ((body as { revision?: number } | null)?.revision !== s.revision) {
        throw new ConflictError('该任务已有新版本或其他人已修改，请刷新后核对')
      }
      const input = await readJson<ReviewInput>(this.definition(s))
      const next = parseRevision(body, input, s.version)
      const updated = { ...s, ...next, completed: completedCount(input, next.answers),
        history: s.revision ? previous(s) : s.history }
      authorize(s, address, auth)
      await this.persist(updated)
      // Acknowledge the write without sending the whole embedded video or custom page again.
      return { revision: next.revision, submitted: next.submitted, updatedAt: next.updatedAt }
    })
  }
}
