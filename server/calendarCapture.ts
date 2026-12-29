import { AppError } from './errors.js'

export type CalendarPlan = {
  panelPath: string
  scrollPath: string
  items: { id: string, text: string, path: string }[]
}
type Device = { execute(code: string): Promise<string>, screenshot(): Promise<Buffer> }
type Capture = { png: Buffer, marks: { id: string, text: string, x: number, y: number, width: number, height: number }[] }
type Probe = {
  uid: number, frame: number, width: number, height: number, fullScreen?: boolean,
  position: number, content: number, viewport: number,
  boxes: [number, number, number, number, number][]
}

// PushStoreLua uses slash paths. Lua require and the UI config cache use dotted module names.
export const calendarModules: string[] = [
  'Weekly/UISeasonCalendarWeeklyActivityCell',
  'Weekly/UISeasonCalendarWeeklyProcessorCell',
  'Weekly/UISeasonCalendarWeeklyEventCell',
  'Weekly/UISeasonCalendarWeeklyComp',
  'View/UISeasonCalendarView',
  'Ctrl/UISeasonCalendarCtrl',
  'Config',
].map(file => 'UI/KDSeasonShared/UISeasonCalendar/' + file)

const fail = (message: string): never => { throw new AppError(409, 'ANDROID_CALENDAR', message) }
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const quoted = (value: string) => '"' + value.replace(/[\x00-\x1f"\\]/g, c => '\\' + String(c.charCodeAt(0)).padStart(3, '0')) + '"'

// Each command is a single main-thread operation. No persistent hook or callbacks are installed.
const common = String.raw`
local json = require("rapidjson")
local function status(s)
    return json.encode({status = s})
end
local engine = CS.UnityEngine
if not UIManager or not UIWindowNames or not LuaEntry or not LuaEntry.Player or
    string.IsNullOrEmpty(LuaEntry.Player:GetUid()) then
    return status("login")
end
local ui = UIManager:GetInstance()
local name = UIWindowNames.UISeasonCalendar
if not ui or not name or not ui:IsWindowOpen(UIWindowNames.UIMain) then
    return status("login")
end
local win = ui:GetWindow(name)
local function canCapture()
    if not engine.Application.isFocused or engine.Input.touchCount > 0 then return false end
    if CS.ApplicationLaunch.Instance.Loading.IsLoading or DataCenter.GuideManager:InGuide() then return false end
    if ui.otherWindowStack.length > 0 then return false end
    local stack = ui:GetWindowStack()
    return not win or (stack and stack:tail() == win)
end
local function findScroll()
    if not win or not win.View or IsNull(win.View.gameObject) then return end
    local root = win.View.gameObject
    if not root.activeInHierarchy or root.name ~= name then return end
    local panel = root.transform:Find(panelPath)
    if IsNull(panel) or not panel.gameObject.activeInHierarchy then return end
    local node = panel:Find(scrollPath)
    if IsNull(node) then return end
    local scroll = node:GetComponent(typeof(engine.UI.ScrollRect))
    if IsNull(scroll) or not scroll.isActiveAndEnabled or IsNull(scroll.content) or IsNull(scroll.viewport) then return end
    return scroll, panel
end
local function stopped(scroll)
    local v = scroll.velocity
    return math.abs(v.x) < 2 and math.abs(v.y) < 2
end
`

const open = String.raw`
if not canCapture() or CS.SceneManager.IsInPVE() then return status("blocked") end
local initial
if win then
    local scroll = findScroll()
    if not scroll or not stopped(scroll) then return status("blocked") end
    initial = scroll.verticalNormalizedPosition
    if initial < -0.005 or initial > 1.005 then return status("blocked") end
    -- Only rebuild the calendar after hot push. Never dismiss other windows or drive GM commands.
    ui:DestroyWindow(name, {anim = false})
    if ui:GetWindow(name) then return status("changed") end
end
ui.windowsConfig[name] = nil
ui:OpenWindow(name, {anim = false})
win = ui:GetWindow(name)
if not win then return status("unavailable") end
return json.encode({status = "opened", uid = win.Uid, initial = initial})
`

const probe = String.raw`
if not win or win.Uid ~= uid then return status("changed") end
if not canCapture() then return status("blocked") end
local scroll, panel = findScroll()
local weekly = win.View and win.View.p_weekly_comp
if not scroll or not weekly or not weekly.WeekData or not weekly.LastView or
    not stopped(scroll) or ui.topBlockGo.activeInHierarchy or win.BlurOpenPending then
    return status("waiting")
end
local camera = ui.canvas.worldCamera
if IsNull(camera) or not camera.isActiveAndEnabled then return status("waiting") end
local width, height = engine.Screen.width, engine.Screen.height
local function project(rt, left, bottom, right, top)
    local x1, y1, x2, y2 = math.huge, math.huge, -math.huge, -math.huge
    for _, x in ipairs({left, right}) do
        for _, y in ipairs({bottom, top}) do
            local p = camera:WorldToScreenPoint(rt:TransformPoint(x, y, 0))
            if p.z <= 0 then return end
            x1, x2 = math.min(x1, p.x), math.max(x2, p.x)
            y1, y2 = math.min(y1, height - p.y), math.max(y2, height - p.y)
        end
    end
    return x1, y1, x2, y2
end
local function rect(rt)
    local r = rt.rect
    return project(rt, r.xMin, r.yMin, r.xMax, r.yMax)
end
local function visible(g)
    if not g.isActiveAndEnabled or g.color.a < 0.1 or IsNull(g.canvas) or not g.canvas.isActiveAndEnabled then return false end
    local renderer = g.canvasRenderer
    if renderer.cull then return false end
    if renderer.GetInheritedAlpha then return renderer:GetInheritedAlpha() >= 0.1 end
    -- Stripped IL2CPP players may not expose CanvasRenderer.GetInheritedAlpha to XLua.
    local rt, alpha = g.transform, 1
    while not IsNull(rt) do
        local group = rt:GetComponent(typeof(engine.CanvasGroup))
        if not IsNull(group) and group.isActiveAndEnabled then
            alpha = alpha * group.alpha
            if group.ignoreParentGroups then break end
        end
        rt = rt.parent
    end
    return alpha >= 0.1
end
local vx, vy, vr, vb = rect(scroll.viewport)
if not vx or vr <= vx or vb <= vy then return status("waiting") end
local pad = math.max(4, height * 0.005)
local boxes = {}
local function measure(item)
    local rt = panel:Find(item.path)
    if IsNull(rt) or not rt.gameObject.activeInHierarchy then return end
    local g = rt:GetComponent(typeof(CS.TMPro.TextMeshProUGUI))
    local tmp = not IsNull(g)
    if not tmp then g = rt:GetComponent(typeof(engine.UI.Text)) end
    if IsNull(g) or not visible(g) then return end
    if g.text ~= item.text and g.text ~= "@@" .. item.text then return "mismatch" end
    local l, t, r, b
    if tmp then
        local bounds = g.textBounds
        local lo, hi = bounds.min, bounds.max
        l, t, r, b = project(rt, lo.x, lo.y, hi.x, hi.y)
    else
        l, t, r, b = rect(rt)
    end
    if not l or r-l < 2 or b-t < 2 or l < 0 or t < 0 or r > width or b > height then return end
    if rt:IsChildOf(scroll.viewport) and (l < vx-2 or t < vy-2 or r > vr+2 or b > vb+2) then return end
    return {item.index, math.max(0, math.floor(l-pad)), math.max(0, math.floor(t-pad)),
        math.min(width, math.ceil(r+pad)), math.min(height, math.ceil(b+pad))}
end
for _, item in ipairs(items) do
    local box = measure(item)
    if box == "mismatch" then return status("mismatch") end
    if box then table.insert(boxes, box) end
end
if #boxes == 0 then return status("waiting") end
-- Toasts, guides and debug panels may draw above the calendar without entering its window stack.
local function obscures(go)
    local graphics = go:GetComponentsInChildren(typeof(engine.UI.Graphic), false)
    for i = 0, graphics.Length - 1 do
        local g = graphics[i]
        if visible(g) and g:GetType().Name ~= "Empty4Raycast" then
            local l, t, r, b = rect(g.rectTransform)
            if l and r > 0 and b > 0 and l < width and t < height and r > l and b > t then
                if (r-l)*(b-t) > width*height*0.1 then return true end
                for _, box in ipairs(boxes) do
                    if l < box[4] and t < box[5] and r > box[2] and b > box[3] then return true end
                end
            end
        end
    end
    return false
end
for _, layer in ipairs({UILayer.Info, UILayer.Dialog, UILayer.Guide, UILayer.TopMost, UILayer.TimelineInteraction}) do
    local container = ui:GetLayer(layer.Name)
    if container and obscures(container.gameObject) then return status("blocked") end
end
local root = win.View.gameObject.transform
for i = root:GetSiblingIndex()+1, root.parent.childCount-1 do
    local sibling = root.parent:GetChild(i).gameObject
    if sibling.activeInHierarchy and obscures(sibling) then return status("blocked") end
end
return json.encode({status = "ready", uid = win.Uid, frame = engine.Time.frameCount, width = width, height = height,
    fullScreen = engine.Screen.fullScreen, position = scroll.verticalNormalizedPosition, content = scroll.content.rect.height,
    viewport = scroll.viewport.rect.height, boxes = boxes})
`

const move = String.raw`
if not win or win.Uid ~= uid then return status("changed") end
if target ~= nil then
    local scroll = findScroll()
    if not scroll or not stopped(scroll) or engine.Input.touchCount > 0 or
        math.abs(scroll.verticalNormalizedPosition - expected) > 0.005 then return status("changed") end
    if not restoring and not canCapture() then return status("blocked") end
    scroll.verticalNormalizedPosition = target
end
return status(restoring and "restored" or "moved")
`

function parseProbe(reply: Record<string, unknown>, uid: number, count: number): Probe {
  const p = reply as unknown as Probe
  if (p.uid !== uid || !Number.isSafeInteger(p.frame) || !Number.isSafeInteger(p.width) || !Number.isSafeInteger(p.height)
    || p.width < 1 || p.height < 1 || p.width > 8192 || p.height > 8192
    || ![p.position, p.content, p.viewport].every(Number.isFinite) || p.content <= 0 || p.viewport <= 0
    || p.position < -0.005 || p.position > 1.005 || !Array.isArray(p.boxes) || !p.boxes.length) {
    fail('日历窗口、分辨率或布局无效')
  }
  const seen = new Set<number>()
  for (const box of p.boxes) {
    if (!Array.isArray(box) || box.length !== 5 || !box.every(Number.isSafeInteger)) fail('无效截图坐标')
    const [index, x, y, r, b] = box
    if (index < 0 || index >= count || seen.has(index) || x < 0 || y < 0 || r <= x || b <= y
      || r > p.width || b > p.height) fail('截图编号重复、未知或坐标越界')
    seen.add(index)
  }
  return p
}

function sameLayout(a: Probe, b: Probe) {
  return b.frame > a.frame && a.width === b.width && a.height === b.height && a.fullScreen === b.fullScreen
    && Math.abs(a.position - b.position) <= 0.001 && a.content === b.content && a.viewport === b.viewport
    && JSON.stringify(a.boxes) === JSON.stringify(b.boxes)
}

function matchesScreen(png: Buffer, p: Probe) {
  if (png.length < 33 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    || png.toString('ascii', 12, 16) !== 'IHDR') return false
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20)
  if (w === p.width && h === p.height) return true
  if (p.fullScreen !== true || w < p.width || h < p.height
    || Math.sign(w - h) !== Math.sign(p.width - p.height)) return false
  // SceneQualitySetting reduces both axes with the same scale and rounds each to the nearest pixel.
  // The two scale intervals [(rendered - 0.5)/physical, (rendered + 0.5)/physical] must overlap.
  return Math.abs(w * p.height - h * p.width) <= (w + h) / 2
}

const messages: Record<string, string> = {
  login: '请先登录游戏并进入主界面',
  blocked: '请保持游戏在前台，关闭遮挡日历的弹窗或引导并停止触摸屏幕',
  unavailable: '赛季日历无法打开，请确认测试包资源和赛季数据已就绪',
  changed: '赛季日历窗口或滚动位置已改变',
  mismatch: '游戏内可见文案与清单不一致，请核对测试包版本及热更结果',
}

export async function captureCalendar(device: Device, plan: CalendarPlan): Promise<Capture[]> {
  const root = 'UISeasonCalendar/'
  if (!plan.panelPath.startsWith(root) || !plan.items.length || new Set(plan.items.map(i => i.id)).size !== plan.items.length) {
    fail('赛季日历清单的面板或条目编号无效')
  }
  const paths = 'local panelPath = ' + quoted(plan.panelPath.slice(root.length)) + '\nlocal scrollPath = ' + quoted(plan.scrollPath)
  const items = 'local items = {' + plan.items.map((item, index) =>
    '{index=' + index + ', text=' + quoted(item.text) + ', path=' + quoted(item.path) + '}').join(',') + '}'
  let uid: number | undefined
  let expected: number | undefined
  const command = async (action: 'open' | 'probe' | 'move' | 'restore', target?: number) => {
    const code = [
      ';-- BayTools:calendar:' + action,
      'local target = ' + (target ?? 'nil'),
      'local uid = ' + (uid ?? 'nil'),
      'local expected = ' + (expected ?? 'nil'),
      'local restoring = ' + (action === 'restore'),
      paths, common, action === 'open' ? open : action === 'probe' ? items + '\n' + probe : move,
    ].join('\n')
    const result = await device.execute(code)
    let reply: Record<string, unknown>
    try { reply = JSON.parse(result) } catch { return fail('测试包未返回有效的日历状态') }
    if (!reply || typeof reply.status !== 'string') fail('缺少日历采集状态')
    if (Object.hasOwn(messages, String(reply.status))) fail(messages[String(reply.status)])
    return reply
  }

  const started = await command('open')
  if (started.status !== 'opened' || !Number.isSafeInteger(started.uid) || Number(started.uid) <= 0) fail('日历未成功打开')
  uid = Number(started.uid)
  const windowId = uid
  let initial: number | undefined
  let completed = false
  const frames: Capture[] = []
  const seen = new Set<number>()
  async function stable(): Promise<Probe> {
    let prev: Probe | undefined
    const deadline = Date.now() + 12000
    do {
      await pause(200)
      const reply = await command('probe')
      if (reply.status === 'waiting') { prev = undefined; continue }
      if (reply.status !== 'ready') fail('赛季日历界面未就绪')
      const p = parseProbe(reply, windowId, plan.items.length)
      if (prev && sameLayout(prev, p)) {
        if (expected !== undefined && Math.abs(expected - p.position) > 0.005) fail(messages.changed)
        return p
      }
      prev = p
    } while (Date.now() < deadline)
    return fail('未能等到日历资源、有效周数据和文字布局稳定，请确认界面可用')
  }

  try {
    const first = await stable()
    initial = started.initial === undefined ? first.position : Number(started.initial)
    if (!Number.isFinite(initial) || initial < -0.005 || initial > 1.005) fail('日历初始滚动位置无效')
    expected = first.position
    const range = first.content - first.viewport
    const targets = range > 1 ? [1, 0] : [first.position]
    // For unusually long weeks, cover gaps between the first and last screen with overlapping views.
    const steps = Math.min(8, Math.ceil(range / (first.viewport * 0.8)))
    for (let i = 1; i < steps; i++) targets.push(i / steps)
    let current = first
    for (const target of targets) {
      if (Math.abs(target - current.position) > 0.005) {
        if ((await command('move', target)).status !== 'moved') fail('无法滚动日历列表')
        expected = target
        current = await stable()
      }
      if (current.width !== first.width || current.height !== first.height || current.fullScreen !== first.fullScreen
        || current.content !== first.content || current.viewport !== first.viewport) fail('采集期间设备分辨率或列表布局已改变')
      const boxes = current.boxes.filter(([i]) => !seen.has(i))
      if (!boxes.length) continue
      const png = await device.screenshot()
      if (!matchesScreen(png, current)) fail('真机截图尺寸与游戏分辨率不符，请检查旋转、分屏或渲染分辨率')
      const after = await command('probe')
      if (after.status !== 'ready' || !sameLayout(current, parseProbe(after, windowId, plan.items.length))) {
        fail('截图前后日历布局或可见文案发生变化，请重试')
      }
      const { width, height } = current
      const marks = boxes.map(([i, x, y, r, b]) => {
        seen.add(i)
        const { id, text } = plan.items[i]
        return { id, text, x: x / width, y: y / height, width: (r - x) / width, height: (b - y) / height }
      })
      frames.push({ png, marks })
      if (seen.size === plan.items.length) break
    }
    completed = true
    return frames
  } finally {
    // Don't scroll a replacement window or override a manual drag. Preserve the primary error if disconnected.
    try {
      const target = expected !== undefined && initial !== undefined && Math.abs(expected - initial) > 0.005 ? initial : undefined
      if ((await command('restore', target)).status !== 'restored') fail('未能还原日历滚动位置')
    } catch (error) {
      if (completed) throw error
    }
  }
}
