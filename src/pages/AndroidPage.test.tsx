// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { ReviewSummary } from '../../shared/review'
import { androidApi, reviewApi } from '../lib/api'
import * as confirmation from '../lib/confirmation'
import { AndroidPage } from './AndroidPage'

const task: ReviewSummary = {
  kind: 'language', id: 'calendar', title: '赛季日历', version: 3, revision: 9, author: '',
  updatedAt: '2026-01-01T00:00:00.000Z', submitted: false, readOnly: false, link: null, expiresAt: null,
  completed: 1, total: 2,
}
const manifest = {
  files: ['UI/Calendar.lua'], items: [{ id: 'CAL-01', text: '标题' }, { id: 'CAL-02', text: '剩余时间' }],
  digest: 'source-digest', existing: 1,
}
const project = 'D:/repo/top_lords_2'
const target = { serial: 'USB01', appIdentifier: 'com.example.dev' }
const ready = { ...target, productName: '测试游戏', luaReady: true }
const click = (label: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: label }))
const button = (label: string | RegExp) => screen.getByRole('button', { name: label }) as HTMLButtonElement
const input = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

function setup(route = '/android') {
  vi.spyOn(reviewApi, 'list').mockResolvedValue({
    tasks: [{ ...task, id: 'effect', kind: 'effect', title: '效果确认' }, { ...task, id: 'other', title: '其他任务' }, task],
    addresses: [], bind: null, warning: null,
  })
  const preflight = vi.spyOn(androidApi, 'preflight').mockResolvedValue(manifest)
  const devices = vi.spyOn(androidApi, 'devices').mockResolvedValue({ devices: [
    { serial: target.serial, model: '测试机', state: 'device' },
    { serial: 'USB02', model: '另一台', state: 'unauthorized' },
  ] })
  const connect = vi.spyOn(androidApi, 'connect').mockResolvedValue(ready)
  const changes = vi.spyOn(androidApi, 'changes').mockResolvedValue({ files: ['UI/Test.lua', 'UI/Extra.lua'] })
  const execute = vi.spyOn(androidApi, 'execute').mockResolvedValue({ result: '返回内容' })
  const push = vi.spyOn(androidApi, 'push').mockResolvedValue({ pushed: ['UI/Test.lua'], messages: [] })
  const capture = vi.spyOn(androidApi, 'capture').mockResolvedValue({
    pushed: manifest.files, messages: [], frames: 1, attached: ['CAL-01'], missing: ['CAL-02'],
  })
  const confirm = vi.spyOn(confirmation, 'confirmAction').mockResolvedValue(true)
  render(<MemoryRouter initialEntries={[route]}><AndroidPage /></MemoryRouter>)
  return { preflight, devices, connect, changes, execute, push, capture, confirm }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.removeItem('baytools.android.project')
})

it('prepares a calendar and an independent manual list without accessing a device', async () => {
  const api = setup()
  await screen.findByText('UI/Calendar.lua')
  expect(api.preflight).toHaveBeenCalledWith({ project, reviewId: task.id, version: task.version })
  expect(screen.queryByText(/效果确认/)).toBeNull()
  input('Lua 代码', 'return 1')
  input('Lua 相对路径', '../Test.lua')
  click('添加')
  expect(screen.getByText(/请填写 LuaScripts 下的相对路径/)).toBeTruthy()
  input('Lua 相对路径', 'Assets\\Main\\LuaScripts\\UI\\Test.lua')
  click('添加')
  click('扫描 Git 改动')
  await screen.findByText('UI/Extra.lua')
  expect(api.changes).toHaveBeenCalledWith({ project })
  expect(screen.getAllByText('UI/Test.lua')).toHaveLength(1)
  click('移除 UI/Extra.lua')
  expect(screen.queryByText('UI/Extra.lua')).toBeNull()
  for (const action of ['执行 Lua', /推送热更/, '一键同步并采集', '检测连接']) expect(button(action).disabled).toBe(true)
  input('项目目录', 'D:/other')
  expect(localStorage.getItem('baytools.android.project')).toBe('D:/other')
  expect(screen.queryByText('UI/Calendar.lua')).toBeNull()
  expect(screen.queryByText('UI/Test.lua')).toBeNull()
  click('预检清单')
  await screen.findByText('UI/Calendar.lua')
  expect(api.preflight).toHaveBeenLastCalledWith({ project: 'D:/other', reviewId: task.id, version: task.version })
  for (const call of [api.devices, api.connect, api.push, api.capture, api.execute]) expect(call).not.toHaveBeenCalled()
})

it('respects a task link and clears the previous manifest on selection or preflight error', async () => {
  const api = setup('/android?review=other')
  await screen.findByText('其他任务 · v3')
  expect((screen.getByLabelText('多语言回填任务') as HTMLSelectElement).value).toBe('other')
  expect(api.preflight).not.toHaveBeenCalled()
  click('预检清单')
  await screen.findByText('UI/Calendar.lua')
  expect(api.preflight).toHaveBeenCalledWith({ project, reviewId: 'other', version: 3 })
  input('多语言回填任务', task.id)
  expect(screen.queryByText('UI/Calendar.lua')).toBeNull()
  api.preflight.mockRejectedValueOnce(new Error('清单与任务不匹配'))
  click('预检清单')
  await screen.findByText('清单与任务不匹配')
  expect(button('一键同步并采集').disabled).toBe(true)
})

it('requires an explicit connection test and binds every command to that phone and app', async () => {
  const api = setup()
  await screen.findByText('UI/Calendar.lua')
  click('扫描 USB')
  await screen.findByText(/请在手机授权/)
  expect(api.devices).toHaveBeenCalledWith({})
  expect(api.connect).not.toHaveBeenCalled()
  expect(button('一键同步并采集').disabled).toBe(true)
  click('检测连接')
  await screen.findByText(ready.productName)
  expect(api.connect).toHaveBeenCalledWith({ serial: target.serial })
  input('Lua 代码', 'return 1')
  expect(api.execute).not.toHaveBeenCalled()
  click('执行 Lua')
  await screen.findByText('返回内容')
  expect(api.execute).toHaveBeenCalledWith({ ...target, code: 'return 1' })
  input('Lua 相对路径', 'UI/Test.lua')
  click('添加')
  click(/推送热更/)
  await waitFor(() => expect(api.push).toHaveBeenCalledWith({ ...target, project, files: ['UI/Test.lua'] }))
  api.confirm.mockResolvedValueOnce(false)
  click('一键同步并采集')
  await waitFor(() => expect(button('一键同步并采集').disabled).toBe(false))
  expect(api.capture).not.toHaveBeenCalled()
  expect(api.confirm).toHaveBeenLastCalledWith(expect.stringMatching(/重开赛季日历.*替换.*保留答卷/), expect.anything())
  click('一键同步并采集')
  await screen.findByText('已采集 1 张，关联 1 条')
  expect(api.capture).toHaveBeenCalledWith({ ...target, project, reviewId: task.id, version: 3, digest: manifest.digest })
  expect(screen.getByRole('link', { name: '查看回填任务' }).getAttribute('href')).toBe('/reviews/calendar')
  expect(screen.getByText(/未定位.*CAL-02/)).toBeTruthy()
  api.execute.mockRejectedValueOnce(new Error('应用已改变'))
  click('执行 Lua')
  await screen.findByText('应用已改变')
  expect(button('执行 Lua').disabled).toBe(true)
  expect(button('一键同步并采集').disabled).toBe(true)
})

it('does not enable operations for an unready app, a mismatched phone or an empty scan', async () => {
  const api = setup()
  await screen.findByText('UI/Calendar.lua')
  click('扫描 USB')
  await screen.findByText(/请在手机授权/)
  api.connect.mockResolvedValueOnce({ ...ready, luaReady: false })
  click('检测连接')
  await screen.findByText(/游戏 Lua 尚未就绪/)
  expect(button('一键同步并采集').disabled).toBe(true)
  api.connect.mockResolvedValueOnce({ ...ready, serial: 'OTHER' })
  click('检测连接')
  await screen.findByText(/设备或应用与选择不符/)
  expect(button('一键同步并采集').disabled).toBe(true)
  api.devices.mockResolvedValueOnce({ devices: [{ serial: 'USB03', model: 'Android', state: 'unauthorized' }] })
  click('扫描 USB')
  await screen.findByText(/连接并授权后请重新扫描/)
  expect(button('检测连接').disabled).toBe(true)
  api.devices.mockResolvedValueOnce({ devices: [] })
  click('扫描 USB')
  await screen.findByText(/未检测到测试机/)
  expect(button('检测连接').disabled).toBe(true)
})
