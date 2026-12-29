import type { FastifyInstance } from 'fastify'
import type { AndroidOperations, DeviceTarget, LuaPushResult } from '../shared/android.js'
import { androidAdapter, type AndroidAdapter, type AndroidSession } from './androidDevice.js'
import { changedLuaFiles, loadLuaFiles, prepareCalendar, type LuaFile } from './androidProject.js'
import { captureCalendar } from './calendarCapture.js'
import { AppError, ConflictError } from './errors.js'
import type { ReviewStore } from './reviewStore.js'

// Android variants in Top Lords ConstURLConfig. RemoteDebug must be present in the development build.
const packages = new Set(['com.gamespark.topking.debug', 'com.gamespark.topking.gp', 'com.gamespark.topking.vn.gp',
  'com.gamelab.topking.debug', 'com.gamelab.topking.gp'])

function invalid(message: string): never {
  throw new AppError(400, 'ANDROID_INPUT', message)
}

function message(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 1200) : '设备操作失败'
}

async function pushFiles(device: AndroidSession, files: LuaFile[]): Promise<LuaPushResult> {
  const pushed: string[] = [], messages: string[] = []
  for (const file of files) {
    try {
      messages.push(await device.push(file.key, file.data))
      pushed.push(file.file)
    } catch (error) {
      // A device-side override already written before an error can persist across restarts.
      throw new AppError(502, 'ANDROID_PUSH', '热更中断，已确认 ' + pushed.length + '/' + files.length +
        '。请检查手机端已写入的覆盖文件。失败文件 ' + file.file + '。' + message(error), { pushed })
    }
  }
  return { pushed, messages }
}

// Registered only on the loopback app, under its Host, Origin and x-baytools-token guards.
// No user-specified endpoints, shell command or adb binary are accepted by the transport.
export function registerAndroidRoutes(app: FastifyInstance, store: ReviewStore, adapter: AndroidAdapter = androidAdapter) {
  const busy = new Set<string>()
  const verified = new Map<string, string>()
  async function session<T>(serial: string, expected: string | null, work: (device: AndroidSession) => Promise<T>) {
    if (typeof serial !== 'string' || !serial || serial.length > 127) invalid('请选择 USB 测试机')
    if (busy.has(serial)) throw new ConflictError('这台测试机正在执行另一项操作，请稍后重试')
    if (expected !== null && (!expected || verified.get(serial) !== expected)) {
      throw new ConflictError('请先验证测试机连接和游戏包名')
    }
    busy.add(serial)
    try {
      const device = await adapter.connect(serial)
      let complete = false
      try {
        const { appIdentifier, luaReady } = device.info
        if (!packages.has(appIdentifier)) {
          throw new AppError(403, 'ANDROID_APP', '当前应用不是已支持的 Top Lords 开发包，请核对包名 ' + appIdentifier)
        }
        if (expected !== null && (appIdentifier !== expected || luaReady !== true)) {
          throw new ConflictError('游戏包名已变化或 Lua 未就绪，请登录后重新验证连接')
        }
        const result = await work(device)
        complete = true
        return result
      } finally {
        try { await device.close() }
        catch (error) {
          if (complete) throw new AppError(502, 'ANDROID_CLEANUP', '操作已执行，清理 USB 转发失败。' + message(error))
        }
      }
    } catch (error) {
      verified.delete(serial)
      throw error
    } finally {
      busy.delete(serial)
    }
  }

  function run<T>(target: DeviceTarget, work: (device: AndroidSession) => Promise<T>) {
    if (typeof target.appIdentifier !== 'string' || !target.appIdentifier) invalid('请先验证游戏包名')
    return session(target.serial, target.appIdentifier, work)
  }

  function post<K extends keyof AndroidOperations>(name: K,
    work: (input: AndroidOperations[K]['input']) => Promise<AndroidOperations[K]['output']>) {
    app.post<{ Body: AndroidOperations[K]['input'] }>('/api/android/' + name, { bodyLimit: 256 * 1024 }, async (req, reply) => {
      reply.header('cache-control', 'no-store')
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) invalid('请求格式不正确')
      return work(req.body as AndroidOperations[K]['input'])
    })
  }

  post('devices', async () => {
    const devices = await adapter.list()
    for (const serial of verified.keys()) {
      if (!devices.some(d => d.serial === serial && d.state === 'device')) verified.delete(serial)
    }
    return { devices }
  })
  post('connect', async ({ serial }) => {
    const info = await session(serial, null, async device => ({ ...device.info, serial, luaReady: device.info.luaReady === true }))
    if (info.luaReady) verified.set(serial, info.appIdentifier)
    else verified.delete(serial)
    return info
  })
  post('execute', async input => {
    const { code } = input
    if (typeof code !== 'string' || !code.trim() || code.includes('\0') || Buffer.byteLength(code) > 64 * 1024) {
      invalid('请输入不超过 64 KiB 的有效 Lua 代码')
    }
    return run(input, async device => ({ result: await device.execute(code) }))
  })
  post('changes', async input => changedLuaFiles(input.project))
  post('push', async input => {
    const files = await loadLuaFiles(input.project, input.files)
    return run(input, device => pushFiles(device, files))
  })
  post('preflight', async input => (await prepareCalendar(store, input)).check)
  post('capture', async input => {
    const { check, modules, plan } = await prepareCalendar(store, input)
    if (input.digest !== check.digest) throw new ConflictError('源码或清单已变化，请重新预检')
    const { sync, frames } = await run(input, async device => {
      const sync = await pushFiles(device, modules)
      try {
        const frames = await captureCalendar(device, plan)
        if (!frames.length) throw new Error('没有匹配的可见文案')
        return { sync, frames }
      } catch (error) {
        throw new AppError(502, 'ANDROID_CAPTURE', 'Lua 已推送，截图未关联。' + message(error))
      }
    })
    const { attached } = await store.attachScreenshots(input.reviewId, input.version, frames.map(({ png, marks }) => ({
      image: 'data:image/png;base64,' + png.toString('base64'), marks,
    })))
    const missing = check.items.map(item => item.id).filter(id => !attached.includes(id))
    return { ...sync, frames: frames.length, attached, missing }
  })
}
