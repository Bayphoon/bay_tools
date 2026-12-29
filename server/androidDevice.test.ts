import { createServer, type Socket } from 'node:net'
import { once } from 'node:events'
import { afterEach, describe, expect, it } from 'vitest'
import { createAndroidAdapter } from './androidDevice.js'

const serial = 'USB-123'
const hello = { platform: 'Android', appIdentifier: 'com.gamespark.test', productName: 'Test',
  capabilities: ['lua_exec', 'lua_push'], luaReady: true }
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const listing = 'List of devices attached\r\n' + serial + ' device product:x model:My_Device transport_id:5\r\n' +
  'Phone2 unauthorized usb:1\r\nPhone3 offline\r\n192.0.2.100:5555 device\r\nemulator-5554 device\r\nadb-phone-tls._adb-tls-connect._tcp device\n'

type Request = { id: number, cmd: string, payload: string }
type Peer = (request: Request, socket: Socket) => void
function reply(req: Request, data: object) {
  return { id: req.id, cmd: req.cmd.replace(/_c2s$/, '_s2c'), ok: true, data }
}
const cleanup: (() => void)[] = []
afterEach(() => { while (cleanup.length) cleanup.pop()!() })

// No process is launched. The fake ADB forward goes to a one-test loopback peer.
async function mockDevice(handler?: Peer, timeout = 3000) {
  const calls: string[] = []
  const requests: Request[] = []
  const server = createServer(socket => {
    cleanup.push(() => socket.destroy())
    let input = ''
    socket.setEncoding('utf8')
    socket.on('data', chunk => {
      input += chunk
      let end: number
      while ((end = input.indexOf('\n')) >= 0) {
        const req: Request = JSON.parse(input.slice(0, end))
        input = input.slice(end + 1)
        requests.push(req)
        if (handler) handler(req, socket)
        else socket.write(JSON.stringify(reply(req, hello)) + '\n')
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanup.push(() => server.close())
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No loopback test port')
  const port = address.port
  const options = { usb: serial, devpath: 'unknown', focus: [hello.appIdentifier], png }
  const adapter = createAndroidAdapter(async args => {
    const command = args.join(' ')
    calls.push(command)
    if (command === 'devices -l') return Buffer.from(listing)
    if (command === '-d get-serialno') return Buffer.from(options.usb + '\r\n')
    if (args[0] !== '-s' || args[1] !== serial) throw new Error('Wrong ADB target')
    switch (args.slice(2).join(' ')) {
      case 'get-devpath': return Buffer.from(options.devpath)
      case 'forward tcp:0 tcp:9527': return Buffer.from(String(port) + '\n')
      case 'forward --remove tcp:' + port: return Buffer.alloc(0)
      case 'shell dumpsys window': {
        const pkg = options.focus.length > 1 ? options.focus.shift() : options.focus[0]
        return Buffer.from('  mCurrentFocus=Window{5ac33 u0 ' + pkg + '/.Activity}\n')
      }
      case 'exec-out screencap -p': return options.png
      default: throw new Error('Unexpected ADB command ' + command)
    }
  }, timeout)
  return { adapter, calls, requests, options, remove: '-s ' + serial + ' forward --remove tcp:' + port }
}

describe('RemoteDebug 0.1.6 USB adapter', () => {
  it('excludes network, emulator and unverified transports, and never forwards an unauthorized device', async () => {
    const { adapter, options, calls } = await mockDevice()
    expect(await adapter.list()).toEqual([{ serial, model: 'My Device', state: 'device' },
      { serial: 'Phone2', model: 'Phone2', state: 'unauthorized' }, { serial: 'Phone3', model: 'Phone3', state: 'offline' }])
    for (const target of ['192.0.2.100:5555', 'emulator-5554', 'Phone2', 'Phone3', 'bogus', '-d', serial + ' & test']) {
      await expect(adapter.connect(target)).rejects.toThrow()
    }
    options.usb = 'different'
    await expect(adapter.connect(serial)).rejects.toThrow('USB 真机')
    expect(calls.some(name => name.includes('forward'))).toBe(false)
  })

  it('preserves split UTF-8, coalesced log pushes, legacy payloads and module reload status on one connection', async () => {
    const { adapter, requests, calls, remove, options } = await mockDevice((req, peer) => {
      if (req.cmd === 'cmd_hello_c2s') {
        peer.write(JSON.stringify({ ...reply(req, hello), data: null, payload: JSON.stringify(hello) }) + '\r\n')
      } else if (req.cmd === 'cmd_lua_exec_c2s') {
        const frame = Buffer.from('{"cmd":"cmd_log_push_s2c"}\n\n' + JSON.stringify(reply(req, { ret: '标题🌇' })) + '\n')
        const split = frame.indexOf('标') + 1
        peer.write(frame.subarray(0, split))
        setTimeout(() => peer.write(frame.subarray(split)), 8)
      } else {
        const { key } = JSON.parse(req.payload)
        peer.write(JSON.stringify(reply(req, { written: true, moduleLoaded: key === 'UI/Calendar',
          reloadAttempted: true, reloadSucceeded: true })) + '\n')
      }
    })
    options.devpath = 'usb:2-3'
    const session = await adapter.connect(serial)
    expect(calls).not.toContain('-d get-serialno')
    expect(session.info).toEqual({ appIdentifier: hello.appIdentifier, productName: hello.productName, luaReady: true })
    const code = 'local title = "标题"\nreturn title'
    expect(await session.execute(code)).toBe('标题🌇')
    expect(JSON.parse(requests[1].payload)).toEqual({ code })
    const script = Buffer.from('return "中文"')
    expect(await session.push('UI/Calendar', script)).toContain('写入并重载')
    expect(JSON.parse(requests[2].payload)).toEqual({ key: 'UI/Calendar', bytes: script.toString('base64'), reload: 'module' })
    expect(await session.push('UI/Unloaded', script)).toContain('等待首次加载')
    await expect(session.push('../Outside', script)).rejects.toThrow('相对模块名')
    expect(requests.map(req => req.id)).toEqual([1, 2, 3, 4])
    await session.close()
    await session.close()
    expect(calls.filter(call => call === remove)).toHaveLength(1)
  })

  it('rejects a failed command and a written-but-not-reloaded module', async () => {
    const { adapter } = await mockDevice((req, peer) => {
      const response = req.cmd === 'cmd_lua_exec_c2s'
        ? { ...reply(req, {}), ok: false, err: 'lua_execution_failed' }
        : reply(req, req.id === 1 ? hello : { written: true, reloadAttempted: true,
          reloadSucceeded: false, reloadError: 'syntax error' })
      peer.write(JSON.stringify(response) + '\n')
    })
    const session = await adapter.connect(serial)
    await expect(session.execute('bad()')).rejects.toThrow('lua_execution_failed')
    await expect(session.push('UI/Calendar', Buffer.from('invalid'))).rejects.toThrow(/已写入.*syntax error/)
    await session.close()
  })

  it('requires game focus around the raw screencap, discards interrupted captures and rejects non-PNGs', async () => {
    const { adapter, options, calls } = await mockDevice()
    const session = await adapter.connect(serial)
    expect(await session.screenshot()).toEqual(png)
    options.focus = [hello.appIdentifier + '.overlay']
    await expect(session.screenshot()).rejects.toThrow('前台')
    expect(calls.filter(cmd => cmd.endsWith('screencap -p'))).toHaveLength(1)
    options.focus = [hello.appIdentifier, 'com.android.systemui']
    await expect(session.screenshot()).rejects.toThrow('前台')
    options.focus = [hello.appIdentifier]
    options.png = Buffer.from('not a screenshot')
    await expect(session.screenshot()).rejects.toThrow('PNG')
    await session.close()
  })

  it('reports Lua readiness without executing before initialization', async () => {
    const { adapter, requests } = await mockDevice((req, peer) => {
      peer.write(JSON.stringify(reply(req, { ...hello, luaReady: false })) + '\n')
    })
    const session = await adapter.connect(serial)
    expect(session.info.luaReady).toBe(false)
    await expect(session.execute('return 1')).rejects.toThrow('尚未就绪')
    expect(requests).toHaveLength(1)
    await session.close()
  })

  it.each(['timeout', 'truncated', 'mismatched', 'wrong platform'])('cleans up our forward after %s', async mode => {
    const { adapter, calls, remove } = await mockDevice((req, peer) => {
      if (mode === 'timeout') return
      if (mode === 'truncated') return void peer.end('{"id":1')
      const frame = reply(req, { ...hello, platform: mode === 'wrong platform' ? 'OSXEditor' : 'Android' })
      if (mode === 'mismatched') frame.id++
      peer.write(JSON.stringify(frame) + '\n')
    }, mode === 'timeout' ? 120 : 3000)
    await expect(adapter.connect(serial)).rejects.toThrow()
    expect(calls.at(-1)).toBe(remove)
  })
})
