import Editor from '@monaco-editor/react'
import { Copy, Eye, FileCode2, FolderOpen, List, Pencil, Save, SplitSquareHorizontal, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Components } from 'react-markdown'
import type { ManagedMarkdownDocument } from '../../shared/types'
import { MarkdownWorkspace } from '../components/MarkdownWorkspace'
import { InlineError, PageHeader, Spinner, ToolButton } from '../components/ui'
import { useMarkdownViewState } from '../hooks/useMarkdownViewState'
import { ApiError, localBridge } from '../lib/api'
import { copyFilePath } from '../lib/clipboard'
import { confirmAction } from '../lib/confirmation'
import { createSafeHtmlPreviewDocument, documentEditorLanguage } from '../lib/documentTypes'
import { useAppStore } from '../store/appStore'

export function ManagedMarkdownPage({ documentId }: { documentId: string }) {
  const navigate = useNavigate()
  return <ManagedDocumentEditor key={documentId} documentId={documentId} onOpenDocument={(id) => navigate(`/markdown/document/${id}`)} onCloseDocument={() => navigate('/markdown')} />
}

function ManagedDocumentEditor({ documentId, onOpenDocument, onCloseDocument }: {
  documentId: string
  onOpenDocument(id: string): void
  onCloseDocument(): void
}) {
  const refreshManagedMarkdown = useAppStore((state) => state.refreshManagedMarkdown)
  const setMarkdownDirty = useAppStore((state) => state.setMarkdownDirty)
  const [document, setDocument] = useState<ManagedMarkdownDocument>()
  const [draft, setDraft] = useState({ title: '', content: '' })
  const { content } = draft
  const { mode, tocOpen, syncScroll, changeMode, toggleToc, toggleSyncScroll } = useMarkdownViewState()
  const [headingCount, setHeadingCount] = useState(0)
  const [htmlMode, setHtmlMode] = useState<'source' | 'preview' | 'split'>('split')
  const [htmlPreviewContent, setHtmlPreviewContent] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'conflict' | 'error'>('idle')
  const [error, setError] = useState('')
  const pendingSave = useRef<Promise<boolean> | undefined>(undefined)
  const savedDocument = useRef<ManagedMarkdownDocument | undefined>(undefined)
  const draftRef = useRef(draft)
  const dirty = Boolean(document && (draft.title !== document.title || content !== document.content))

  const updateDraft = useCallback((next: typeof draft) => {
    draftRef.current = next
    setDraft(next)
  }, [])

  const applyDocument = useCallback((value: ManagedMarkdownDocument) => {
    savedDocument.current = value
    setDocument(value)
    updateDraft({ title: value.title, content: value.content })
  }, [updateDraft])

  useEffect(() => {
    let active = true
    void localBridge.getManagedMarkdownDocument(documentId).then((value) => {
      if (active) applyDocument(value)
    }).catch((value) => {
      if (active) setError(value instanceof Error ? value.message : '读取文档失败')
    })
    return () => { active = false }
  }, [documentId, applyDocument])
  useEffect(() => {
    setMarkdownDirty(dirty)
    return () => setMarkdownDirty(false)
  }, [dirty, setMarkdownDirty])
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault() }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const previewComponents = useMemo<Components>(() => ({
    img: ({ src, alt }) => <span className="blocked-image">[内部文档图片：{alt ?? src ?? '无法定位'}]</span>,
    a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
  }), [])

  const hasChanges = useCallback(() => {
    const saved = savedDocument.current
    const current = draftRef.current
    return Boolean(saved && (saved.title !== current.title || saved.content !== current.content))
  }, [])

  const save = useCallback(() => {
    if (pendingSave.current) return pendingSave.current
    const document = savedDocument.current
    if (!document || !hasChanges()) return Promise.resolve(true)

    setStatus('saving')
    setError('')
    const snapshot = draftRef.current
    const operation = (async () => {
      try {
        const saved = await localBridge.updateManagedMarkdownDocument({ ...document, ...snapshot })
        await refreshManagedMarkdown().catch(() => undefined)
        const current = draftRef.current
        savedDocument.current = saved
        setDocument(saved)
        updateDraft({
          title: current.title === snapshot.title ? saved.title : current.title,
          content: current.content === snapshot.content ? saved.content : current.content,
        })
        setStatus('saved')
        return true
      } catch (value) {
        setStatus(value instanceof ApiError && value.status === 409 ? 'conflict' : 'error')
        setError(value instanceof Error ? value.message : '保存失败')
        return false
      } finally {
        pendingSave.current = undefined
      }
    })()
    pendingSave.current = operation
    return operation
  }, [hasChanges, refreshManagedMarkdown, updateDraft])

  const flush = useCallback(async () => {
    while (hasChanges() || pendingSave.current) {
      if (!await save()) return false
    }
    return true
  }, [hasChanges, save])

  useEffect(() => {
    if (!dirty || pendingSave.current || status === 'conflict' || status === 'error') return
    const timer = window.setTimeout(() => { void save() }, 500)
    return () => window.clearTimeout(timer)
  }, [draft, dirty, status, save])
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [save])

  const isHtmlDocument = document?.previewKind === 'text' && (document.extension === '.html' || document.extension === '.htm')
  useEffect(() => {
    if (!isHtmlDocument) { setHtmlPreviewContent(''); return }
    const timer = window.setTimeout(() => setHtmlPreviewContent(content), 200)
    return () => window.clearTimeout(timer)
  }, [content, isHtmlDocument])
  const htmlPreviewDocument = useMemo(() => isHtmlDocument
    ? createSafeHtmlPreviewDocument(htmlPreviewContent, new URL('/', window.location.href).href)
    : '', [htmlPreviewContent, isHtmlDocument])

  const rename = () => {
    if (!document) return
    const title = window.prompt('文件名（不能修改扩展名）', draft.title)?.trim()
    if (!title || title === draft.title) return
    updateDraft({ ...draftRef.current, title })
    if (!pendingSave.current) setStatus('idle')
  }
  const duplicate = async () => {
    if (!document) return
    if (!await flush()) return
    const copy = await localBridge.duplicateManagedMarkdownDocument(document.id)
    await refreshManagedMarkdown()
    onOpenDocument(copy.id)
  }
  const trash = async () => {
    if (!document || !(await confirmAction(`将 ${document.title} 移入垃圾箱？`, { confirmLabel: '移入垃圾箱' }))) return
    if (!await flush()) return
    await localBridge.trashManagedMarkdownDocument(document.id)
    await refreshManagedMarkdown()
    onCloseDocument()
  }
  const reload = async () => {
    const value = await localBridge.getManagedMarkdownDocument(documentId)
    applyDocument(value); setStatus('idle'); setError('')
  }

  const updateContent = (value: string) => {
    if (!document) return
    updateDraft({ ...draftRef.current, content: value })
    if (!pendingSave.current) setStatus('idle')
  }

  if (!document) return <div className="page"><PageHeader title="BayTools 文档" /><Spinner label={error || '正在读取文档'} /></div>
  return <div className="page full-height-page markdown-page">
    <PageHeader title={<button className="page-title-button" onClick={rename} title="点击重命名">{draft.title}<Pencil size={13} /></button>} description={`BayTools 文档 · ${document.previewKind === 'markdown' ? 'Markdown' : `${document.extension.slice(1).toUpperCase()} 文本`} · 自动保存`} actions={<><div className="save-status"><span className={`save-dot ${status}`} />{status === 'saving' ? '保存中' : status === 'conflict' ? '文档冲突' : status === 'error' ? '保存失败' : dirty ? '等待保存' : '已保存'}</div><ToolButton onClick={() => localBridge.revealManagedMarkdownDocument(document.id)}><FolderOpen size={14} />打开文件位置</ToolButton><ToolButton onClick={() => void copyFilePath(() => localBridge.getManagedMarkdownDocumentFilePath(document.id))}><Copy size={14} />复制文件路径</ToolButton><ToolButton onClick={duplicate}><Copy size={14} />创建副本</ToolButton><ToolButton className="danger" onClick={trash}><Trash2 size={14} />删除</ToolButton><ToolButton className="primary" disabled={!dirty || status === 'saving'} onClick={save}><Save size={14} />保存</ToolButton></>} />
    {status === 'conflict' && <div className="conflict-banner"><span>磁盘文档已经变化，没有覆盖当前内容。</span><ToolButton onClick={reload}>重新加载</ToolButton></div>}
    {document.previewKind === 'markdown' && <><div className="markdown-toolbar"><div className="segmented"><button className={mode === 'source' ? 'active' : ''} onClick={() => changeMode('source')}><FileCode2 size={14} />原文</button><button className={mode === 'preview' ? 'active' : ''} onClick={() => changeMode('preview')}><Eye size={14} />预览</button><button className={mode === 'split' ? 'active' : ''} onClick={() => changeMode('split')}><SplitSquareHorizontal size={14} />分屏</button></div>{mode !== 'source' && <ToolButton className={tocOpen ? 'active' : ''} disabled={!headingCount} aria-pressed={tocOpen} title={headingCount ? (tocOpen ? '收起文档目录' : '展开文档目录') : '当前文档没有标题'} onClick={toggleToc}><List size={14} />目录</ToolButton>}{mode === 'split' && <ToolButton className={syncScroll ? 'active' : ''} aria-pressed={syncScroll} onClick={toggleSyncScroll}>同步滚动</ToolButton>}<InlineError>{error}</InlineError></div><MarkdownWorkspace content={content} mode={mode} tocOpen={tocOpen} syncScroll={syncScroll} previewComponents={previewComponents} onHeadingCountChange={setHeadingCount} onChange={updateContent} /></>}
    {isHtmlDocument && <><div className="markdown-toolbar document-toolbar"><div className="segmented"><button className={htmlMode === 'source' ? 'active' : ''} onClick={() => setHtmlMode('source')}><FileCode2 size={14} />原文</button><button className={htmlMode === 'preview' ? 'active' : ''} onClick={() => setHtmlMode('preview')}><Eye size={14} />预览</button><button className={htmlMode === 'split' ? 'active' : ''} onClick={() => setHtmlMode('split')}><SplitSquareHorizontal size={14} />分屏</button></div><span className="html-security-note">沙箱预览 · 脚本已禁用</span><InlineError>{error}</InlineError></div><div className={`html-document-workspace mode-${htmlMode}`}>{htmlMode !== 'preview' && <div className="html-document-editor"><Editor height="100%" language="html" value={content} onChange={(value) => updateContent(value ?? '')} theme="vs-dark" options={{ automaticLayout: true, minimap: { enabled: false }, fontSize: 14, fontFamily: 'Cascadia Code, Consolas, monospace', wordWrap: 'off', scrollBeyondLastLine: false }} /></div>}{htmlMode !== 'source' && <iframe className="html-preview-frame" sandbox="" srcDoc={htmlPreviewDocument} title={`${document.title} 预览`} />}</div></>}
    {document.previewKind === 'text' && !isHtmlDocument && <><div className="markdown-toolbar document-toolbar"><span>{document.extension.slice(1).toUpperCase() || 'TEXT'} 文本编辑</span><InlineError>{error}</InlineError></div><div className="document-text-editor"><Editor height="100%" language={documentEditorLanguage(document.extension)} value={content} onChange={(value) => updateContent(value ?? '')} theme="vs-dark" options={{ automaticLayout: true, minimap: { enabled: false }, fontSize: 14, fontFamily: 'Cascadia Code, Consolas, monospace', wordWrap: 'off', scrollBeyondLastLine: false }} /></div></>}
  </div>
}
