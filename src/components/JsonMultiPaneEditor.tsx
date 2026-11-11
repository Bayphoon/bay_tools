import { DiffEditor } from '@monaco-editor/react'
import { AlertTriangle, ChevronDown, ChevronUp, Eraser, GitCompareArrows, ListTree, Pencil, Plus, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { JSON_WORKSPACE_MAX_PANES, type JsonDiffSelection, type JsonPane } from '../../shared/types'
import { useAutoFormatJson } from '../hooks/useAutoFormatJson'
import { confirmAction } from '../lib/confirmation'
import type { JsonDifference } from '../lib/jsonDiff'
import { JsonTextEditor } from './JsonTextEditor'
import { JsonTree } from './JsonTree'
import { clearSearchOnEscape, SearchClearButton } from './SearchClearButton'
import { CopyButton, InlineError, ToolButton } from './ui'

type CompareMode = 'split' | 'structure' | 'text'

interface JsonEditorContent {
  panes: JsonPane[]
  diffSelection?: JsonDiffSelection
}

function runDiff(left: string, right: string): Promise<JsonDifference[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/jsonWorker.ts', import.meta.url), { type: 'module' })
    const id = crypto.randomUUID()
    worker.onmessage = (event: MessageEvent<{ id: string; ok: boolean; result?: JsonDifference[]; error?: string }>) => {
      if (event.data.id !== id) return
      worker.terminate()
      if (event.data.ok) resolve(event.data.result ?? [])
      else reject(new Error(event.data.error ?? 'JSON Diff 失败'))
    }
    worker.onerror = (event) => { worker.terminate(); reject(new Error(event.message)) }
    worker.postMessage({ id, type: 'diff', left, right })
  })
}

function parse(text: string) {
  try { return { value: JSON.parse(text) as unknown } }
  catch (error) { return { error: error instanceof Error ? error.message : 'JSON 无效' } }
}

function Pane({ pane, onChange, onRename, onClear, onRemove, differences, autoFormat, minimum, showLabel }: {
  pane: JsonPane
  onChange: (patch: Partial<JsonPane>) => void
  onRename?: () => void
  onClear: () => void
  onRemove?: () => void
  differences: JsonDifference[]
  autoFormat: boolean
  minimum: number
  showLabel: boolean
}) {
  const [search, setSearch] = useState('')
  const parsed = useMemo(() => parse(pane.text), [pane.text])
  const format = (space?: number) => { if ('value' in parsed) onChange({ text: JSON.stringify(parsed.value, null, space) }) }
  useAutoFormatJson(pane.text, autoFormat && pane.view === 'text', (text) => onChange({ text }))

  return <section className="json-pane" aria-label={pane.title}>
    <div className="json-pane-toolbar">
      {onRename && <button className="json-pane-title" onClick={onRename} title="点击重命名"><span>{pane.title}</span><Pencil size={11} /></button>}
      {!onRename && showLabel && <strong>{pane.title}</strong>}
      {(onRename || showLabel) && <span className="json-pane-toolbar-divider" />}
      <ToolButton onClick={() => onChange({ view: pane.view === 'text' ? 'tree' : 'text' })}><ListTree size={14} />{pane.view === 'text' ? '树形' : '原文'}</ToolButton>
      <ToolButton onClick={() => format(2)}>格式化</ToolButton>
      <ToolButton onClick={() => format()}>压缩</ToolButton>
      <CopyButton value={pane.text} />
      <span className="json-pane-toolbar-divider" />
      {'value' in parsed ? <span className="valid-state">有效</span> : parsed.error && <span className="invalid-state">无效</span>}
      <div className="toolbar-spacer" />
      <button className="json-pane-action" onClick={onClear} title="清空内容" aria-label={`清空 ${pane.title}`}><Eraser size={13} /></button>
      <button className="json-pane-action danger" disabled={!onRemove} onClick={onRemove} title={onRemove ? '移除面板' : `至少保留 ${minimum} 个面板`} aria-label={`移除 ${pane.title}`}><X size={14} /></button>
    </div>
    {pane.view === 'text' ? <JsonTextEditor value={pane.text} onChange={(text) => onChange({ text })} /> : <div className="json-tree-mode">
      <label className="search-field"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => clearSearchOnEscape(event, search, () => setSearch(''))} placeholder="搜索键或值" /><SearchClearButton value={search} onClear={() => setSearch('')} label={`清空 ${pane.title} 搜索`} /></label>
      <JsonTree text={pane.text} search={search} differences={differences} />
    </div>}
    {parsed.error && <div className="json-error-bar"><AlertTriangle size={14} />{parsed.error}</div>}
  </section>
}

function diffPair({ panes, diffSelection }: JsonEditorContent) {
  const base = panes.find((pane) => pane.id === diffSelection?.basePaneId) ?? panes[0]
  const target = panes.find((pane) => pane.id === diffSelection?.targetPaneId && pane !== base) ?? panes.find((pane) => pane !== base)
  return { base, target }
}

export function JsonMultiPaneEditor({ content, onChange, autoFormat, onAutoFormatChange, minimum, allowRename = true, saveError }: {
  content: JsonEditorContent
  onChange(change: (current: JsonEditorContent) => JsonEditorContent): void
  autoFormat: boolean
  onAutoFormatChange(value: boolean): void
  minimum: number
  allowRename?: boolean
  saveError?: string
}) {
  const [mode, setMode] = useState<CompareMode>('split')
  const [differences, setDifferences] = useState<JsonDifference[]>([])
  const [diffError, setDiffError] = useState('')
  const [activeDiff, setActiveDiff] = useState(0)
  const { panes } = content
  const { base, target } = diffPair(content)
  const selected = differences[activeDiff]
  const updatePane = (id: string, patch: Partial<JsonPane>) => onChange((current) => ({
    ...current,
    panes: current.panes.map((pane) => pane.id === id ? { ...pane, ...patch } : pane),
  }))
  const resetDiff = () => {
    setDifferences([])
    setActiveDiff(0)
    setDiffError('')
    setMode('split')
  }
  const compare = async () => {
    if (!base || !target) return
    setDiffError('')
    try {
      setDifferences(await runDiff(base.text, target.text))
      setActiveDiff(0)
      setMode('structure')
    } catch (error) {
      setDiffError(error instanceof Error ? error.message : '结构化比较失败')
    }
  }
  const selectDiffPane = (side: 'base' | 'target', id: string) => {
    if (!base || !target) return
    onChange((current) => ({
      ...current,
      diffSelection: side === 'base' ? { basePaneId: id, targetPaneId: target.id } : { basePaneId: base.id, targetPaneId: id },
    }))
    resetDiff()
  }
  const addPane = () => {
    const id = crypto.randomUUID()
    onChange((current) => {
      if (current.panes.length >= JSON_WORKSPACE_MAX_PANES) return current
      const titles = new Set(current.panes.map((pane) => pane.title))
      let number = 1
      while (titles.has(`JSON ${number}`)) number += 1
      const pane: JsonPane = { id, title: `JSON ${number}`, text: '{\n  \n}', view: 'text' }
      return { ...current, panes: [...current.panes, pane] }
    })
  }
  const renamePane = (pane: JsonPane) => {
    const title = window.prompt('JSON 面板名称', pane.title)?.trim()
    if (title && title !== pane.title) updatePane(pane.id, { title })
  }
  const clearPane = async (pane: JsonPane) => {
    if (!await confirmAction(`清空 ${pane.title} 的内容？`, { confirmLabel: '清空' })) return
    updatePane(pane.id, { text: '' })
    resetDiff()
  }
  const removePane = async (pane: JsonPane) => {
    if (!await confirmAction(`移除 ${pane.title} 及其中的内容？`, { confirmLabel: '移除' })) return
    onChange((current) => {
      if (current.panes.length <= minimum) return current
      const remaining = current.panes.filter((item) => item.id !== pane.id)
      const { base, target } = diffPair({ ...current, panes: remaining })
      return { panes: remaining, diffSelection: base && target ? { basePaneId: base.id, targetPaneId: target.id } : undefined }
    })
    resetDiff()
  }

  return <>
    <div className="compare-toolbar">
      {base && target && <>
        <div className="segmented"><button className={mode === 'split' ? 'active' : ''} onClick={() => setMode('split')}>多栏编辑</button><button className={mode === 'structure' ? 'active' : ''} onClick={compare}><GitCompareArrows size={13} />结构 Diff</button><button className={mode === 'text' ? 'active' : ''} onClick={() => setMode('text')}>文本 Diff</button></div>
        <div className="compare-pair"><label>基准<select value={base.id} onChange={(event) => selectDiffPane('base', event.target.value)}>{panes.map((pane) => <option key={pane.id} value={pane.id} disabled={pane.id === target.id}>{pane.title}</option>)}</select></label><span>→</span><label>对比<select value={target.id} onChange={(event) => selectDiffPane('target', event.target.value)}>{panes.map((pane) => <option key={pane.id} value={pane.id} disabled={pane.id === base.id}>{pane.title}</option>)}</select></label></div>
      </>}
      <label className="json-auto-format"><input type="checkbox" checked={autoFormat} onChange={(event) => onAutoFormatChange(event.target.checked)} />自动格式化</label>
      {mode === 'structure' && base && target && <><span className="diff-count">{differences.length} 处差异</span><ToolButton disabled={!differences.length} onClick={() => setActiveDiff((value) => (value - 1 + differences.length) % differences.length)}><ChevronUp size={14} /></ToolButton><ToolButton disabled={!differences.length} onClick={() => setActiveDiff((value) => (value + 1) % differences.length)}><ChevronDown size={14} /></ToolButton>{selected && <code>{selected.path}</code>}</>}
      <InlineError>{diffError || saveError}</InlineError>
      <div className="toolbar-spacer" />
      <ToolButton disabled={panes.length >= JSON_WORKSPACE_MAX_PANES} onClick={addPane} title={`最多 ${JSON_WORKSPACE_MAX_PANES} 个 JSON 面板`}><Plus size={14} />新增 JSON <span className="pane-count">{panes.length}/{JSON_WORKSPACE_MAX_PANES}</span></ToolButton>
    </div>
    {mode === 'text' && base && target
      ? <div className="diff-editor"><DiffEditor height="100%" language="json" original={base.text} modified={target.text} theme="vs-dark" options={{ minimap: { enabled: false }, automaticLayout: true, fontSize: 14, renderSideBySide: true, scrollBeyondLastLine: false }} /></div>
      : <div className="json-panes" data-pane-count={panes.length}>{panes.map((pane) => <Pane key={pane.id} pane={pane}
        onChange={(patch) => updatePane(pane.id, patch)}
        onRename={allowRename ? () => renamePane(pane) : undefined}
        onClear={() => clearPane(pane)}
        onRemove={panes.length > minimum ? () => removePane(pane) : undefined}
        differences={mode === 'structure' && pane.id === base?.id ? differences.filter((item) => item.kind !== 'added') : mode === 'structure' && pane.id === target?.id ? differences.filter((item) => item.kind !== 'removed') : []}
        autoFormat={autoFormat} minimum={minimum} showLabel={panes.length > 1} />)}</div>}
    {mode === 'structure' && base && target && differences.length > 0 && <div className="diff-strip">{differences.map((difference, index) => <button key={`${difference.path}-${index}`} className={`${difference.kind} ${index === activeDiff ? 'active' : ''}`} onClick={() => setActiveDiff(index)}><span>{difference.kind === 'added' ? '+' : difference.kind === 'removed' ? '−' : '~'}</span><code>{difference.path}</code></button>)}</div>}
  </>
}
