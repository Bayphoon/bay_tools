import { AlertTriangle, Copy, FolderOpen, Pencil } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { JSON_WORKSPACE_MIN_PANES, type JsonWorkspace } from '../../shared/types'
import { JsonMultiPaneEditor } from '../components/JsonMultiPaneEditor'
import { PageHeader, Spinner, ToolButton } from '../components/ui'
import { ApiError, localBridge } from '../lib/api'
import { copyFilePath } from '../lib/clipboard'
import { useAppStore } from '../store/appStore'

type SaveState = 'idle' | 'saving' | 'saved' | 'conflict' | 'error'

export function JsonWorkspacePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  if (!id) return null
  return <JsonWorkspaceEditor key={id} id={id} onOpenWorkspace={(nextId) => navigate(`/json/${nextId}`)} />
}

function JsonWorkspaceEditor({ id, onOpenWorkspace }: {
  id: string
  onOpenWorkspace(id: string): void
}) {
  const refreshJson = useAppStore((state) => state.refreshJson)
  const [workspace, setWorkspace] = useState<JsonWorkspace>()
  const [dirty, setDirty] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [saveError, setSaveError] = useState('')
  const [autoFormat, setAutoFormat] = useState(false)
  const currentWorkspace = useRef<JsonWorkspace | undefined>(undefined)
  const dirtyRef = useRef(false)
  const pendingSave = useRef<Promise<boolean> | undefined>(undefined)

  const applyWorkspace = useCallback((value: JsonWorkspace, changed: boolean) => {
    currentWorkspace.current = value
    dirtyRef.current = changed
    setWorkspace(value)
    setDirty(changed)
  }, [])

  useEffect(() => {
    let active = true
    void localBridge.getJsonWorkspace(id).then((value) => {
      if (active) applyWorkspace(value, false)
    }).catch((error) => {
      if (active) setSaveError(error instanceof Error ? error.message : '加载工作区失败')
    })
    return () => { active = false }
  }, [id, applyWorkspace])

  const save = useCallback(() => {
    if (pendingSave.current) return pendingSave.current
    const snapshot = currentWorkspace.current
    if (!snapshot || !dirtyRef.current) return Promise.resolve(true)

    setSaveState('saving')
    setSaveError('')
    const operation = (async () => {
      try {
        const saved = await localBridge.updateJsonWorkspace(snapshot)
        await refreshJson().catch(() => undefined)
        const current = currentWorkspace.current
        if (current && current !== snapshot) applyWorkspace({ ...current, revision: saved.revision, updatedAt: saved.updatedAt }, true)
        else applyWorkspace(saved, false)
        setSaveState('saved')
        return true
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) setSaveState('conflict')
        else { setSaveState('error'); setSaveError(error instanceof Error ? error.message : '保存失败') }
        return false
      } finally {
        pendingSave.current = undefined
      }
    })()
    pendingSave.current = operation
    return operation
  }, [applyWorkspace, refreshJson])

  useEffect(() => {
    if (!dirty || pendingSave.current || saveState === 'conflict' || saveState === 'error') return
    const timer = window.setTimeout(() => { void save() }, 500)
    return () => window.clearTimeout(timer)
  }, [workspace, dirty, saveState, save])

  const mutateWorkspace = (mutate: (value: JsonWorkspace) => JsonWorkspace) => {
    const current = currentWorkspace.current
    if (!current) return
    applyWorkspace(mutate(current), true)
    if (!pendingSave.current) setSaveState('idle')
  }
  const renameWorkspace = () => {
    if (!workspace || pendingSave.current) return
    const nextTitle = window.prompt('工作区名称', workspace.title)?.trim()
    if (!nextTitle || nextTitle === workspace.title) return
    mutateWorkspace((value) => ({ ...value, title: nextTitle }))
    void save()
  }
  const reload = async () => {
    applyWorkspace(await localBridge.getJsonWorkspace(id), false)
    setSaveError('')
    setSaveState('saved')
  }
  const saveAsCopy = async () => {
    if (!workspace) return
    const created = await localBridge.createJsonWorkspace(`${workspace.title}（冲突副本）`)
    const idMap = new Map<string, string>()
    const panes = workspace.panes.map((pane) => {
      const paneId = crypto.randomUUID()
      idMap.set(pane.id, paneId)
      return { ...pane, id: paneId }
    })
    const saved = await localBridge.updateJsonWorkspace({
      ...created,
      panes,
      diffSelection: {
        basePaneId: idMap.get(workspace.diffSelection.basePaneId) ?? panes[0]!.id,
        targetPaneId: idMap.get(workspace.diffSelection.targetPaneId) ?? panes[1]!.id,
      },
    })
    await refreshJson()
    onOpenWorkspace(saved.id)
  }
  if (!workspace) return <div className="page"><PageHeader title="JSON 工作区" /><Spinner label={saveError || '正在加载工作区'} /></div>
  return <div className="page full-height-page json-page">
    <PageHeader title={<button className="page-title-button" disabled={saveState === 'saving'} onClick={renameWorkspace} title="点击重命名">{workspace.title}<Pencil size={13} /></button>} actions={<><div className="save-status"><span className={`save-dot ${saveState}`} />{saveState === 'saving' ? '保存中' : saveState === 'saved' ? '已保存' : saveState === 'conflict' ? '版本冲突' : saveState === 'error' ? '保存失败' : dirty ? '等待保存' : '未修改'}</div><ToolButton onClick={() => localBridge.revealJsonWorkspace(workspace.id)}><FolderOpen size={14} />打开文件位置</ToolButton><ToolButton onClick={() => void copyFilePath(() => localBridge.getJsonWorkspaceFilePath(workspace.id))}><Copy size={14} />复制文件路径</ToolButton></>} />
    {saveState === 'conflict' && <div className="conflict-banner"><AlertTriangle size={16} /><span>磁盘版本已变化，没有覆盖你的内容。</span><ToolButton onClick={reload}>加载磁盘版本</ToolButton><ToolButton className="primary" onClick={saveAsCopy}>另存为副本</ToolButton></div>}
    <JsonMultiPaneEditor content={workspace} minimum={JSON_WORKSPACE_MIN_PANES} autoFormat={autoFormat} onAutoFormatChange={setAutoFormat} saveError={saveError}
      onChange={(change) => mutateWorkspace((current) => {
        const { panes, diffSelection } = change(current)
        return { ...current, panes, diffSelection: diffSelection ?? current.diffSelection }
      })} />
  </div>
}
