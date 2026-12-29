import { Camera, CheckCircle2, FileCode2, GitBranch, Play, Plus, RefreshCw, Smartphone, Terminal, Upload, Usb, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { AndroidOperations, CalendarCheck, CalendarResult, DeviceInfo, DeviceRow, LuaPushResult } from '../../shared/android'
import type { ReviewSummary } from '../../shared/review'
import { InlineError, PageHeader, ToolButton } from '../components/ui'
import { androidApi, reviewApi } from '../lib/api'
import { confirmAction } from '../lib/confirmation'
import '../android.css'

const projectKey = 'baytools.android.project'
const defaultProject = 'D:/repo/top_lords_2'
const calendarFolder = 'UI/KDSeasonShared/UISeasonCalendar/'
const deviceStates: Record<string, string> = { device: '可检测', unauthorized: '请在手机授权', authorizing: '等待授权', offline: '离线' }
const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : '操作失败，请重试'
type Action = keyof AndroidOperations | 'tasks'

function savedProject() {
  try { return localStorage.getItem(projectKey) || defaultProject }
  catch { return defaultProject }
}

function PushLog({ result }: { result: LuaPushResult }) {
  return <details className="android-list">
    <summary>已同步 {result.pushed.length} 个 Lua 文件</summary>
    <pre>{(result.messages.length ? result.messages : result.pushed).join('\n')}</pre>
  </details>
}

export function AndroidPage() {
  const [params, setParams] = useSearchParams()
  const [projectInput, setProjectInput] = useState(savedProject)
  const project = projectInput.trim()
  const [reviews, setReviews] = useState<ReviewSummary[]>([])
  const [reviewId, setReviewId] = useState(params.get('review') ?? '')
  const review = reviews.find(item => item.id === reviewId)
  const [refresh, setRefresh] = useState(0)
  const [check, setCheck] = useState<CalendarCheck>()
  const folder = check?.files.length && check.files.every(file => file.startsWith(calendarFolder)) ? calendarFolder : ''
  const [capture, setCapture] = useState<CalendarResult>()
  const [devices, setDevices] = useState<DeviceRow[]>()
  const [serial, setSerial] = useState('')
  const unavailable = devices?.filter(device => device.state !== 'device')
  const [info, setInfo] = useState<DeviceInfo>()
  const target = info?.luaReady && info.serial === serial && info.appIdentifier
    ? { serial, appIdentifier: info.appIdentifier } : undefined
  const [path, setPath] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const [scanReport, setScanReport] = useState('')
  const [pushed, setPushed] = useState<LuaPushResult>()
  const [code, setCode] = useState('')
  const [output, setOutput] = useState<string>()
  const [busy, setBusy] = useState<Action>()
  const [errors, setErrors] = useState<Partial<Record<Action, string>>>({})

  function updateProject(value: string) {
    setProjectInput(value)
    try { localStorage.setItem(projectKey, value.trim()) } catch { /* Project still usable for this session. */ }
    setCheck(undefined)
    setCapture(undefined)
    setPath('')
    setFiles([])
    setScanReport('')
    setPushed(undefined)
    setErrors(prev => ({ tasks: prev.tasks, connect: prev.connect, devices: prev.devices, execute: prev.execute }))
  }

  function selectDevice(value: string) {
    setSerial(value)
    setInfo(undefined)
    setOutput(undefined)
    setPushed(undefined)
    setCapture(undefined)
    setErrors(prev => ({ tasks: prev.tasks, preflight: prev.preflight, changes: prev.changes }))
  }

  // Reading the local task list and calendar manifest never touches ADB.
  useEffect(() => {
    let current = true
    async function load() {
      setBusy('tasks')
      setCheck(undefined)
      setCapture(undefined)
      setErrors(prev => ({ ...prev, tasks: '', preflight: '', capture: '' }))
      try {
        const { tasks } = await reviewApi.list()
        if (!current) return
        const list = tasks.filter(task => task.kind === 'language')
        const chosen = reviewId ? list.find(task => task.id === reviewId) : list.find(task => task.title.includes('赛季日历'))
        setReviews(list)
        setReviewId(chosen?.id ?? '')
        if (!chosen && reviewId) throw new Error('指定的多语言任务不存在，请重新选择')
        if (!chosen || !project || !chosen.title.includes('赛季日历')) return
        setBusy('preflight')
        try {
          const manifest = await androidApi.preflight({ project, reviewId: chosen.id, version: chosen.version })
          if (current) setCheck(manifest)
        } catch (error) {
          if (current) setErrors(prev => ({ ...prev, preflight: errorMessage(error) }))
        }
      } catch (error) {
        if (current) setErrors(prev => ({ ...prev, tasks: errorMessage(error) }))
      } finally {
        if (current) setBusy(undefined)
      }
    }
    void load()
    return () => { current = false }
  }, [refresh])

  async function run(action: Action, work: () => Promise<void>) {
    if (busy) return
    setBusy(action)
    setErrors(prev => ({ ...prev, [action]: '' }))
    try { await work() }
    catch (error) {
      setErrors(prev => ({ ...prev, [action]: errorMessage(error) }))
      if (action === 'capture' || action === 'push' || action === 'execute') setInfo(undefined)
      if (action === 'capture') setCheck(undefined)
    } finally { setBusy(undefined) }
  }

  function scan() {
    void run('devices', async () => {
      selectDevice('')
      setDevices(undefined)
      const rows = (await androidApi.devices({})).devices
      setDevices(rows)
      const available = rows.filter(row => row.state === 'device')
      if (available.length === 1) setSerial(available[0].serial)
    })
  }

  function connect() {
    if (!serial) return
    void run('connect', async () => {
      selectDevice(serial)
      const result = await androidApi.connect({ serial })
      if (result.serial !== serial || !result.appIdentifier) throw new Error('设备或应用与选择不符，请重新扫描')
      setInfo(result)
      if (!result.luaReady) throw new Error('游戏 Lua 尚未就绪，请进入游戏后重新检测')
    })
  }

  function preflight() {
    if (!review || !project) return
    void run('preflight', async () => {
      setCheck(undefined)
      setCapture(undefined)
      setErrors(prev => ({ ...prev, capture: '' }))
      setCheck(await androidApi.preflight({ project, reviewId, version: review.version }))
    })
  }

  function collect() {
    if (!review || !target || !project || !check?.digest) return
    void run('capture', async () => {
      if (!await confirmAction('将向 ' + serial + ' 同步日历清单中的 ' + check.files.length + ' 个 Lua 文件，重开赛季日历并截图。覆盖文件在游戏重启后可能仍然生效。新图会替换「'
        + review.title + '」v' + review.version + ' 中匹配条目的截图，保留答卷。确认测试机画面适合分享后继续。', { confirmLabel: '同步并采集' })) return
      setCapture(undefined)
      const result = await androidApi.capture({ ...target, project, reviewId, version: review.version, digest: check.digest })
      setCapture(result)
    })
  }

  function addPath() {
    const relative = path.trim().replaceAll('\\', '/').replace(/^Assets\/Main\/LuaScripts\//i, '')
    if (relative.length > 480 || !/^(?:[\p{L}\p{N}_-]+\/)*[\p{L}\p{N}_-]+\.lua$/u.test(relative)) {
      setErrors(prev => ({ ...prev, changes: '请填写 LuaScripts 下的相对路径，以 .lua 结尾' }))
      return
    }
    setFiles(prev => [...new Set([...prev, relative])])
    setErrors(prev => ({ ...prev, changes: '', push: '' }))
    setPath('')
  }

  function findChanges() {
    if (!project) return
    void run('changes', async () => {
      setScanReport('')
      const result = await androidApi.changes({ project })
      setFiles(prev => [...new Set([...prev, ...result.files])])
      setScanReport('本次扫描发现 ' + result.files.length + ' 个 Lua 文件，已合并去重。')
    })
  }

  function push() {
    if (!target || !project || !files.length || files.length > 60) return
    void run('push', async () => {
      if (!await confirmAction('将手动清单中的 ' + files.length + ' 个 Lua 文件同步到 ' + serial + ' 的 ' + target.appIdentifier + '。覆盖文件在游戏重启后可能仍然生效。', { confirmLabel: '确认热更' })) return
      setPushed(undefined)
      setPushed(await androidApi.push({ ...target, project, files }))
    })
  }

  function execute() {
    if (!target || !code.trim()) return
    void run('execute', async () => {
      setOutput(undefined)
      setOutput((await androidApi.execute({ ...target, code })).result || '执行完成，无返回值')
    })
  }

  return <div className="page android-page">
    <PageHeader title="安卓调试" description="通过 USB 调试测试机，支持 Lua 热更、执行和赛季日历截图采集。"
      actions={<span className={'status-badge' + (target ? ' android-ok' : '')}>
        <Smartphone size={14} />{target ? '已验证 · ' + target.serial : '设备未验证'}
      </span>} />
    <section className="tool-panel android-setup">
      <div className="android-stack">
        <div className="android-heading"><h2><Usb size={16} />测试机</h2>
          <ToolButton disabled={!!busy} onClick={scan}><RefreshCw size={13} />{busy === 'devices' ? '扫描中…' : '扫描 USB'}</ToolButton>
        </div>
        <div className="android-row">
          <select aria-label="USB 设备" className="select" value={serial} disabled={!!busy || !devices?.length} onChange={event => selectDevice(event.target.value)}>
            <option value="">{!devices ? '请先扫描 USB 设备' : devices.length ? '选择设备' : '未发现 USB 设备'}</option>
            {devices?.map(row => <option key={row.serial} value={row.serial} disabled={row.state !== 'device'}>
              {row.model || 'Android'} · {row.serial} · {deviceStates[row.state] || row.state}
            </option>)}
          </select>
          <ToolButton className={target ? '' : 'primary'} disabled={!!busy || !serial} onClick={connect}>
            {busy === 'connect' ? '检测中…' : '检测连接'}
          </ToolButton>
        </div>
        {info && <p className="android-product"><strong>{info.productName}</strong> · {info.appIdentifier} · {info.serial}</p>}
        <InlineError>{errors.devices || errors.connect}</InlineError>
        {devices && !devices.length && <p>未检测到测试机。请检查数据线和 USB 调试授权后重新扫描。</p>}
        {unavailable && unavailable.length > 0 && !serial && <p className="android-warning">
          {unavailable.map(row => row.serial + ' · ' + (deviceStates[row.state] || row.state)).join('，')}。连接并授权后请重新扫描。
        </p>}
      </div>
      <div className="android-stack">
        <label className="field-label">项目目录
          <input className="field mono" value={projectInput} disabled={!!busy} onChange={event => updateProject(event.target.value)} placeholder={defaultProject} />
        </label>
        <p>用 USB 连接并授权，登录开发包，在 GM 中开启「dev远程调试」后返回主界面。请勿同时连接 Unity 远程调试。</p>
      </div>
    </section>

    <div className="android-columns">
      <section className="tool-panel android-stack">
        <div className="android-heading"><h2><Camera size={16} />赛季日历采集</h2><span className="android-local">无设备也可本地预检</span></div>
        <div className="android-row">
          <select className="select" aria-label="多语言回填任务" disabled={!!busy} value={reviewId} onChange={event => {
            setReviewId(event.target.value)
            setParams(event.target.value ? { review: event.target.value } : {}, { replace: true })
            setCheck(undefined)
            setCapture(undefined)
            setErrors(prev => ({ ...prev, tasks: '', preflight: '', capture: '' }))
          }}>
            <option value="">{busy === 'tasks' ? '正在加载任务…' : '选择多语言回填任务'}</option>
            {reviews.map(task => <option key={task.id} value={task.id}>{task.title} · v{task.version}</option>)}
          </select>
          <ToolButton aria-label="刷新任务" disabled={!!busy} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={14} /></ToolButton>
          <ToolButton disabled={!!busy || !project || !review} onClick={preflight}>{busy === 'preflight' ? '预检中…' : '预检清单'}</ToolButton>
        </div>
        <InlineError>{errors.tasks || errors.preflight}</InlineError>
        {check && <div className="android-manifest">
          <div className="android-heading"><strong>待同步清单 · {check.files.length} 个文件</strong><span>预检时有图 {check.existing}/{check.items.length}</span></div>
          {folder && <div className="android-folder mono">{folder}</div>}
          <ul>{check.files.map(file => <li key={file} title={file} className="mono">{file.slice(folder.length)}</li>)}</ul>
          <details className="android-list">
            <summary>待定位文案 · {check.items.length} 条</summary>
            <div className="android-labels">{check.items.map(item =>
              <div key={item.id}><code>{item.id}</code> {item.text}</div>)}</div>
          </details>
        </div>}
        {!check && !errors.preflight && <p>预检会核对多语言任务与本地 Lua，并列出需要同步的日历文件。</p>}
        <p>采集会同步上述文件，重开日历并更新匹配条目的截图。原答卷和未命中的截图保留。修改源码后请重新预检。</p>
        <p className="android-warning">请使用专用测试机，关闭通知，避免将敏感信息分享给策划。</p>
        <div className="android-heading">
          <ToolButton className="primary" disabled={!!busy || !target || !check?.digest || !review || !project} onClick={collect}>
            <Camera size={14} />{busy === 'capture' ? '同步采集中…' : '一键同步并采集'}
          </ToolButton>
          {review && <Link className="tool-button" to={'/reviews/' + encodeURIComponent(review.id)}>查看回填任务</Link>}
        </div>
        <InlineError>{errors.capture}</InlineError>
        {capture && <div className="android-stack android-result" role="status">
          <strong><CheckCircle2 size={14} />已采集 {capture.frames} 张，关联 {capture.attached.length} 条</strong>
          {!!capture.attached.length && <p>已关联　{capture.attached.join('、')}</p>}
          {!!capture.missing.length && <p className="android-warning">未定位　{capture.missing.join('、')}</p>}
          <PushLog result={capture} />
        </div>}
      </section>

      <div className="android-stack">
        <section className="tool-panel android-stack">
          <div className="android-heading"><h2><FileCode2 size={16} />手动热更</h2>
            <ToolButton disabled={!!busy || !project} onClick={findChanges}><GitBranch size={14} />{busy === 'changes' ? '扫描中…' : '扫描 Git 改动'}</ToolButton>
          </div>
          <p>路径相对于 Assets/Main/LuaScripts。此清单独立于日历采集，热更文件在游戏重启后可能仍然生效。</p>
          <form className="android-row" onSubmit={event => { event.preventDefault(); if (path.trim() && !busy) addPath() }}>
            <input className="field mono" aria-label="Lua 相对路径" disabled={!!busy} value={path} placeholder="输入 .lua 文件路径" onChange={event => setPath(event.target.value)} />
            <ToolButton type="submit" disabled={!!busy || !path.trim()}><Plus size={14} />添加</ToolButton>
          </form>
          {scanReport && <p>{scanReport}</p>}
          {!!files.length && <ul className="android-files">{files.map(file => <li key={file}>
            <code>{file}</code><ToolButton disabled={!!busy} aria-label={'移除 ' + file} onClick={() => setFiles(files.filter(value => value !== file))}><X size={13} /></ToolButton>
          </li>)}</ul>}
          <div className="android-heading">
            <ToolButton disabled={!!busy || !target || !project || !files.length || files.length > 60} onClick={push}>
              <Upload size={14} />{busy === 'push' ? '正在同步…' : '推送热更'} · {files.length}/60
            </ToolButton>
            {!!files.length && <ToolButton disabled={!!busy} onClick={() => { setFiles([]); setScanReport('') }}>清空清单</ToolButton>}
          </div>
          <InlineError>{errors.changes || errors.push || (files.length > 60 && '单次最多同步 60 个文件，请移除部分文件')}</InlineError>
          {pushed && <PushLog result={pushed} />}
        </section>
        <section className="tool-panel android-stack">
          <div className="android-heading"><h2><Terminal size={16} />Lua 执行</h2>
            <ToolButton disabled={!!busy || !target || !code.trim()} onClick={execute}><Play size={13} />{busy === 'execute' ? '执行中…' : '执行 Lua'}</ToolButton>
          </div>
          <textarea aria-label="Lua 代码" className="field mono" value={code} onChange={event => setCode(event.target.value)} disabled={busy === 'execute'}
            spellCheck={false} placeholder="输入 Lua 代码，例如 return 1 + 1。点击执行后会发送到已验证的游戏。" />
          <InlineError>{errors.execute}</InlineError>
          {output !== undefined && <pre aria-label="Lua 执行结果">{output}</pre>}
        </section>
      </div>
    </div>
  </div>
}
