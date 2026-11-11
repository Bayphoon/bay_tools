import { Braces, Eye, FileCode2, FileText, List, SplitSquareHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { JsonMultiPaneEditor } from '../components/JsonMultiPaneEditor'
import { MarkdownWorkspace } from '../components/MarkdownWorkspace'
import { InlineError, Spinner, ToolButton } from '../components/ui'
import { confirmAction } from '../lib/confirmation'
import { useHomeJsonScratchpad, useHomeMarkdownScratchpad } from '../store/homeScratchpads'

const saveLabels = {
  idle: '',
  pending: '等待保存',
  saving: '保存中',
  saved: '已保存',
  conflict: '草稿冲突',
  error: '保存失败',
}

export function HomePage() {
  const [editor, setEditor] = useState<'json' | 'document'>('json')
  const [headingCount, setHeadingCount] = useState(0)
  const json = useHomeJsonScratchpad()
  const markdown = useHomeMarkdownScratchpad()
  const active = editor === 'json' ? json : markdown
  const { load, save } = active

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const onSave = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onSave)
    return () => {
      window.removeEventListener('keydown', onSave)
      void save()
    }
  }, [save])
  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      const states = [useHomeJsonScratchpad.getState(), useHomeMarkdownScratchpad.getState()]
      if (states.some(({ draft, status }) => draft && status !== 'idle' && status !== 'saved')) event.preventDefault()
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [])

  const reloadDraft = async () => {
    if (await confirmAction('加载磁盘草稿会替换当前尚未保存的修改。继续吗？', { confirmLabel: '加载草稿' })) {
      await load(true)
    }
  }

  return <div className="page home-page">
    <div className="home-editor-toolbar">
      <div className="segmented home-editor-switch" role="group" aria-label="切换主页编辑器">
        <button type="button" className={editor === 'json' ? 'active' : ''} aria-pressed={editor === 'json'} onClick={() => setEditor('json')}><Braces size={16} />JSON 编辑器</button>
        <button type="button" className={editor === 'document' ? 'active' : ''} aria-pressed={editor === 'document'} onClick={() => setEditor('document')}><FileText size={16} />文档编辑器</button>
      </div>
      {active.draft && active.status !== 'idle' && <div className="home-save-actions">
        <span className="save-status" role="status"><span className={`save-dot ${active.status}`} />{saveLabels[active.status]}</span>
        {active.status === 'error' && <ToolButton onClick={() => void save()}>重试保存</ToolButton>}
        {active.status === 'conflict' && <ToolButton disabled={active.loading} onClick={() => void reloadDraft()}>加载磁盘草稿</ToolButton>}
      </div>}
    </div>
    {active.error && <div role="alert"><InlineError>{active.error}</InlineError></div>}
    <div className="home-editor">
      {active.loading ? <Spinner label="正在加载草稿" /> : !active.draft
        ? active.error ? <div><ToolButton onClick={() => void load()}>重试读取</ToolButton></div> : <Spinner label="正在加载草稿" />
        : editor === 'json' && json.draft
          ? <JsonMultiPaneEditor content={json.draft} minimum={1} allowRename={false}
            autoFormat={json.draft.autoFormat} onAutoFormatChange={(autoFormat) => json.update(() => ({ autoFormat }))} onChange={json.update} />
          : markdown.draft && <>
            <div className="markdown-toolbar">
              <div className="segmented" role="group" aria-label="文档显示方式">
                <button className={markdown.draft.mode === 'source' ? 'active' : ''} onClick={() => markdown.update(() => ({ mode: 'source' }))}><FileCode2 size={14} />原文</button>
                <button className={markdown.draft.mode === 'preview' ? 'active' : ''} onClick={() => markdown.update(() => ({ mode: 'preview' }))}><Eye size={14} />预览</button>
                <button className={markdown.draft.mode === 'split' ? 'active' : ''} onClick={() => markdown.update(() => ({ mode: 'split' }))}><SplitSquareHorizontal size={14} />分屏</button>
              </div>
              {markdown.draft.mode !== 'source' && <ToolButton className={markdown.draft.tocOpen ? 'active' : ''} disabled={!headingCount} aria-pressed={markdown.draft.tocOpen} onClick={() => markdown.update((draft) => ({ tocOpen: !draft.tocOpen }))}><List size={14} />目录</ToolButton>}
              {markdown.draft.mode === 'split' && <ToolButton className={markdown.draft.syncScroll ? 'active' : ''} aria-pressed={markdown.draft.syncScroll} onClick={() => markdown.update((draft) => ({ syncScroll: !draft.syncScroll }))}>同步滚动</ToolButton>}
            </div>
            <MarkdownWorkspace content={markdown.draft.content} mode={markdown.draft.mode} tocOpen={markdown.draft.tocOpen} syncScroll={markdown.draft.syncScroll}
              onHeadingCountChange={setHeadingCount} onChange={(content) => markdown.update(() => ({ content }))} />
          </>}
    </div>
  </div>
}
