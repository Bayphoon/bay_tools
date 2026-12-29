import Fastify, { type FastifyInstance } from 'fastify'
import * as zlib from 'node:zlib'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { type AndroidSession } from './androidDevice.js'
import { changedLuaFiles, loadLuaFiles } from './androidProject.js'
import { registerAndroidRoutes } from './androidRoutes.js'
import { calendarModules, type CalendarPlan } from './calendarCapture.js'
import { LanguageStore } from './languageStore.js'
import { ReviewStore } from './reviewStore.js'
import { createReviewServer } from './reviewListener.js'
import { readJson } from './filesystem.js'

const serial = 'test_usb'
const appIdentifier = 'com.gamespark.topking.debug'
const target = { serial, appIdentifier }
const plan = await readJson<CalendarPlan>('scripts/season-calendar.capture.json')
const definition = { kind: 'language', title: '赛季日历', description: '',
  items: plan.items.map(item => ({ id: item.id, text: '@@' + item.text, scene: item.text })) }
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgZGD4DwABCAEBfBRbtQAAAABJRU5ErkJggg=='
const mark = (index: number) => ({ id: plan.items[index].id, text: plan.items[index].text,
  x: .1, y: .3, width: .5, height: .1 })
let root: string, lua: string, id: string, store: ReviewStore, app: FastifyInstance
let device: AndroidSession, connect: ReturnType<typeof vi.fn<() => Promise<AndroidSession>>>
const call = (name: string, payload: object) => app.inject({ method: 'POST', url: '/api/android/' + name, payload })
const input = () => ({ project: root, reviewId: id, version: 1 })

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'baytools-android-test-'))
  lua = join(root, 'Assets/Main/LuaScripts')
  await mkdir(join(root, 'ProjectSettings'))
  await writeFile(join(root, 'ProjectSettings/ProjectVersion.txt'), 'test')
  for (const key of calendarModules) {
    const file = join(lua, key + '.lua')
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, 'return {}')
  }
  const languages = new LanguageStore(root)
  await languages.init()
  store = new ReviewStore(root, languages)
  id = (await store.createOrVersion(definition)).id
  device = {
    info: { appIdentifier, productName: 'Top King', luaReady: true },
    execute: vi.fn(async () => 'ok'), push: vi.fn(async () => 'written'),
    screenshot: vi.fn(async () => Buffer.alloc(0)), close: vi.fn(async () => {}),
  }
  connect = vi.fn(async () => device)
  app = Fastify()
  registerAndroidRoutes(app, store, {
    list: async () => [{ serial, state: 'device', model: 'Test' }], connect,
  })
})
afterEach(async () => {
  await app.close()
  await rm(root, { recursive: true, force: true })
})

describe('Android management and calendar capture', () => {
  it('checks local task and source without a device and stops if either changed', async () => {
    const before = await call('preflight', input())
    expect(before.statusCode).toBe(200)
    const check = before.json()
    expect(check.files).toEqual(calendarModules.map(key => key + '.lua'))
    expect(check.items).toHaveLength(6)
    expect(check.existing).toBe(0)
    expect(check.digest).toMatch(/^[0-9a-f]{64}$/)
    expect(before.body).not.toContain('return {}')
    await writeFile(join(lua, check.files[0]), 'return { changed = true }')
    expect((await call('capture', { ...target, ...input(), digest: check.digest })).statusCode).toBe(409)
    await store.createOrVersion({ ...definition, items: definition.items.slice(1) }, id)
    expect((await call('preflight', input())).statusCode).toBe(409)
    expect((await call('preflight', { ...input(), version: 2 })).statusCode).toBe(400)
    expect(connect).not.toHaveBeenCalled()
  })

  it('scans staged and untracked project Lua, skips unrelated files and blocks traversal', async () => {
    const git = promisify(execFile)
    await git('git', ['init', '-q', root])
    await git('git', ['-C', root, 'add', 'Assets/Main/LuaScripts/' + calendarModules[0] + '.lua'])
    await writeFile(join(root, 'unrelated.lua'), 'not a module')
    await writeFile(join(lua, 'ignored.lua.meta'), 'meta')
    expect((await changedLuaFiles(root)).files).toEqual(calendarModules.map(key => key + '.lua').sort())
    const file = calendarModules[0] + '.lua'
    expect((await loadLuaFiles(root, ['Assets/Main/LuaScripts/' + file]))[0].key).toBe(calendarModules[0])
    for (const files of [['../../../unrelated.lua'], ['C:\\temp\\a.lua'], ['!broken.lua'], [file, file], [], ['x.luac']]) {
      await expect(loadLuaFiles(root, files)).rejects.toMatchObject({ statusCode: 400 })
    }
    await writeFile(join(lua, 'notText.lua'), Buffer.from([1, 0, 42]))
    await expect(loadLuaFiles(root, ['notText.lua'])).rejects.toMatchObject({ statusCode: 400 })
  })

  it('requires an explicit device check, refuses changed apps, and closes every connection', async () => {
    const payload = { ...target, code: 'return 1' }
    expect((await call('execute', payload)).statusCode).toBe(409)
    expect((await call('devices', {})).json().devices[0].serial).toBe(serial)
    expect((await call('connect', { serial })).json()).toMatchObject({ ...target, luaReady: true })
    expect((await call('execute', payload)).json()).toEqual({ result: 'ok' })
    expect(device.execute).toHaveBeenCalledWith(payload.code)
    expect((await call('execute', { ...target, code: '' })).statusCode).toBe(400)
    device.info.appIdentifier = 'com.gamespark.topking.gp'
    expect((await call('execute', payload)).statusCode).toBe(409)
    device.info.appIdentifier = 'com.example.other'
    expect((await call('connect', { serial })).statusCode).toBe(403)
    expect(device.execute).toHaveBeenCalledTimes(1)
    expect(device.close).toHaveBeenCalledTimes(4)
  })

  it('locks the selected device until the command completes', async () => {
    await call('connect', { serial })
    let done!: (value: string) => void
    const hold = new Promise<string>(resolve => { done = resolve })
    device.execute = vi.fn(() => hold)
    const first = call('execute', { ...target, code: 'return 1' }).then(res => res.statusCode)
    await vi.waitFor(() => expect(device.execute).toHaveBeenCalledOnce())
    expect((await call('connect', { serial })).statusCode).toBe(409)
    done('1')
    expect(await first).toBe(200)
  })

  it('sends selected source only and aborts before capture on a failed automatic reload', async () => {
    const digest = (await call('preflight', input())).json().digest
    await call('connect', { serial })
    const file = calendarModules[0] + '.lua'
    const pushed = await call('push', { ...target, project: root, files: [file] })
    expect(pushed.json().pushed).toEqual([file])
    expect(device.push).toHaveBeenCalledWith(calendarModules[0], Buffer.from('return {}'))
    device.push = vi.fn(async key => {
      if (key === calendarModules[1]) throw new Error('reload failed')
      return 'ok'
    })
    const failed = await call('capture', { ...target, ...input(), digest })
    expect(failed.statusCode).toBe(502)
    expect(failed.body).toContain('reload failed')
    expect(device.push).toHaveBeenCalledTimes(2)
    expect(device.execute).not.toHaveBeenCalled()
    expect((await store.admin(id)).screenshots).toBeUndefined()
    expect(device.close).toHaveBeenCalledTimes(3)
  })

  it('syncs, opens, captures, restores and publishes six marks without rewriting the reply', async () => {
    // Tiny lossless test frames, generated locally in memory. No phone, screenshots or credentials needed.
    function screen(color: number) {
      const chunk = (type: string, data: Buffer) => {
        const bytes = Buffer.alloc(12 + data.length)
        bytes.writeUInt32BE(data.length)
        bytes.write(type, 4)
        data.copy(bytes, 8)
        if (zlib.crc32) bytes.writeUInt32BE(zlib.crc32(bytes.subarray(4, -4)), bytes.length - 4)
        return bytes
      }
      const header = Buffer.from([0,0,0,200, 0,0,1,144, 8,0,0,0,0])
      const pixels = Buffer.alloc(201 * 400, color)
      for (let i = 0; i < 400; i++) pixels[201 * i] = 0
      return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'), chunk('IHDR', header),
        chunk('IDAT', zlib.deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))])
    }
    const address = '192.168.1.10'
    await store.setSharing(id, { address, hours: 1 })
    const link = (await store.admin(id)).link!
    const token = 'Bearer ' + new URL(link).hash.slice(1)
    await store.save(id, address, token, { version: 1, revision: 0, submitted: false,
      answers: { 'CAL-01': { resolution: 'pending' } } })
    const state = join(root, 'Doc/reviews', id, 'state.json')
    const original = await readFile(state, 'utf8')
    let pos = 1, frame = 0
    const actions: string[] = []
    device.execute = async code => {
      const [,action] = /^;-- BayTools:calendar:(\w+)/.exec(code)!
      actions.push(action)
      if (action === 'open') return JSON.stringify({ status: 'opened', uid: 42, initial: 1 })
      if (action === 'probe') return JSON.stringify({ status: 'ready', uid: 42, frame: ++frame, width: 200, height: 400,
        position: pos, content: 1500, viewport: 900,
        boxes: (pos === 1 ? [0,1,2,3,4] : [0,5]).map(i => [i,10,10 + i * 50,120,45 + i * 50]) })
      pos = Number(/local target = (\d+)/.exec(code)?.[1])
      return JSON.stringify({ status: action === 'move' ? 'moved' : 'restored' })
    }
    device.screenshot = async () => screen(pos ? 120 : 180)
    const check = (await call('preflight', input())).json()
    await call('connect', { serial })
    const response = await call('capture', { ...target, ...input(), digest: check.digest })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json()).toMatchObject({ pushed: check.files, frames: 2, missing: [], attached: plan.items.map(i => i.id) })
    expect(actions[0]).toBe('open')
    expect(actions.at(-1)).toBe('restore')
    expect(pos).toBe(1)
    expect(device.push).toHaveBeenCalledTimes(calendarModules.length)
    expect(await readFile(state, 'utf8')).toBe(original)
    expect((await store.admin(id)).link).toBe(link)
    const publicData = await store.read(id, address, token)
    expect(publicData.screenshots?.map(i => i.marks.length)).toEqual([5, 1])
    expect(publicData.screenshots?.[1].marks[0]).toEqual({ id: 'WEEK-04', x: .05, y: .65, width: .55, height: .0875 })
    expect((await call('preflight', input())).json().existing).toBe(6)
  })

  it('never publishes the first frame alone, a duplicate id or an obsolete batch', async () => {
    const frame = { image: png, marks: [mark(0)] }
    await store.attachScreenshots(id, 1, [frame])
    const path = join(root, 'Doc/reviews', id, 'v1.screenshots.json')
    const before = await readFile(path, 'utf8')
    const second = { image: png, marks: [mark(1)] }
    await expect(store.attachScreenshots(id, 1, [second, { image: png + 'x', marks: [mark(2)] }])).rejects.toMatchObject({ statusCode: 400 })
    await expect(store.attachScreenshots(id, 1, [second, second])).rejects.toMatchObject({ statusCode: 400 })
    expect(await readFile(path, 'utf8')).toBe(before)
    await store.createOrVersion(definition, id)
    await expect(store.attachScreenshots(id, 1, [second])).rejects.toMatchObject({ statusCode: 409 })
    expect((await store.admin(id)).screenshots).toBeUndefined()
  })

  it('never exposes device routes on the planner listener, even to an authorized planner', async () => {
    const address = '192.168.1.10'
    const guest = createReviewServer(store, { address, netmask: '255.255.255.0' })
    try {
      await store.setSharing(id, { address, hours: 1 })
      const token = new URL((await store.admin(id)).link!).hash.slice(1)
      for (const action of ['devices','connect','execute','push','changes','preflight','capture']) {
        const response = await guest.inject({ method: 'POST', url: '/api/android/' + action,
          remoteAddress: '192.168.1.12', headers: { host: address + ':4320', origin: 'http://' + address + ':4320',
            authorization: 'Bearer ' + token }, payload: { ...target, code: 'return 1' } })
        expect(response.statusCode).toBe(404)
      }
      expect(connect).not.toHaveBeenCalled()
    } finally { await guest.close() }
  })
})
