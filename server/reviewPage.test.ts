// @ts-expect-error jsdom is a test-only dependency without bundled declarations.
import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import { reviewPage } from './reviewPage.js'
import { thumbnailCrop } from '../shared/reviewThumbnail.js'

function pageData() {
  return {
    title: '赛季日历多语言',
    description: '请填写临时文案的正式 key。',
    kind: 'language',
    version: 1,
    items: [
      { id: 'CAL-01', scene: '日历标题', text: '赛季日历', format: '赛季日历', page: 'SeasonCalendar' },
      { id: 'CAL-02', scene: '日期', text: '第 {0} 天', format: '第 {0} 天', page: 'SeasonCalendar' },
    ],
    revision: 2,
    answers: {},
    author: '',
    submitted: false,
    readOnly: false,
    updatedAt: new Date().toISOString(),
  }
}

type PageOptions = { path?: string; storage?: Storage | null }

function searchResponse(query: string, page = 1, mode = 'fuzzy') {
  const entries = query === '周'
    ? Array.from({ length: mode === 'exact' ? 1 : 11 }, (_, i) => ({ key: 'WEEK_' + i, content: i ? '周次' + i : '周' }))
    : [{ key: 'TITLE', content: '赛季手册' }]
  return Response.json({
    items: entries.slice((page - 1) * 10, page * 10), page, pageSize: 10,
    total: entries.length, totalPages: Math.ceil(entries.length / 10), cacheTime: '2026-12-24T02:26:18Z',
  })
}

function open(data: unknown, html?: string, settings: PageOptions = {}) {
  const source = reviewPage()
  const writeText = vi.fn(async (_value: string) => {})
  const fetchMock = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      const { query, page, mode } = JSON.parse(String(options.body))
      return searchResponse(query, page, mode)
    }
    if (!options?.method) return new Response(JSON.stringify(html ? { ...(data as object), kind: 'custom', items: [], html } : data), { status: 200 })
    return new Response(JSON.stringify({ ...(data as object), revision: 3, answers: JSON.parse(String(options.body)).answers }), { status: 200 })
  })
  const dom = new JSDOM(source, {
    url: 'http://127.0.0.1:4320' + (settings.path || '/r/demo') + '#secret',
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    beforeParse(window: any) {
      Object.defineProperty(window, 'fetch', { value: fetchMock })
      Object.defineProperty(window.navigator, 'clipboard', { value: { writeText } })
      if (settings.storage === null) {
        Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage disabled') } })
      } else if (settings.storage) {
        Object.defineProperty(window, 'localStorage', { value: settings.storage })
      }
    },
  })
  return { dom, fetchMock, writeText }
}

async function openLookup(data = pageData(), settings?: PageOptions) {
  const view = open(data, undefined, settings)
  const doc: Document = view.dom.window.document
  await vi.waitFor(() => expect(doc.querySelector('#favorite-query')).toBeTruthy())
  const input = doc.querySelector<HTMLInputElement>('#query')!
  const favorites = doc.querySelector<HTMLInputElement>('#favorite-query')!
  function type(field: HTMLInputElement, value: string) {
    field.value = value
    field.dispatchEvent(new view.dom.window.Event('input', { bubbles: true }))
  }
  const calls = () => view.fetchMock.mock.calls.filter(([, o]) => o?.method === 'POST').map(([, o]) => JSON.parse(String(o?.body)))
  const cards = (area: 'results' | 'favorites') => doc.querySelectorAll('#' + area + ' .language-entry-card')
  return { ...view, doc, input, favorites, type, calls, cards }
}

describe('reviewPage', () => {
  it('keeps the full mark in the thumbnail with the same scale on both axes', () => {
    for (const [imageWidth, imageHeight] of [[810,1440],[1920,1080],[640,640]]) {
      for (const mark of [
        { x: .86, y: 0, width: .14, height: .05 },
        { x: 0, y: .92, width: .35, height: .08 },
        { x: .48, y: .46, width: .04, height: .08 },
        { x: 0, y: 0, width: 1, height: 1 },
      ]) {
        const crop = thumbnailCrop(mark, imageWidth, imageHeight)
        expect(crop.width * imageWidth / (crop.height * imageHeight)).toBeCloseTo(5 / 3)
        expect(crop.x).toBeLessThanOrEqual(mark.x + 1e-8)
        expect(crop.y).toBeLessThanOrEqual(mark.y + 1e-8)
        expect(crop.x + crop.width).toBeGreaterThanOrEqual(mark.x + mark.width - 1e-8)
        expect(crop.y + crop.height).toBeGreaterThanOrEqual(mark.y + mark.height - 1e-8)
      }
    }
  })

  it('shares one screenshot across matching rows and positions the active mark without saving changes', async () => {
    const data = pageData()
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const screenshots = [{ image, marks: [
      { id: 'CAL-01', x: .12, y: .08, width: .3, height: .05 },
      { id: 'CAL-02', x: .45, y: .75, width: .25, height: .04 },
    ] }]
    const { dom, fetchMock } = open({ ...data, readOnly: true, screenshots,
      items: [...data.items, { id: 'CAL-03', scene: '隐藏按钮', text: '没有截图' }] })
    const doc: Document = dom.window.document
    await vi.waitFor(() => expect(doc.querySelectorAll('.view-shot')).toHaveLength(2))
    // jsdom does not implement dialog top-layer and focus behavior.
    const proto = dom.window.HTMLDialogElement.prototype
    proto.showModal ??= function (this: HTMLDialogElement) { this.open = true }
    proto.close ??= function (this: HTMLDialogElement) { this.open = false }
    expect(doc.querySelector('[data-id="CAL-03"].view-shot')).toBeNull()
    const row = doc.querySelector<HTMLButtonElement>('.view-shot[data-id="CAL-01"]')!
    expect(row.disabled).toBe(false)
    const titles = Array.from(doc.querySelectorAll('thead th'), th => th.textContent)
    expect(titles.slice(1,4)).toEqual(['使用场景','截图','当前文案'])
    expect(doc.querySelectorAll('tbody .scene + .screenshot + .original .find')).toHaveLength(3)
    expect(doc.querySelectorAll('tbody .screenshot .view-shot img')).toHaveLength(2)
    expect(doc.querySelector('tbody tr:last-child .screenshot')?.textContent).toBe('—')
    expect(row.textContent).toBe('')
    expect(row.getAttribute('aria-haspopup')).toBe('dialog')
    const preview = row.querySelector('img')!
    expect(preview.getAttribute('src')).toBe(image)
    Object.defineProperties(preview,{ naturalWidth: { value: 810 }, naturalHeight: { value: 1440 } })
    preview.dispatchEvent(new dom.window.Event('load'))
    const crop = row.querySelector<HTMLElement>('.shot-crop')!
    expect(parseFloat(crop.style.width)).toBeGreaterThan(100)
    expect(crop.querySelector<HTMLElement>('.thumb-mark')!.style.top).toBe('8%')
    preview.click()
    const dialog = doc.querySelector<HTMLDialogElement>('#shot-viewer')!
    const mark = dialog.querySelector<HTMLElement>('.shot-mark')!
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector('.shot-image')?.getAttribute('src')).toBe(image)
    expect(dialog.querySelector('#shot-title')?.textContent).toBe('赛季日历')
    expect(mark.dataset.id).toBe('CAL-01')
    expect([mark.style.left, mark.style.top, mark.style.width, mark.style.height]).toEqual(['12%', '8%', '30%', '5%'])
    dialog.querySelector<HTMLButtonElement>('.shot-picker button[data-id="CAL-02"]')!.click()
    expect(mark.dataset.id).toBe('CAL-02')
    expect(mark.style.top).toBe('75%')
    expect(dialog.querySelector('#shot-title')?.textContent).toBe('第 {0} 天')
    expect(dialog.querySelectorAll('img')).toHaveLength(1)
    dialog.querySelector<HTMLImageElement>('img')!.dispatchEvent(new dom.window.Event('load'))
    dialog.querySelector<HTMLButtonElement>('.shot-zoom')!.click()
    expect(dialog.querySelector('.shot-frame.zoomed')).toBeTruthy()
    dialog.querySelector<HTMLButtonElement>('.shot-close')!.click()
    expect(dialog.open).toBe(false)
    row.click()
    expect(dialog.querySelector('.shot-frame.zoomed')).toBeNull()
    expect(mark.dataset.id).toBe('CAL-01')
    dialog.click()
    expect(dialog.open).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    dom.window.close()
  })

  it('does not show screenshot actions without valid task screenshots', async () => {
    const { dom, doc } = await openLookup()
    expect(doc.querySelector('.view-shot, #shot-viewer, .screenshot, .has-shots')).toBeNull()
    expect(doc.querySelectorAll('.find')).toHaveLength(2)
    dom.window.close()
  })


  it('keeps the default text in the submitted payload and does not redraw after save', async () => {
    const { dom, fetchMock } = open(pageData())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(dom.window.document.querySelector('#author')).toBeNull()
    const key = dom.window.document.querySelector<HTMLInputElement>('.field input')!
    key.value = 'CAL_TITLE'
    key.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    key.focus()
    const before = dom.window.document.activeElement
    await new Promise((resolve) => setTimeout(resolve, 760))
    expect(fetchMock).toHaveBeenCalled()
    expect(dom.window.document.activeElement).toBe(before)
    const body = JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))
    expect(body.answers['CAL-01'].text).toBe('赛季日历')
    dom.window.close()
  })

  it('submits explicit hide and pending choices without requiring keys or a name', async () => {
    const { dom, fetchMock } = open({ ...pageData(), answers: { 'CAL-01': { key: 'OLD' } } })
    await new Promise(resolve => setTimeout(resolve, 25))
    const doc: Document = dom.window.document
    const rows = doc.querySelectorAll<HTMLTableRowElement>('tbody tr')
    const key = rows[0].querySelector('input')!
    const choose = (i: number, option: string) => rows[i].querySelector<HTMLButtonElement>('[data-resolution="' + option + '"]')!.click()
    choose(0, 'hide')
    expect(key.disabled).toBe(true)
    expect(key.value).toBe('')
    choose(0, 'key')
    expect(key.value).toBe('OLD')
    choose(0, 'hide')
    choose(1, 'pending')
    expect(doc.getElementById('count')?.textContent).toBe('已处理 2 / 2')
    expect(doc.querySelector('[data-filter="pending"] .amount')?.textContent).toBe('1')
    doc.querySelector<HTMLButtonElement>('[data-filter="pending"]')!.click()
    expect(rows[0].hidden).toBe(true)
    expect(rows[1].hidden).toBe(false)
    doc.getElementById('submit')!.click()
    await new Promise(resolve => setTimeout(resolve, 20))
    const body = JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))
    expect(body).not.toHaveProperty('author')
    expect(body.submitted).toBe(true)
    expect(body.answers['CAL-01']).toMatchObject({ resolution: 'hide', key: '' })
    expect(body.answers['CAL-02']).toMatchObject({ resolution: 'pending', key: '' })
    dom.window.close()
  })

  it('keeps the editor and language lookup on opposite sides of a separator', async () => {
    const { dom, doc } = await openLookup()
    const pane = doc.querySelector('main.sheet #sheet-pane')!
    const separator = doc.querySelector('main.sheet #splitter[role="separator"]')!
    const lookup = doc.querySelector('main.sheet #lookup')!
    expect(pane.querySelector('#tools')).toBeTruthy()
    expect(pane.querySelector('#list')).toBeTruthy()
    expect(lookup.querySelector('#language-sync')).toBeTruthy()
    expect(pane.contains(lookup)).toBe(false)
    expect(lookup.contains(pane)).toBe(false)
    expect(pane.compareDocumentPosition(separator) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(separator.compareDocumentPosition(lookup) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    dom.window.close()
  })

  it('refreshes the current query once after a scoped sync without replacing drafts, the chosen row or local favorites', async () => {
    const { dom, doc, fetchMock, input, cards } = await openLookup({
      ...pageData(), answers: { 'CAL-02': { resolution: 'pending', comment: '待复核' } },
    })
    const key = doc.querySelector<HTMLInputElement>('td.key input')!
    key.value = 'DRAFT_KEY'
    key.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    doc.getElementById('draft')!.click()
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'PUT')).toHaveLength(1))
    doc.querySelector<HTMLButtonElement>('.find')!.click()
    await vi.waitFor(() => expect(cards('results')).toHaveLength(1))
    doc.querySelector<HTMLButtonElement>('#results .favorite-icon')!.click()
    const saved = JSON.stringify(dom.window.localStorage)
    const count = fetchMock.mock.calls.length
    const sync = doc.querySelector<HTMLButtonElement>('#lookup #language-sync')!
    const cacheTime = '2027-04-16T02:26:18Z'
    let finish!: (response: Response) => void
    fetchMock.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve }))
    fetchMock.mockResolvedValueOnce(Response.json({
      items: [{ key: 'NEW_TITLE', content: '新赛季手册' }], total: 1, page: 1, pageSize: 10, totalPages: 1, cacheTime,
    }))
    sync.click()
    sync.click()
    expect(sync.disabled).toBe(true)
    expect(fetchMock.mock.calls).toHaveLength(count + 1)
    const [url, options] = fetchMock.mock.calls[count]
    expect(url).toBe('/r/demo/sync')
    expect(options?.method).toBe('POST')
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer secret' })
    expect(JSON.parse(String(options?.body))).toEqual({})
    finish(Response.json({ cacheTime, entryCount: 123 }))
    await vi.waitFor(() => expect(doc.querySelector('#results code')?.textContent).toBe('NEW_TITLE'))
    expect(doc.querySelector('#cache')?.textContent).toContain('2027')
    expect(sync.disabled).toBe(true)
    expect(fetchMock.mock.calls.slice(count).map(([path]) => path)).toEqual(['/r/demo/sync', '/r/demo/search'])
    expect(JSON.parse(String(fetchMock.mock.calls[count + 1][1]?.body))).toEqual({ query: '赛季日历', mode: 'fuzzy', page: 1 })
    expect(input.value).toBe('赛季日历')
    expect(doc.querySelector('#results .apply')?.textContent).toContain('CAL-01')
    expect(doc.querySelector<HTMLInputElement>('td.key input')!.value).toBe('DRAFT_KEY')
    expect(doc.querySelector('[data-resolution="pending"][aria-pressed="true"]')).toBeTruthy()
    expect(doc.querySelector('#favorites code')?.textContent).toBe('TITLE')
    expect(JSON.stringify(dom.window.localStorage)).toBe(saved)
    dom.window.close()
  })

  it('keeps the last successful search and cache timestamp available on a failed sync', async () => {
    const { dom, doc, fetchMock, cards } = await openLookup()
    doc.querySelector<HTMLButtonElement>('.find')!.click()
    await vi.waitFor(() => expect(cards('results')).toHaveLength(1))
    const oldTime = doc.getElementById('cache')!.textContent
    const lookup = doc.getElementById('lookup')!
    fetchMock.mockResolvedValueOnce(Response.json({ message: '中文缓存同步失败，请稍后重试' }, { status: 502 }))
    doc.getElementById('language-sync')!.click()
    await vi.waitFor(() => expect(lookup.textContent).toMatch(/同步失败|稍后重试/))
    expect(doc.getElementById('cache')!.textContent).toBe(oldTime)
    expect(doc.querySelector('#results code')?.textContent).toBe('TITLE')
    expect(doc.querySelector('#results .apply')?.textContent).toContain('CAL-01')
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/r/demo/data', '/r/demo/search', '/r/demo/sync'])
    dom.window.close()
  })

  it('searches within the shared task and only applies an explicitly chosen match', async () => {
    const { dom, fetchMock, doc, input } = await openLookup()
    const keys = doc.querySelectorAll<HTMLInputElement>('td.key input')
    doc.querySelector<HTMLButtonElement>('.find')!.click()
    await vi.waitFor(() => expect(doc.querySelector('#results .apply')).toBeTruthy())
    expect(input.value).toBe('赛季日历')
    const [url, options] = fetchMock.mock.calls.at(-1)!
    expect(url).toBe('/r/demo/search')
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer secret' })
    expect(JSON.parse(String(options?.body))).toEqual({ query: '赛季日历', mode: 'fuzzy', page: 1 })
    expect(keys[0].value).toBe('')
    doc.querySelector<HTMLButtonElement>('#results .apply')!.click()
    expect(keys[0].value).toBe('TITLE')
    expect(doc.querySelector<HTMLTextAreaElement>('td.text textarea')!.value).toBe('赛季手册')
    expect(keys[1].value).toBe('')
    expect(doc.activeElement).toBe(keys[0])
    expect(doc.querySelector('[data-filter="key"] .amount')!.textContent).toBe('1')
    dom.window.close()
  })

  it('debounces typing, pages through results, resets on match changes and clears with Escape', async () => {
    const { dom, doc, input, type, calls, cards } = await openLookup()
    const modes = doc.querySelectorAll('#lookup .language-search-mode')
    expect(modes).toHaveLength(2)
    expect(Array.from(modes[0].querySelectorAll('button'), button => button.textContent)).toEqual(['模糊搜索', '全文匹配'])
    type(input, '周次')
    type(input, '周')
    expect(calls()).toEqual([])
    await vi.waitFor(() => expect(cards('results')).toHaveLength(10))
    expect(calls()).toEqual([{ query: '周', mode: 'fuzzy', page: 1 }])
    const next = Array.from(doc.querySelectorAll<HTMLButtonElement>('#lookup button')).find(button => button.textContent?.includes('下一页'))
    next!.click()
    await vi.waitFor(() => expect(doc.querySelector('#results code')?.textContent).toBe('WEEK_10'))
    expect(calls().at(-1)).toEqual({ query: '周', mode: 'fuzzy', page: 2 })
    modes[0].querySelectorAll('button')[1].click()
    await vi.waitFor(() => expect(doc.querySelector('#results code')?.textContent).toBe('WEEK_0'))
    expect(calls().at(-1)).toEqual({ query: '周', mode: 'exact', page: 1 })
    expect(cards('results')).toHaveLength(1)
    input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.waitFor(() => expect(cards('results')).toHaveLength(0))
    expect(input.value).toBe('')
    expect(calls()).toHaveLength(3)
    dom.window.close()
  })

  it('ignores late replies and blocks stale matches during a new search', async () => {
    const { dom, doc, input, fetchMock, cards } = await openLookup()
    doc.querySelector<HTMLButtonElement>('.find')!.click()
    await vi.waitFor(() => expect(cards('results')).toHaveLength(1))
    let finish!: (response: Response) => void
    fetchMock.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve }))
    function search(query: string) {
      input.value = query
      input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter' }))
    }
    search('旧的')
    doc.querySelector<HTMLButtonElement>('#results .apply')!.click()
    expect(doc.querySelector<HTMLInputElement>('td.key input')!.value).toBe('')
    search('周')
    await vi.waitFor(() => expect(cards('results')).toHaveLength(10))
    finish(searchResponse('旧的'))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(doc.querySelector('#results code')?.textContent).toBe('WEEK_0')
    expect(doc.getElementById('results')!.hasAttribute('aria-busy')).toBe(false)
    dom.window.close()
  })

  it('pages local favorites independently and clamps after removing the final item on a page', async () => {
    const { dom, doc, input, cards, type, calls } = await openLookup()
    type(input, '周')
    await vi.waitFor(() => expect(cards('results')).toHaveLength(10))
    doc.querySelectorAll<HTMLButtonElement>('#results .favorite-icon').forEach(star => star.click())
    doc.querySelector<HTMLButtonElement>('#results .language-pagination button:last-child')!.click()
    await vi.waitFor(() => expect(doc.querySelector('#results code')?.textContent).toBe('WEEK_10'))
    doc.querySelector<HTMLButtonElement>('#results .favorite-icon')!.click()
    expect(cards('favorites')).toHaveLength(10)
    doc.querySelector<HTMLButtonElement>('#favorites .language-pagination button:last-child')!.click()
    expect(cards('favorites')).toHaveLength(1)
    expect(doc.querySelector('#favorites code')?.textContent).toBe('WEEK_10')
    doc.querySelector<HTMLButtonElement>('#favorites .remove-favorite')!.click()
    expect(cards('favorites')).toHaveLength(10)
    expect(doc.querySelector('#results .favorite-icon')!.getAttribute('aria-pressed')).toBe('false')
    expect(calls()).toHaveLength(2)
    dom.window.close()
  })

  it('keeps favorites on this browser, page and version, and filters or removes them without a request', async () => {
    const view = await openLookup()
    const { dom, doc, fetchMock, favorites, cards, type } = view
    const storage: Storage = dom.window.localStorage
    storage.setItem('unrelated', 'keep me')
    doc.querySelector<HTMLButtonElement>('.find')!.click()
    await vi.waitFor(() => expect(cards('results')).toHaveLength(1))
    doc.querySelector<HTMLButtonElement>('#results .favorite-icon')!.click()
    await vi.waitFor(() => expect(cards('favorites')).toHaveLength(1))
    expect(doc.querySelector('#favorites code')?.textContent).toBe('TITLE')
    expect(doc.querySelector('#favorites .apply')).toBeTruthy()
    expect(JSON.stringify(storage)).not.toContain('secret')
    type(favorites, '不匹配')
    await vi.waitFor(() => expect(cards('favorites')).toHaveLength(0))
    type(favorites, '赛季')
    await vi.waitFor(() => expect(cards('favorites')).toHaveLength(1))
    doc.querySelectorAll('#lookup .language-search-mode')[1].querySelectorAll('button')[1].click()
    await vi.waitFor(() => expect(cards('favorites')).toHaveLength(0))
    type(favorites, 'TITLE')
    await vi.waitFor(() => expect(cards('favorites')).toHaveLength(1))
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/r/demo/data', '/r/demo/search'])
    const other = await openLookup(pageData(), { storage, path: '/r/other' })
    const newer = await openLookup({ ...pageData(), version: 2 }, { storage })
    const restored = await openLookup(pageData(), { storage })
    await vi.waitFor(() => expect(restored.cards('favorites')).toHaveLength(1))
    expect(other.cards('favorites')).toHaveLength(0)
    expect(newer.cards('favorites')).toHaveLength(0)
    restored.doc.querySelector<HTMLButtonElement>('#favorites .remove-favorite')!.click()
    await vi.waitFor(() => expect(restored.cards('favorites')).toHaveLength(0))
    expect(restored.fetchMock).toHaveBeenCalledTimes(1)
    expect(storage.getItem('unrelated')).toBe('keep me')
    for (const page of [other, newer, restored, view]) page.dom.window.close()
  })

  it('allows copying and local stars when read-only or storage is disabled, without changing answers', async () => {
    const { dom, fetchMock, doc, cards, writeText } = await openLookup({
      ...pageData(), readOnly: true, answers: { 'CAL-02': { resolution: 'pending' } },
    }, { storage: null })
    expect(doc.querySelectorAll('[data-resolution]:disabled')).toHaveLength(6)
    expect(doc.querySelectorAll('[data-resolution="pending"][aria-pressed="true"]')).toHaveLength(1)
    doc.querySelector<HTMLButtonElement>('.find')!.click()
    await vi.waitFor(() => expect(cards('results')).toHaveLength(1))
    doc.querySelector<HTMLButtonElement>('#results .favorite-icon')!.click()
    await vi.waitFor(() => expect(cards('favorites')).toHaveLength(1))
    expect(doc.querySelector('.apply')).toBeNull()
    for (const area of ['results', 'favorites']) {
      for (const [title, text] of [['点击复制 key', 'TITLE'], ['点击复制多语言内容', '赛季手册'], ['复制完整原文行', 'TITLE=赛季手册']]) {
        doc.querySelector<HTMLButtonElement>('#' + area + ' button[title="' + title + '"]')!.click()
        await vi.waitFor(() => expect(writeText).toHaveBeenLastCalledWith(text))
      }
    }
    doc.querySelector<HTMLButtonElement>('#results .favorite-icon')!.click()
    await vi.waitFor(() => expect(cards('favorites')).toHaveLength(0))
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/r/demo/data', '/r/demo/search'])
    dom.window.close()
  })

  it('injects a sandbox bridge and accepts only child-frame messages', async () => {
    const custom = '<p>自定义表单</p>'
    const { dom, fetchMock } = open(pageData(), custom)
    await new Promise((resolve) => setTimeout(resolve, 20))
    const frame = dom.window.document.querySelector<HTMLIFrameElement>('iframe')!
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
    expect(frame.srcdoc).toContain('window.BayReview')
    const child = new JSDOM(frame.srcdoc, { runScripts: 'dangerously', url: 'about:blank' })
    const sent: unknown[] = []
    Object.defineProperty(child.window, 'parent', { value: { postMessage: (value: unknown) => sent.push(value) } })
    expect(child.window.BayReview.data).toEqual({})
    child.window.BayReview.save({ choice: 'B' })
    expect(sent).toEqual([{ type: 'save', data: { choice: 'B' } }])
    dom.window.dispatchEvent(new dom.window.MessageEvent('message', {
      origin: 'null', source: dom.window, data: { type: 'submit', data: { choice: 'other' } },
    }))
    expect(dom.window.document.getElementById('count').textContent).toContain('0 / 1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    child.window.close()
    dom.window.close()
  })

  it('shows a useful error for a malformed hash instead of a blank page', async () => {
    const dom = new JSDOM(reviewPage(), { url: 'http://127.0.0.1:4320/r/demo#%', runScripts: 'dangerously' })
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(dom.window.document.body.textContent).toContain('链接无效')
    dom.window.close()
  })

  it('renders language entries as an editable table and serializes outer fields', async () => {
    const { dom, fetchMock } = open(pageData())
    await new Promise((resolve) => setTimeout(resolve, 20))

    const table: HTMLTableElement | null = dom.window.document.querySelector('table')
    expect(table).toBeTruthy()
    const headings = Array.from(table!.querySelectorAll('thead th')).map((cell) => cell.textContent?.trim())
    expect(headings).toEqual(expect.arrayContaining(['正式 key', '最终文案', '参数说明', '备注']))
    const rows = Array.from(table!.querySelectorAll<HTMLTableRowElement>('tbody tr'))
    expect(rows).toHaveLength(2)
    expect(dom.window.document.querySelectorAll('details')).toHaveLength(0)

    const firstKey = rows[0]!.querySelector<HTMLInputElement>('.field input')!
    const secondKey = rows[1]!.querySelector<HTMLInputElement>('.field input')!
    const firstAreas = rows[0]!.querySelectorAll<HTMLTextAreaElement>('textarea')
    expect(firstAreas).toHaveLength(3)
    firstKey.value = 'CAL_TITLE'
    firstKey.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    firstAreas[0]!.value = '赛季手册'
    firstAreas[0]!.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    firstAreas[1]!.value = '{0}=日期'
    firstAreas[1]!.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    firstAreas[2]!.value = '沿用现有正式文案'
    firstAreas[2]!.dispatchEvent(new dom.window.Event('input', { bubbles: true }))

    firstKey.focus()
    firstKey.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(dom.window.document.activeElement).toBe(secondKey)
    secondKey.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
    expect(dom.window.document.activeElement).toBe(firstKey)

    expect(dom.window.document.querySelector('select')).toBeNull()
    dom.window.document.querySelector('[data-filter="todo"]').click()
    expect(rows[0]!.hidden).toBe(true)
    expect(rows[1]!.hidden).toBe(false)

    expect(dom.window.document.querySelector('#author')).toBeNull()
    const draft = dom.window.document.querySelector<HTMLButtonElement>('#draft')!
    draft.click()
    await new Promise((resolve) => setTimeout(resolve, 20))
    const body = JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))
    expect(body.answers['CAL-01']).toMatchObject({
      key: 'CAL_TITLE', text: '赛季手册', params: '{0}=日期', comment: '沿用现有正式文案',
    })
    expect(body).not.toHaveProperty('author')
    dom.window.close()
  })
})
