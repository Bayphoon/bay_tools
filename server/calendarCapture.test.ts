import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calendarModules, captureCalendar, type CalendarPlan } from './calendarCapture.js'

const plan: CalendarPlan = {
  panelPath: 'UISeasonCalendar/Root/Panel', scrollPath: 'content/p_weekly_comp/ScrollView',
  items: [
    { id: 'CAL-01', text: '赛季手册', path: 'top/TitleGroup/TitleText' },
    { id: 'WEEK-04', text: '查看当前活动', path: 'bottom/label' },
  ],
}

function fake() {
  const calls: string[] = []
  const png = Buffer.alloc(33)
  png.write('89504e470d0a1a0a0000000d49484452', 'hex')
  png.writeUInt32BE(800, 16)
  png.writeUInt32BE(1600, 20)
  let frame = 10
  const state = {
    position: 1, initial: 0.65, uid: 11, fullScreen: true, interruption: '', waiting: 0, hidden: false, malformed: false, unavailable: '',
  }
  const screenshot = vi.fn(async () => png)
  const execute = vi.fn(async (code: string) => {
    const [, command, target] = /^;-- BayTools:calendar:(\w+)\nlocal target = (\S+)/.exec(code)!
    calls.push(command + (target === 'nil' ? '' : ':' + target))
    if (command === 'open') return JSON.stringify({ status: state.unavailable || 'opened', uid: 11, initial: state.initial })
    if (command === 'move' || command === 'restore') {
      if (target !== 'nil') state.position = Number(target)
      return JSON.stringify({ status: command === 'move' ? 'moved' : 'restored' })
    }
    if (state.waiting-- > 0) return '{"status":"waiting"}'
    if (state.interruption && screenshot.mock.calls.length) return JSON.stringify({ status: state.interruption })
    const boxes = [[0, 20, 16, 300, 96]]
    if (state.position === 0 && !state.hidden) boxes.push([1, 200, 1400, 600, state.malformed ? 1700 : 1480])
    return JSON.stringify({ status: 'ready', uid: state.uid, frame: ++frame, width: 800, height: 1600,
      fullScreen: state.fullScreen, position: state.position, viewport: 900, content: 1500, boxes })
  })
  return { execute, screenshot, state, png, calls }
}

describe('device calendar screenshots', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  async function capture(device: ReturnType<typeof fake>, input = plan) {
    const pending = captureCalendar(device, input)
    // Attach an error handler immediately so a rejection during timer advancement is observed.
    void pending.catch(() => {})
    await vi.runAllTimersAsync()
    return pending
  }

  it('waits for layout, matches only new marks and restores the prior scroll', async () => {
    expect(calendarModules).toHaveLength(7)
    expect(calendarModules.every(name => /^UI\/KDSeasonShared\/UISeasonCalendar\/[\w/]+$/.test(name))).toBe(true)
    const device = fake()
    device.state.waiting = 1
    const result = await capture(device)
    expect(result.map(frame => frame.marks)).toEqual([
      [{ id: 'CAL-01', text: '赛季手册', x: 0.025, y: 0.01, width: 0.35, height: 0.05 }],
      [{ id: 'WEEK-04', text: '查看当前活动', x: 0.25, y: 0.875, width: 0.5, height: 0.05 }],
    ])
    expect(device.calls).toEqual(['open', 'probe', 'probe', 'probe', 'probe', 'move:0', 'probe', 'probe', 'probe', 'restore:0.65'])
    expect(device.state.position).toBe(0.65)
    expect(device.screenshot).toHaveBeenCalledTimes(2)
    const source = device.execute.mock.calls[1][0]
    expect(source).toContain('local panelPath = "Root/Panel"')
    expect(source).toContain('g.text ~= "@@" .. item.text')
    expect(source).toContain('rt:IsChildOf(scroll.viewport)')
    expect(source).toContain('engine.Application.isFocused')
  })

  it('skips hidden items and avoids duplicating the same marks', async () => {
    const device = fake()
    device.state.hidden = true
    const result = await capture(device)
    expect(result).toHaveLength(1)
    expect(device.screenshot).toHaveBeenCalledTimes(1)
    expect(result[0].marks.map(mark => mark.id)).toEqual(['CAL-01'])
  })

  it.each(['login', 'unavailable', 'blocked'])('stops before screenshots on %s', async status => {
    const device = fake()
    device.state.unavailable = status
    await expect(capture(device)).rejects.toThrow()
    expect(device.calls).toEqual(['open'])
    expect(device.screenshot).not.toHaveBeenCalled()
  })

  it.each(['blocked', 'mismatch', 'changed', 'waiting'])('discards all frames when %s after a screenshot', async status => {
    const device = fake()
    device.state.interruption = status
    await expect(capture(device)).rejects.toThrow()
    expect(device.calls.at(-1)).toBe('restore:0.65')
  })

  it('keeps normalized marks on a full-screen low-memory device with rounding', async () => {
    const device = fake()
    device.png.writeUInt32BE(1080, 16)
    device.png.writeUInt32BE(2161, 20)
    const result = await capture(device)
    expect(result[1].marks[0]).toMatchObject({ x: 0.25, y: 0.875, width: 0.5, height: 0.05 })
  })

  it.each([[1080, 2160, false], [1600, 800, true], [1080, 2165, true], [400, 800, true]] as const)(
    'refuses unsupported mapping %i x %i, fullscreen %s', async (width, height, fullScreen) => {
      const device = fake()
      device.state.fullScreen = fullScreen
      device.png.writeUInt32BE(width, 16)
      device.png.writeUInt32BE(height, 20)
      await expect(capture(device)).rejects.toThrow('分辨率')
    })

  it('rejects device pixels that differ from screen pixels', async () => {
    const device = fake()
    device.png.writeUInt32BE(1200, 16)
    await expect(capture(device)).rejects.toThrow('分辨率')
    expect(device.calls.at(-1)).toBe('restore:0.65')
  })

  it('does not release the successful first frame if the second one fails', async () => {
    const device = fake()
    device.screenshot.mockResolvedValueOnce(device.png).mockRejectedValueOnce(new Error('设备掉线'))
    await expect(capture(device)).rejects.toThrow('设备掉线')
    expect(device.calls.at(-1)).toBe('restore:0.65')
  })

  it('rejects malformed marks and replacement windows', async () => {
    const bad = fake()
    bad.state.malformed = true
    await expect(capture(bad)).rejects.toThrow('坐标越界')
    const replaced = fake()
    replaced.state.uid++
    await expect(capture(replaced)).rejects.toThrow('窗口')
    expect(replaced.screenshot).not.toHaveBeenCalled()
  })

  it('does not hang when the window never settles', async () => {
    const device = fake()
    device.state.waiting = 999
    await expect(capture(device)).rejects.toThrow('布局稳定')
    expect(device.screenshot).not.toHaveBeenCalled()
  })
})
