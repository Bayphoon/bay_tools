import { execFile } from 'node:child_process'
import { readdir, stat } from 'node:fs/promises'
import { createConnection, type Socket } from 'node:net'
import { isAbsolute, join } from 'node:path'
import { AppError } from './errors.js'

export type AndroidDevice = { serial: string, model: string, state: string }
export interface AndroidSession {
  info: { appIdentifier: string, productName: string, luaReady?: boolean }
  execute(code: string): Promise<string>
  push(key: string, data: Buffer): Promise<string>
  screenshot(): Promise<Buffer>
  close(): Promise<void>
}
export interface AndroidAdapter {
  list(): Promise<AndroidDevice[]>
  connect(serial: string): Promise<AndroidSession>
}

type Adb = (args: string[]) => Promise<Buffer>
const usbSerial = /^(?!emulator-)[a-zA-Z0-9][\w-]{0,126}$/
const maxFrameBytes = 64 * 1024 * 1024 // RemoteDebug 0.1.6, UTF-8 JSON lines
const remotePort = 9527
const failed = (reason: string) => new AppError(502, 'ANDROID_DEVICE', reason)

// Only SDK install locations on the host. Do not look up executables relative to the project or request.
async function locateAdb() {
  const { ANDROID_HOME, ANDROID_SDK_ROOT, LOCALAPPDATA, ProgramFiles } = process.env
  const roots = [ANDROID_HOME, ANDROID_SDK_ROOT, LOCALAPPDATA && join(LOCALAPPDATA, 'Android', 'Sdk'),
    ProgramFiles && join(ProgramFiles, 'Android', 'Android Studio')]
  if (ProgramFiles) {
    const hub = join(ProgramFiles, 'Unity', 'Hub', 'Editor')
    const versions = await readdir(hub).catch(() => [])
    for (const version of versions.sort().reverse()) {
      roots.push(join(hub, version, 'Editor', 'Data', 'PlaybackEngines', 'AndroidPlayer', 'SDK'))
    }
  }
  for (const root of roots) {
    if (!root || !isAbsolute(root) || root.startsWith('\\\\')) continue
    const adb = join(root, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb')
    if (await stat(adb).then(info => info.isFile(), () => false)) return adb
  }
  throw new AppError(503, 'ADB_MISSING', '未找到 Android SDK 的 platform-tools，请安装或设置 ANDROID_HOME')
}

let adbPath: string | undefined
const runAdb: Adb = async args => {
  const file = adbPath ??= await locateAdb()
  const env = { ...process.env }
  // Ignore any workstation-wide redirection to remote ADB servers.
  for (const key of Object.keys(env)) {
    if (/^(ADB_SERVER_SOCKET|ANDROID_ADB_SERVER_(ADDRESS|PORT))$/i.test(key)) delete env[key]
  }
  return new Promise((resolve, reject) => {
    execFile(file, args, { encoding: 'buffer', windowsHide: true, shell: false,
      env, timeout: 15000, maxBuffer: 20 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout)
      if (error.code === 'ENOENT') adbPath = undefined
      const reason = error.killed ? '操作超时' : stderr.toString().trim().slice(-260)
      reject(failed('ADB 操作失败，检查 USB 连接及调试授权。' + reason))
    })
  })
}

async function usbDevices(adb: Adb): Promise<AndroidDevice[]> {
  const devices: AndroidDevice[] = []
  for (const line of (await adb(['devices', '-l'])).toString().split(/\r?\n/)) {
    const [serial, state, ...fields] = line.trim().split(/\s+/)
    // Excludes TCP/IP addresses, wireless pairing services and emulator transports.
    if (!usbSerial.test(serial) || !['device', 'offline', 'unauthorized', 'authorizing'].includes(state)) continue
    const model = fields.find(field => field.startsWith('model:'))?.slice(6).replaceAll('_', ' ') || serial
    devices.push({ serial, state, model })
  }
  return devices
}

type Reply = Record<string, unknown>
type Pending = {
  id: number, command: string, resolve: (value: Reply) => void, reject: (e: Error) => void,
  timer: ReturnType<typeof setTimeout>
}

// One in-flight request on a device. Reading the entire envelope before decoding preserves split UTF-8.
class DebugChannel {
  private id = 0
  private pending?: Pending
  private parts: Buffer[] = []
  private size = 0

  constructor(private socket: Socket, private timeout: number) {
    socket.on('data', (chunk: Buffer) => this.receive(chunk))
    socket.on('error', () => this.stop())
    socket.on('close', () => this.stop())
  }

  get disconnected() { return this.socket.destroyed }

  stop(error = failed('测试机调试连接中断，请在开发包 GM 中开启 dev远程调试，保持游戏在前台')) {
    this.socket.destroy()
    if (!this.pending) return
    clearTimeout(this.pending.timer)
    this.pending.reject(error)
    this.pending = undefined
  }

  request(command: 'hello' | 'lua_exec' | 'lua_push', body: object): Promise<Reply> {
    if (this.socket.destroyed) throw failed('测试机已断开')
    if (this.pending) throw failed('上一条测试机指令尚未结束')
    const id = ++this.id
    const line = JSON.stringify({ id, cmd: 'cmd_' + command + '_c2s', ok: true,
      payload: JSON.stringify(body), preferObjectPayload: true }) + '\n'
    if (Buffer.byteLength(line) > maxFrameBytes) throw new AppError(413, 'ANDROID_SIZE', '调试请求过大')
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.stop(failed('测试机响应超时，请确认游戏在前台，已开启 dev远程调试')), this.timeout)
      this.pending = { id, command, resolve, reject, timer }
      this.socket.write(line)
    })
  }

  private receive(chunk: Buffer) {
    let start = 0
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start)
      const piece = chunk.subarray(start, end < 0 ? undefined : end)
      this.size += piece.length
      if (this.size > maxFrameBytes) return this.stop(failed('测试包响应过大'))
      this.parts.push(piece)
      if (end < 0) return
      const line = Buffer.concat(this.parts, this.size).toString().trim()
      this.parts = []
      this.size = 0
      start = end + 1
      if (!line) continue
      try {
        const message = JSON.parse(line)
        if (message?.cmd === 'cmd_log_push_s2c') continue
        const pending = this.pending
        if (!pending || message?.id !== pending.id || message.cmd !== 'cmd_' + pending.command + '_s2c') {
          throw new Error('unexpected response')
        }
        const data = message.data ?? (typeof message.payload === 'string' ? JSON.parse(message.payload) : null)
        if (message.ok === true && (!data || typeof data !== 'object')) throw new Error('invalid payload')
        clearTimeout(pending.timer)
        this.pending = undefined
        if (message.ok === true) pending.resolve(data)
        else pending.reject(failed(String(message.err || message.errorCode || '测试包执行失败').slice(0, 1024)))
      } catch {
        return this.stop(failed('测试包返回的 RemoteDebug 数据无效，请核对开发包版本'))
      }
    }
  }
}

function deviceInfo(hello: Reply): AndroidSession['info'] {
  const { platform, appIdentifier, productName, luaReady, capabilities } = hello
  if (platform !== 'Android' || typeof appIdentifier !== 'string' || !/^\w+(?:\.[\w]+)+$/.test(appIdentifier)) {
    throw failed('无法确认 Android 测试包身份，请检查开发包和 RemoteDebug 版本')
  }
  if (Array.isArray(capabilities) && !capabilities.includes('lua_exec')) throw failed('开发包不支持 Lua 调试')
  return { appIdentifier, productName: typeof productName === 'string' ? productName : appIdentifier,
    luaReady: typeof luaReady === 'boolean' ? luaReady : undefined }
}

export function createAndroidAdapter(adb: Adb, timeoutMs = 15000): AndroidAdapter {
  return {
    list: () => usbDevices(adb),
    async connect(serial) {
      if (!usbSerial.test(serial)) throw new AppError(400, 'ANDROID_SERIAL', '请选择 USB 测试机')
      const selected = (await usbDevices(adb)).filter(device => device.serial === serial)
      if (selected.length !== 1 || selected[0].state !== 'device') {
        throw new AppError(409, 'ANDROID_OFFLINE', '测试机离线或未授权，请连接 USB 并在手机上允许调试')
      }
      const device = (...args: string[]) => adb(['-s', serial, ...args])
      // Windows platform-tools can omit usb: from devices -l. Use ADB's USB-only selector in that case.
      const path = await device('get-devpath').then(b => b.toString().trim(), () => '')
      if (!path.startsWith('usb:')) {
        const usb = await adb(['-d', 'get-serialno']).then(b => b.toString().trim(), () => '')
        if (usb !== serial) throw failed('无法确认该设备是 USB 真机，请只连接一台已授权的 USB 测试机')
      }
      const port = (await device('forward', 'tcp:0', 'tcp:' + remotePort)).toString().trim()
      if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) throw failed('ADB 未分配有效的本机端口')
      let channel: DebugChannel | undefined
      let closed = false
      async function close() {
        if (closed) return
        closed = true
        channel?.stop()
        await device('forward', '--remove', 'tcp:' + port)
      }
      try {
        const connection = channel = new DebugChannel(createConnection({ host: '127.0.0.1', port: +port }), timeoutMs)
        const hello = await connection.request('hello', {})
        const info = deviceInfo(hello)
        async function checkFocus() {
          if (closed || connection.disconnected) throw failed('测试机已断开')
          // Some Android releases only report focus in the displays section.
          const windows = (await device('shell', 'dumpsys', 'window')).toString()
          const focus = Array.from(windows.matchAll(/^\s*mCurrentFocus\s*=\s*(.*)$/gm))
          if (focus.length !== 1 || !focus[0][1].split(/\s/).some(part => part.startsWith(info.appIdentifier + '/'))) {
            throw failed('游戏不在前台或上方有其他窗口，已取消截图')
          }
        }
        return {
          info, close,
          async execute(code) {
            if (info.luaReady === false) throw failed('游戏 Lua 环境尚未就绪')
            const { ret } = await connection.request('lua_exec', { code })
            if (typeof ret !== 'string') throw failed('开发包未返回 Lua 执行结果')
            if (/^\[(?:error|load error|cmd error)\]/.test(ret)) throw failed(ret.slice(0, 1024))
            return ret
          },
          async push(key, data) {
            if (info.luaReady === false) throw failed('游戏 Lua 环境尚未就绪')
            if (!/^[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*$/u.test(key) || !data.length) {
              throw new AppError(400, 'ANDROID_LUA_MODULE', '需要不带扩展名的 Lua 相对模块名及非空源码')
            }
            if (Array.isArray(hello.capabilities) && !hello.capabilities.includes('lua_push')) {
              throw failed('开发包不支持 Lua 热更')
            }
            const result = await connection.request('lua_push', { key, bytes: data.toString('base64'), reload: 'module' })
            if (result.written !== true) throw failed('开发包未确认写入 Lua 模块 ' + key)
            if (result.reloadAttempted !== true || result.reloadSucceeded !== true || result.reloadError) {
              throw failed(key + ' 已写入，但重载未成功。' + String(result.reloadError || '请核对开发包日志').slice(0, 512))
            }
            return key + (result.moduleLoaded ? ' 已写入并重载' : ' 已写入，等待首次加载')
          },
          async screenshot() {
            await checkFocus()
            const png = await device('exec-out', 'screencap', '-p')
            await checkFocus()
            if (png.length < 33 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw failed('未能取得有效 PNG 截图')
            return png
          },
        }
      } catch (error) {
        await close().catch(() => {})
        throw error
      }
    },
  }
}

export const androidAdapter = createAndroidAdapter(runAdb)
