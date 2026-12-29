import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import ExcelJS from 'exceljs'
import { LanguageStore } from './languageStore.js'
import { ReviewStore } from './reviewStore.js'
import { createReviewServer } from './reviewListener.js'
import Fastify from 'fastify'
import { exportReview, registerReviewRoutes } from './reviewRoutes.js'

const network = { address: '192.168.15.2', netmask: '255.255.255.0' }
const origin = 'http://' + network.address + ':4320'
const host = network.address + ':4320'
const author = '测试填写人'
const input = {
  title: '日历样例', kind: 'language', description: '测试',
  items: [{ id: 'CAL-01', scene: '标题', text: '@@标题', format: '标题', source: 'PRIVATE_CODE.lua:10' }],
}
const payload = { author, revision: 0, answers: { 'CAL-01': { key: '0001', text: '标题' } }, submitted: true }

let root: string, languages: LanguageStore, store: ReviewStore, app: ReturnType<typeof createReviewServer>
let id: string, url: string, auth: string
async function publish(taskId: string) {
  await store.setSharing(taskId, { address: network.address, hours: 1 })
  return 'Bearer ' + new URL((await store.admin(taskId)).link!).hash.slice(1)
}
function request(path = url, token = auth, body?: unknown, remoteAddress = '192.168.15.80', headers = {}) {
  return app.inject({
    url: path, method: body ? 'PUT' : 'GET', remoteAddress, headers: { host, origin, authorization: token, ...headers },
    payload: body as object | undefined,
  })
}

function requestMethod(method: 'GET' | 'POST' | 'PUT', path = url, token = auth, body?: unknown, remoteAddress = '192.168.15.80', headers = {}) {
  return app.inject({
    url: path, method, remoteAddress,
    headers: { host, origin, authorization: token, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    payload: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function seedChineseCache(entries = '0001=标题\n0002=日期\n0003=本周大事件') {
  const source = await languages.createSource()
  await writeFile(join(root, 'Doc/language/index.json'), JSON.stringify({
    schemaVersion: 1, updatedAt: '2026-01-01', revision: 2,
    sources: [{ ...source, fileName: 'zh_CN.txt', title: 'zh_CN.txt', lastSyncedAt: '2026-01-01' }],
  }))
  await writeFile(join(root, 'Doc/language/cache', source.id + '.txt'), entries)
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'baytools-review-test-'))
  languages = new LanguageStore(root)
  await languages.init()
  store = new ReviewStore(root, languages)
  app = createReviewServer(store, network)
  id = (await store.createOrVersion(input)).id
  url = '/r/' + id + '/data'
  auth = await publish(id)
})

afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  await app.close()
  await rm(root, { recursive: true, force: true })
})

describe('review screenshots', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgZGD4DwABCAEBfBRbtQAAAABJRU5ErkJggg=='
  const secondPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='
  const mark = { id: 'CAL-01', x: 0.125, y: 0.25, width: 0.5, height: 0.75 }
  const upload = { version: 1, image: png, marks: [{ ...mark, text: '标题', path: 'PRIVATE_CAPTURE.png' }] }

  it('attaches to a live version without modifying its definition, share, answers, revisions or exports', async () => {
    expect((await request(url, auth, payload)).statusCode).toBe(200)
    const folder = join(root, 'Doc/reviews', id)
    const before = await store.admin(id)
    const state = await readFile(join(folder, 'state.json'), 'utf8')
    const definition = await readFile(join(folder, 'v1.json'), 'utf8')
    const manager = Fastify()
    try {
      const { store: local } = registerReviewRoutes(manager, root, languages)
      await local.init()
      const endpoint = '/api/reviews/' + id
      const exported = (await manager.inject(endpoint + '/export.json')).body
      const result = await manager.inject({ method: 'POST', url: endpoint + '/screenshots', payload: upload })
      expect(result.statusCode).toBe(200)
      expect(result.json()).toEqual({ version: 1, attached: ['CAL-01'] })
      expect(await readFile(join(folder, 'state.json'), 'utf8')).toBe(state)
      expect(await readFile(join(folder, 'v1.json'), 'utf8')).toBe(definition)
      expect((await manager.inject(endpoint + '/export.json')).body).toBe(exported)
      const screenshots = [{ image: png, marks: [mark] }]
      expect(await store.admin(id)).toEqual({ ...before, screenshots })
      const publicData = await request()
      expect(publicData.json().screenshots).toEqual(screenshots)
      expect(publicData.body).not.toMatch(/PRIVATE_|screenshots\.json|source|grant|history/)
      const fresh = new ReviewStore(root, languages)
      await fresh.init()
      expect((await fresh.read(id, network.address, auth)).screenshots).toEqual(screenshots)
      await store.createOrVersion(input, id)
      expect((await request()).json().screenshots).toBeUndefined()
      expect((await store.admin(id)).screenshots).toBeUndefined()
      await expect(store.attachScreenshot(id, upload)).rejects.toMatchObject({ statusCode: 409 })
    } finally {
      await manager.close()
    }
  })

  it('keeps unmatched marks on older images, reuses identical images and drops empty ones', async () => {
    const other = { ...mark, id: 'CAL-02', y: 0 }
    const two = await store.createOrVersion({ ...input, items: [...input.items, { id: other.id, scene: '日期', text: '日期' }] })
    const second = { ...other, text: '@@日期' }
    await store.attachScreenshot(two.id, { ...upload, marks: [...upload.marks, second] })
    await expect(store.attachScreenshot(two.id, { ...upload, marks: [second, second] })).rejects.toMatchObject({ statusCode: 400 })
    await store.attachScreenshot(two.id, { ...upload, image: secondPng })
    expect((await store.admin(two.id)).screenshots).toEqual([{ image: png, marks: [other] }, { image: secondPng, marks: [mark] }])
    await store.attachScreenshot(two.id, { ...upload, image: secondPng, marks: [second] })
    expect((await store.admin(two.id)).screenshots).toEqual([{ image: secondPng, marks: [mark, other] }])
  })

  it('rejects invalid PNG data, unrelated items, bad coordinates and non-language tasks before saving', async () => {
    const row = upload.marks[0]
    for (const bad of [
      { image: 'https://example.com/a.png' }, { image: 'data:image/png;base64,SGVsbG8=' },
      { image: png.slice(0, -8) }, { image: png.replace('ZGD4', 'ABCD') }, { marks: [] },
      ...[{ text: '日期' }, { id: 'CAL-03' }, { x: -1 }, { x: '0' }, { y: 0.3 }, { width: 0 }, { height: NaN }]
        .map(changes => ({ marks: [{ ...row, ...changes }] })),
    ]) {
      await expect(store.attachScreenshot(id, { ...upload, ...bad })).rejects.toMatchObject({ statusCode: 400 })
    }
    const image = 'data:image/png;base64,' + 'A'.repeat(23 * 1024 * 1024)
    await expect(store.attachScreenshot(id, { ...upload, image })).rejects.toMatchObject({ statusCode: 413 })
    const effect = await store.createOrVersion({ ...input, kind: 'effect' })
    await expect(store.attachScreenshot(effect.id, upload)).rejects.toMatchObject({ statusCode: 400 })
    expect((await store.admin(id)).screenshots).toBeUndefined()
  })

  it('allows only the authorized task to read images and never lets a shared client upload or overwrite', async () => {
    await store.attachScreenshot(id, upload)
    const other = await store.createOrVersion(input)
    const token = await publish(other.id)
    expect((await request(url, token)).statusCode).toBe(404)
    expect((await request('/r/' + other.id + '/data', token)).json().screenshots).toBeUndefined()
    for (const path of ['/r/' + id + '/screenshots', '/api/reviews/' + id + '/screenshots']) {
      expect((await requestMethod('POST', path, auth, upload)).statusCode).toBe(404)
    }
    expect((await request(url, auth, { ...payload, screenshots: [] })).statusCode).toBe(200)
    expect((await request()).json().screenshots).toEqual([{ image: png, marks: [mark] }])
    await store.setSharing(id, null)
    expect((await request()).statusCode).toBe(404)
  })
})

describe('review boundary', () => {
  it('exposes only an empty client shell without a link secret, never a directory or management route', async () => {
    const shell = await request('/r/' + id, '')
    expect(shell.statusCode).toBe(200)
    expect(shell.headers['content-security-policy']).toContain("frame-ancestors 'none'")
    expect(shell.body).not.toContain(input.title)
    for (const path of ['/', '/api/session', '/api/reviews', '/api/settings', '/Doc/reviews/', '/r/' + id + '/state.json']) {
      expect((await request(path)).statusCode).toBe(404)
    }
    const data = await request()
    expect(data.statusCode).toBe(200)
    expect(data.headers['cache-control']).toBe('no-store')
    expect(data.json().items[0].text).toEqual('@@标题')
    expect(data.body).not.toMatch(/PRIVATE_CODE|history|secret|source|grant|cacheTime|checks|link/)
  })

  it('rejects other networks, hosts, origins, absent/foreign keys, and unshared tasks', async () => {
    const other = await store.createOrVersion({ ...input, title: '私有任务' })
    const path = '/r/' + other.id
    expect((await request(path)).statusCode).toBe(404)
    expect((await request(path + '/data', auth)).statusCode).toBe(404)
    const otherAuth = await publish(other.id)
    for (const token of ['', 'Bearer invalid', otherAuth]) {
      expect((await request(url, token)).statusCode).toBe(404)
      expect((await request(url, token, payload)).statusCode).toBe(404)
    }
    expect((await request(url, auth, undefined, '192.168.14.4', { 'x-forwarded-for': network.address })).statusCode).toBe(404)
    for (const headers of [{ host: '127.0.0.1:4319' }, { origin: 'null' }, { origin: 'http://example.test' }]) {
      expect((await request(url, auth, payload, undefined, headers)).statusCode).toBe(404)
    }
    expect((await store.admin(id)).revision).toBe(0)
  })

  it('revokes both reads and writes on stop, rotation and expiry, preserving drafts on restart', async () => {
    expect((await request(url, auth, { ...payload, submitted: false })).statusCode).toBe(200)
    const fresh = new ReviewStore(root, languages)
    await fresh.init()
    expect((await fresh.read(id, network.address, auth)).answers).toMatchObject(payload.answers)
    await store.setSharing(id, null)
    expect((await request()).statusCode).toBe(404)
    const next = await publish(id)
    expect(next).not.toBe(auth)
    expect((await request(url, auth, payload)).statusCode).toBe(404)
    expect((await request(url, next)).statusCode).toBe(200)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 3600001)
    expect((await request(url, next)).statusCode).toBe(404)
    expect((await request(url, next, payload)).statusCode).toBe(404)
  })

  it('protects concurrent updates, a locked task and new versions; keeps old answers local', async () => {
    const responses = await Promise.all([request(url, auth, payload), request(url, auth, payload)])
    expect(responses.map(r => r.statusCode).sort()).toEqual([200, 409])
    await store.lock(id, true)
    expect((await request(url, auth, { ...payload, revision: 1 })).statusCode).toBe(403)
    const updated = await store.createOrVersion({ ...input, title: '第二版' }, id)
    expect(updated.history[0].answers).toMatchObject(payload.answers)
    expect(updated.version).toBe(2)
    expect(updated.readOnly).toBe(true)
    await store.lock(id, false)
    expect((await request()).json()).toMatchObject({ title: '第二版', answers: {}, revision: 2 })
    expect((await request()).body).not.toContain('0001')
    expect((await request(url, auth, { ...payload, revision: 1 })).statusCode).toBe(409)
  })

  it('validates required fields, rejects foreign rows and verifies exact zh_CN key matches in admin and Excel', async () => {
    expect((await request(url, auth, { ...payload, answers: {} })).statusCode).toBe(400)
    expect((await request(url, auth, { ...payload, answers: { XXX: {} } })).statusCode).toBe(400)
    const source = await languages.createSource()
    await writeFile(join(root, 'Doc/language/index.json'), JSON.stringify({ sources: [{ ...source, fileName: 'zh_CN.txt', lastSyncedAt: '2026-01-01' }] }))
    await writeFile(join(root, 'Doc/language/cache', source.id + '.txt'), 'OTHER=0001\n0001=标题')
    expect((await request(url, auth, payload)).statusCode).toBe(200)
    const detail = await store.admin(id)
    expect(detail.checks['CAL-01']).toEqual('与中文缓存一致')
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(Uint8Array.from(await exportReview(detail)).buffer)
    expect(workbook.worksheets[0].getCell('I2').value).toBe('PRIVATE_CODE.lua:10')
    expect(workbook.worksheets[0].getCell('J2').value).toBe('0001')
    await request(url, auth, { ...payload, revision: 1, answers: { 'CAL-01': { key: 'NEW', text: '{0}' } } })
    expect((await store.admin(id)).checks['CAL-01']).toMatch(/未命中.*占位符/)
  })

  it('constrains effect media, decisions and custom replies', async () => {
    await expect(store.createOrVersion({ ...input, kind: 'effect', items: [{ ...input.items[0], media: 'file:///private' }] })).rejects.toMatchObject({ statusCode: 400 })
    await store.createOrVersion({ ...input, kind: 'effect' }, id)
    const change = { author, revision: 1, submitted: true, answers: { 'CAL-01': { decision: 'change' } } }
    expect((await request(url, auth, change)).statusCode).toBe(400)
    expect((await request(url, auth, { ...change, answers: { 'CAL-01': { decision: 'pass' } } })).statusCode).toBe(200)
    await store.createOrVersion({ ...input, kind: 'custom', html: '<button>确认</button>' }, id)
    const custom = { ...payload, revision: 3, answers: { custom: { data: { pick: 'A' } } }, grant: {}, title: 'altered' }
    expect((await request(url, auth, { ...custom, answers: { custom: { data: {} } } })).statusCode).toBe(400)
    expect((await request(url, auth, { ...payload, revision: 2 })).statusCode).toBe(409)
    const response = await request(url, auth, custom)
    expect(response.json()).toMatchObject({ revision: 4, submitted: true })
    expect((await request()).json()).toMatchObject({ title: input.title, answers: custom.answers, version: 3, submitted: true })
  })

  it('supports optional language author and key, hide, and pending resolutions', async () => {
    const task = await store.createOrVersion({
      ...input,
      items: [
        ...input.items,
        { id: 'CAL-02', scene: '副标题', text: '@@副标题', format: '副标题', source: 'PRIVATE_CODE.lua:11' },
        { id: 'CAL-03', scene: '说明', text: '@@说明', format: '说明', source: 'PRIVATE_CODE.lua:12' },
      ],
    })
    id = task.id
    url = '/r/' + id + '/data'
    auth = await publish(id)

    const response = await request(url, auth, {
      revision: 0,
      submitted: true,
      answers: {
        'CAL-01': { resolution: 'key', key: '0001', text: '标题' },
        'CAL-02': { resolution: 'hide', comment: '该状态不展示这条文字', params: '无需参数' },
        'CAL-03': { resolution: 'pending', comment: '等策划确认展示位置' },
      },
    })
    expect(response.statusCode).toBe(200)
    const detail = await store.admin(id)
    expect(detail.author).toBe('')
    expect(detail.completed).toBe(3)
    expect(detail.answers['CAL-01']).toMatchObject({ resolution: 'key', key: '0001' })
    expect(detail.answers['CAL-02']).toMatchObject({ resolution: 'hide', comment: '该状态不展示这条文字', params: '无需参数' })
    expect(detail.answers['CAL-02'].key).toBeFalsy()
    expect(detail.answers['CAL-03']).toMatchObject({ resolution: 'pending', comment: '等策划确认展示位置' })
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(Uint8Array.from(await exportReview(detail)).buffer)
    expect(workbook.worksheets[0].getCell('J3').value).toBe('')
    expect(workbook.worksheets[0].getCell('O3').value).toBe('不显示')
    expect(workbook.worksheets[0].getCell('J4').value).toBe('')
    expect(workbook.worksheets[0].getCell('O4').value).toBe('待定')

    expect((await request(url, auth, {
      revision: detail.revision,
      submitted: true,
      answers: {
        'CAL-01': { resolution: 'unknown', key: '0001', text: '标题' },
        'CAL-02': { resolution: 'hide' },
        'CAL-03': { resolution: 'pending' },
      },
    })).statusCode).toBe(400)
    expect((await request(url, auth, {
      revision: detail.revision,
      submitted: true,
      answers: {
        'CAL-01': { resolution: 'key', text: '标题' },
        'CAL-02': { resolution: 'hide' },
        'CAL-03': { resolution: 'pending' },
      },
    })).statusCode).toBe(400)

    const draft = await request(url, auth, {
      revision: detail.revision,
      submitted: false,
      answers: {
        'CAL-01': { resolution: 'key', key: '0001', text: '标题' },
        'CAL-02': { resolution: 'key', key: '0002', text: '日期' },
        'CAL-03': { resolution: 'pending', comment: '保留备注' },
      },
    })
    expect(draft.statusCode).toBe(200)
    const switched = await request(url, auth, {
      revision: draft.json().revision,
      submitted: false,
      answers: {
        'CAL-01': { resolution: 'key', key: '0001', text: '标题' },
        'CAL-02': { resolution: 'hide', key: '0002', comment: '不显示', params: '保留参数' },
        'CAL-03': { resolution: 'pending', comment: '保留备注' },
      },
    })
    expect(switched.statusCode).toBe(200)
    expect((await store.admin(id)).answers['CAL-02']).toMatchObject({ resolution: 'hide', comment: '不显示', params: '保留参数' })
    expect((await store.admin(id)).answers['CAL-02'].key).toBeFalsy()
  })

  describe('shared Chinese cache sync', () => {
    const configuredUrl = 'https://private.example.test/local/zh_CN.txt?signature=LOCAL_ONLY'
    async function configuredSource() {
      await seedChineseCache()
      const [source] = await languages.listSources()
      return languages.updateSourceUrl(source.id, configuredUrl, (await languages.getSource(source.id)).revision)
    }
    const sync = (body: unknown = {}, token = auth, ip = '192.168.15.80', headers = {}) =>
      requestMethod('POST', '/r/' + id + '/sync', token, body, ip, headers)

    it('updates only the configured cache, including for read-only tasks, and enforces the shared cooldown', async () => {
      const source = await configuredSource()
      const privateData = await languages.setFavorite(source.id, '0001', true, source.revision)
      await store.lock(id, true)
      const original = await store.admin(id)
      const download = vi.fn(async () => new Response('0001=标题已更新\n0004=新的词条'))
      vi.stubGlobal('fetch', download)
      const result = await sync()
      expect(result.statusCode).toBe(200)
      expect(result.json()).toEqual({ cacheTime: expect.any(String), entryCount: 2 })
      expect(result.body).not.toMatch(/private|LOCAL_ONLY|favorite|revision|\.txt|0001|标题/)
      expect(download).toHaveBeenCalledWith(new URL(configuredUrl), expect.any(Object))
      const updated = await languages.getSource(source.id)
      expect(updated).toMatchObject({
        lastSyncedAt: result.json().cacheTime, entryCount: 2, url: privateData.url, title: privateData.title,
        fileName: privateData.fileName, favorites: privateData.favorites,
      })
      expect(updated.favorites[0].content).toBe('标题')
      const lookup = await requestMethod('POST', '/r/' + id + '/search', auth, { query: '0001', mode: 'exact', page: 1 })
      expect(lookup.json().items).toEqual([{ key: '0001', content: '标题已更新' }])
      expect(await store.admin(id)).toMatchObject({
        revision: original.revision, answers: original.answers, history: original.history, readOnly: true,
      })
      const retry = await sync()
      expect(retry.statusCode).toBe(429)
      expect(retry.json().retryAfterMs).toBeGreaterThan(0)
      await expect(languages.syncSource(source.id, configuredUrl)).rejects.toMatchObject({ statusCode: 429 })
      expect(download).toHaveBeenCalledTimes(1)
    })

    it('denies unconfigured sources, foreign links and origins, and never accepts client source settings', async () => {
      const download = vi.fn()
      vi.stubGlobal('fetch', download)
      expect((await sync()).statusCode).toBe(503)
      await seedChineseCache()
      expect((await sync()).statusCode).toBe(503)
      const [source] = await languages.listSources()
      const configured = await languages.updateSourceUrl(source.id, configuredUrl, (await languages.getSource(source.id)).revision)
      for (const bad of [{ url: configuredUrl }, { id: source.id }, { lang: 'en_US' }, [], 'invalid']) {
        expect((await sync(bad)).statusCode).toBe(400)
      }
      for (const headers of [{ host: '127.0.0.1:4319' }, { origin: 'http://example.test' }, { 'content-type': 'text/plain' }]) {
        expect((await sync({}, auth, '192.168.15.80', headers)).statusCode).toBe(404)
      }
      expect((await sync({}, '')).statusCode).toBe(404)
      expect((await sync({}, auth, '192.168.14.8')).statusCode).toBe(404)
      expect((await requestMethod('GET', '/r/' + id + '/sync', auth)).statusCode).toBe(404)
      for (const kind of ['effect', 'custom']) {
        const other = await store.createOrVersion({ ...input, kind, html: '<p>test</p>' })
        const otherAuth = await publish(other.id)
        expect((await sync({}, otherAuth)).statusCode).toBe(404)
        expect((await requestMethod('POST', '/r/' + other.id + '/sync', otherAuth, {})).statusCode).toBe(404)
      }
      await languages.updateSourceUrl(source.id, 'https://private.example.test/en_US.txt', configured.revision)
      expect((await sync()).statusCode).toBe(503)
      expect(download).not.toHaveBeenCalled()
    })

    it('does not expose upstream errors or replace valid data after download failure', async () => {
      const source = await configuredSource()
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Cannot reach ' + configuredUrl)))
      const result = await sync()
      expect(result.statusCode).toBe(502)
      expect(result.body).not.toMatch(/private|LOCAL_ONLY|zh_CN|Cannot reach/)
      expect(await languages.getSource(source.id)).toEqual(source)
      expect((await languages.searchEntries(source.id, '0001', 1, 'exact')).items[0].content).toBe('标题')
    })

    it.each(['revoked', 'reconfigured', 'redirected'])('rechecks access and the language before writing when %s', async reason => {
      const source = await configuredSource()
      vi.stubGlobal('fetch', vi.fn(async () => {
        const response = new Response('0001=不应写入')
        if (reason === 'revoked') await store.setSharing(id, null)
        if (reason === 'reconfigured') await languages.updateSourceUrl(source.id, 'https://other.test/zh_CN.txt', source.revision)
        if (reason === 'redirected') Object.defineProperty(response, 'url', { value: 'https://other.test/en_US.txt' })
        return response
      }))
      const result = await sync()
      expect(result.statusCode).toBe(reason === 'revoked' ? 404 : 503)
      expect(result.body).not.toMatch(/private|LOCAL_ONLY|other.test/)
      expect((await languages.getSource(source.id)).lastSyncedAt).toBe(source.lastSyncedAt)
      languages.clearCache()
      expect((await languages.searchEntries(source.id, '0001', 1, 'exact')).items[0].content).toBe('标题')
    })
  })

  it('paginates shared matches in the same order as the built-in tool and never merges private favorites', async () => {
    const search = (query: string, mode: 'fuzzy' | 'exact', page: number) =>
      requestMethod('POST', '/r/' + id + '/search', auth, { query, mode, page })
    const entries = Array.from({ length: 21 }, (_, i) => 'KEY_' + i + '=本周活动' + i)
    await seedChineseCache([...entries, 'PREFIX=周次', 'EXACT=周'].join('\n'))
    const [source] = await languages.listSources()
    const before = await languages.getSource(source.id)
    await languages.setFavorite(source.id, 'KEY_10', true, before.revision)
    const snapshot = await languages.getSource(source.id)
    const readFavorites = vi.spyOn(languages, 'searchFavorites')
    const writeFavorites = vi.spyOn(languages, 'setFavorite')
    for (const page of [1, 2, 3, 9]) {
      const response = await search(' 周 ', 'fuzzy', page)
      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({
        ...await languages.searchEntries(source.id, '周', page, 'fuzzy'), cacheTime: '2026-01-01',
      })
      expect(response.json()).toMatchObject({ page: Math.min(3, page), pageSize: 10, total: 23, totalPages: 3 })
      expect(response.body).not.toMatch(/url|[sS]ource|revision|\.txt|favorite|grant|history/)
    }
    expect((await search('key_10', 'exact', 1)).json().items).toEqual([{ key: 'KEY_10', content: '本周活动10' }])
    expect((await search('周', 'exact', 1)).json().items).toEqual([{ key: 'EXACT', content: '周' }])
    expect((await search('活动', 'exact', 2)).json()).toMatchObject({ items: [], total: 0, page: 1, totalPages: 1 })
    expect(readFavorites).not.toHaveBeenCalled()
    expect(writeFavorites).not.toHaveBeenCalled()
    expect(await languages.getSource(source.id)).toEqual(snapshot)
    expect((await store.admin(id)).revision).toBe(0)
  })

  it('restricts paged requests to one valid nonempty search with a positive integer page', async () => {
    const route = '/r/' + id + '/search'
    const base = { query: '日期', mode: 'fuzzy', page: 1 }
    expect((await requestMethod('POST', route, auth, base)).statusCode).toBe(503)
    await seedChineseCache()
    for (const bad of [
      { query: '' }, { query: '   ' }, { mode: 'all' }, { mode: null }, { exact: false }, { page: 0 },
      { page: 1.5 }, { page: -1 }, { page: null }, { page: '1' }, { page: Number.MAX_SAFE_INTEGER + 1 },
      { pageSize: 200 }, { source: 'other' }, { favorites: true }, { mode: undefined }, { page: undefined },
    ]) {
      expect((await requestMethod('POST', route, auth, { ...base, ...bad })).statusCode).toBe(400)
    }
    expect((await requestMethod('POST', route, '', base)).statusCode).toBe(404)
    expect((await requestMethod('POST', route, auth, base, '192.168.14.4')).statusCode).toBe(404)
    const effect = await store.createOrVersion({ ...input, kind: 'effect' })
    const token = await publish(effect.id)
    expect((await requestMethod('POST', '/r/' + effect.id + '/search', token, base)).statusCode).toBe(404)
    expect((await requestMethod('POST', route, token, base)).statusCode).toBe(404)
    expect((await requestMethod('POST', '/r/' + id + '/favorites', auth, base)).statusCode).toBe(404)
  })

  it('limits lookup results, prioritizes exact entries, and keeps rate limits separate from edits', async () => {
    const search = (body: object) => requestMethod('POST', '/r/' + id + '/search', auth, body)
    expect((await search({ query: '周' })).statusCode).toBe(503)
    const entries = Array.from({ length: 20 }, (_, i) => 'KEY_' + i + '=本周活动' + i)
    await seedChineseCache([...entries, 'PREFIX=周次', 'EXACT=周'].join('\n'))
    const response = await search({ query: '周' })
    expect(response.statusCode).toBe(200)
    expect(response.json().entries).toHaveLength(12)
    expect(response.json().entries.slice(0, 2)).toEqual([{ key: 'EXACT', content: '周' }, { key: 'PREFIX', content: '周次' }])
    expect(response.json().more).toBe(true)
    expect(response.body).not.toMatch(/url|[sS]ource|revision|\.txt|favorites|grant|history/)
    expect((await search({ query: '周', exact: true })).json().entries).toHaveLength(1)
    expect((await search({ query: '周', exact: 1 })).statusCode).toBe(400)
    expect((await search({ query: '周'.repeat(129) })).statusCode).toBe(400)
    expect((await search({ query: '周'.repeat(2000) })).statusCode).toBe(413)
    for (let i = 6; i < 40; i++) expect((await search({ query: '周' })).statusCode).toBe(200)
    expect((await search({ query: '周' })).statusCode).toBe(429)
    expect((await request(url, auth, payload)).statusCode).toBe(200)
  })

  it('does not return search results after the same link has been revoked during lookup', async () => {
    await seedChineseCache()
    vi.spyOn(languages, 'searchForReview').mockImplementationOnce(async () => {
      await store.setSharing(id, null)
      return { entries: [{ key: 'PRIVATE', content: '已停用' }], more: false }
    })
    const result = await requestMethod('POST', '/r/' + id + '/search', auth, { query: '标题', mode: 'exact', page: 1 })
    expect(result.statusCode).toBe(404)
    expect(result.body).not.toContain('PRIVATE')
  })

  it('distinguishes usable keys from omitted and undecided rows in JSON exports', async () => {
    const admin = Fastify()
    const { store: db } = registerReviewRoutes(admin, root, languages)
    await db.init()
    try {
      const revision = { ...payload, answers: { 'CAL-01': { resolution: 'pending', key: 'STALE', comment: '下周确认' } } }
      await db.save(id, network.address, auth, revision)
      const getExport = async () => (await admin.inject({ url: '/api/reviews/' + id + '/export.json' })).json()
      const pending = await getExport()
      expect(pending.rows[0]).toMatchObject({ resolution: 'pending', status: 'pending', keyCheckable: false, check: null })
      expect(pending.rows[0].answer).not.toHaveProperty('key')
      expect(pending.rows[0].answer.comment).toBe('下周确认')
      expect(pending.author).toBe('')
      await db.save(id, network.address, auth, { ...payload, revision: 1 })
      expect((await getExport()).rows[0]).toMatchObject({ resolution: 'key', status: 'filled', keyCheckable: true, answer: { key: '0001' } })
    } finally {
      await admin.close()
    }
  })

  it('searches language cache with the same share boundary and isolates non-language tasks', async () => {
    await seedChineseCache()
    const search = (body: unknown, token = auth, remoteAddress = '192.168.15.80', headers = {}) =>
      requestMethod('POST', '/r/' + id + '/search', token, body, remoteAddress, headers)

    const exact = await search({ query: '0002', exact: true })
    expect(exact.statusCode).toBe(200)
    expect(exact.json()).toMatchObject({ entries: [{ key: '0002', content: '日期' }], more: false, cacheTime: '2026-01-01' })
    const fuzzy = await search({ query: '事件' })
    expect(fuzzy.statusCode).toBe(200)
    expect(fuzzy.json().entries).toContainEqual({ key: '0003', content: '本周大事件' })
    expect((await search({ query: '' })).statusCode).toBe(400)
    expect((await search({ query: '标题', extra: true })).statusCode).toBe(400)
    expect((await search({ query: '标题' }, '')).statusCode).toBe(404)
    expect((await search({ query: '标题' }, auth, '192.168.14.4')).statusCode).toBe(404)
    expect((await requestMethod('GET', '/r/' + id + '/search', auth)).statusCode).toBe(404)

    const effect = await store.createOrVersion({ ...input, kind: 'effect', title: '效果确认' })
    const effectAuth = await publish(effect.id)
    expect((await requestMethod('POST', '/r/' + effect.id + '/search', effectAuth, { query: '标题' })).statusCode).toBe(404)
  })
})
