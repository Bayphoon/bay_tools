import { FileVideo2, ImagePlus, Plus, Trash2, Upload, X } from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import type { AdminReview, ReviewInput, ReviewItem, ReviewKind } from '../../shared/review'
import { InlineError, PageHeader, ToolButton } from '../components/ui'
import { reviewApi } from '../lib/api'
import './reviewCreator.css'

type DraftItem = ReviewItem & { fileName?: string }

const blankItem = (index: number): DraftItem => ({ id: `ITEM-${String(index).padStart(2, '0')}`, scene: '', text: '', format: '', params: '' })
const customExample = `<!doctype html>
<html lang="zh-CN">
  <body>
    <h1>方案确认</h1>
    <button id="choose-a">选择方案 A</button>
    <script>
      document.querySelector('#choose-a').addEventListener('click', () => {
        window.BayReview.submit({ choice: 'A' })
      })
      // 可读取已有值：window.BayReview.data
    </script>
  </body>
</html>`

function failureMessage(reason: unknown): string { return reason instanceof Error ? reason.message : '创建任务失败' }

function itemFromRecord(record: Record<string, unknown>, index: number): DraftItem {
  const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `ITEM-${String(index + 1).padStart(2, '0')}`
  const scene = typeof record.scene === 'string' ? record.scene.trim() : ''
  const text = typeof record.text === 'string' ? record.text : ''
  const format = typeof record.format === 'string' ? record.format : ''
  const params = typeof record.params === 'string' ? record.params : ''
  const page = typeof record.page === 'string' ? record.page : undefined
  const source = typeof record.source === 'string' ? record.source : undefined
  return { id, scene, text, format, params, page, source }
}

function parseImport(value: string): DraftItem[] {
  const raw = value.trim()
  if (!raw) return []
  if (raw.startsWith('[')) {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) throw new Error('JSON 必须是条目数组')
    return parsed.map((item, index) => {
      if (!item || typeof item !== 'object') throw new Error(`第 ${index + 1} 条不是对象`)
      return itemFromRecord(item as Record<string, unknown>, index)
    })
  }
  const lines = raw.split(/\r?\n/).filter((line) => line.trim())
  const header = lines[0].split('\t').map((part) => part.trim().toLowerCase())
  const headerNames: Record<string, string> = {
    id: 'id', 编号: 'id',
    scene: 'scene', 使用场景: 'scene',
    text: 'text', 当前文案: 'text',
    format: 'format', 建议文案格式: 'format', 建议格式: 'format',
    params: 'params', 参数说明: 'params',
    page: 'page', 页面: 'page',
    source: 'source', 代码位置: 'source',
  }
  const normalizedHeader = header.map((part) => headerNames[part] ?? part)
  const known = ['id', 'scene', 'text', 'format', 'params', 'page', 'source']
  const hasHeader = normalizedHeader.some((part) => known.includes(part))
  const columns = hasHeader ? normalizedHeader : known
  const rows = hasHeader ? lines.slice(1) : lines
  return rows.map((line, index) => {
    const values = line.split('\t')
    const record: Record<string, unknown> = {}
    columns.forEach((column, columnIndex) => { record[column] = values[columnIndex] ?? '' })
    return itemFromRecord(record, index)
  })
}

function MediaPreview({ item, onRemove }: { item: DraftItem; onRemove: () => void }) {
  if (!item.media) return null
  const video = item.media.startsWith('data:video/')
  return <div className="review-creator-media"><span>{video ? <FileVideo2 size={15} /> : <ImagePlus size={15} />}{item.fileName ?? (video ? '视频' : '图片')}</span><ToolButton type="button" onClick={onRemove}><X size={13} />移除</ToolButton></div>
}

function DraftItemEditor({
  item,
  index,
  kind,
  count,
  update,
  remove,
  addMedia,
}: {
  item: DraftItem
  index: number
  kind: ReviewKind
  count: number
  update: (index: number, patch: Partial<DraftItem>) => void
  remove: (index: number) => void
  addMedia: (index: number, event: ChangeEvent<HTMLInputElement>) => void
}) {
  return (
    <div className="review-creator-item">
      <div className="review-creator-item-head">
        <strong>条目 {index + 1}</strong>
        <ToolButton type="button" onClick={() => remove(index)} disabled={count <= 1}>
          <Trash2 size={13} />移除
        </ToolButton>
      </div>
      <div className="review-creator-item-grid">
        <label className="field-label">
          编号
          <input className="field" value={item.id} onChange={(event) => update(index, { id: event.target.value })} />
        </label>
        <label className="field-label">
          使用场景
          <input className="field" value={item.scene} onChange={(event) => update(index, { scene: event.target.value })} placeholder="例如：活动卡片标题" />
        </label>
        <label className="field-label review-creator-wide">
          {kind === 'effect' ? '效果说明' : '当前文案'}
          <input className="field" value={item.text} onChange={(event) => update(index, { text: event.target.value })} placeholder={kind === 'effect' ? '需要确认的效果或不同方案' : '临时中文或写死格式'} />
        </label>
        {kind === 'language' && (
          <>
            <label className="field-label">
              建议文案格式
              <input className="field" value={item.format ?? ''} onChange={(event) => update(index, { format: event.target.value })} placeholder="例如：剩余：{0}" />
            </label>
            <label className="field-label">
              参数说明
              <input className="field" value={item.params ?? ''} onChange={(event) => update(index, { params: event.target.value })} placeholder="例如：{0}=剩余时间" />
            </label>
          </>
        )}
        <label className="field-label">
          所属页面（对策划可见）
          <input className="field" value={item.page ?? ''} onChange={e => update(index, { page: e.target.value })} placeholder="选填" />
        </label>
        <label className="field-label">
          代码位置（仅管理端及导出文件可见）
          <input className="field" value={item.source ?? ''} onChange={e => update(index, { source: e.target.value })} placeholder="选填，用于回填后定位" />
        </label>
      </div>
      {kind === 'effect' && (
        <div className="review-creator-media-actions">
          <label className="tool-button">
            <Upload size={14} />添加图片或视频
            <input className="review-creator-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm" onChange={(event) => addMedia(index, event)} />
          </label>
          <MediaPreview item={item} onRemove={() => update(index, { media: undefined, fileName: undefined })} />
        </div>
      )}
    </div>
  )
}

export function CreateReview({ onCreated }: { onCreated: (review: AdminReview) => void }) {
  const [kind, setKind] = useState<ReviewKind>('language')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [items, setItems] = useState<DraftItem[]>([blankItem(1)])
  const [importText, setImportText] = useState('')
  const [html, setHtml] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const updateItem = (index: number, patch: Partial<DraftItem>) => setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))
  const addItem = () => setItems(current => {
    let next = current.length + 1
    while (current.some(row => row.id === blankItem(next).id)) next++
    return [...current, blankItem(next)]
  })
  const removeItem = (index: number) => setItems((current) => current.length <= 1 ? current : current.filter((_, itemIndex) => itemIndex !== index))
  const importItems = () => {
    try {
      const next = parseImport(importText)
      if (!next.length) throw new Error('没有识别到可导入的条目')
      setItems(next); setImportText(''); setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : '批量导入失败') }
  }
  const addMedia = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'].includes(file.type)) { setError('只支持 PNG、JPG、WebP、GIF、MP4 或 WebM'); return }
    if (file.size > 16 * 1024 * 1024) { setError('单个媒体文件不能超过 16 MiB'); return }
    const reader = new FileReader()
    reader.onload = () => updateItem(index, { media: String(reader.result), fileName: file.name })
    reader.onerror = () => setError(`读取 ${file.name} 失败`)
    reader.readAsDataURL(file)
  }
  const addHtmlFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (file.size > 8 * 1024 * 1024) { setError('HTML 文件不能超过 8 MiB'); return }
    const reader = new FileReader()
    reader.onload = () => { setHtml(String(reader.result)); setError('') }
    reader.onerror = () => setError(`读取 ${file.name} 失败`)
    reader.readAsText(file)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('')
    if (!title.trim()) { setError('请填写任务标题'); return }
    if (kind !== 'custom') {
      if (kind === 'language' && items.some(item => !item.text.trim())) { setError('请填写所有当前文案'); return }
      if (new Set(items.map(item => item.id.trim())).size !== items.length) { setError('条目编号不能重复'); return }
      if (!items.length || items.some((item) => !item.scene.trim())) { setError('每条任务都需要填写使用场景'); return }
      if (items.some((item) => !item.id.trim() || !/^[\p{L}\p{N}._-]+$/u.test(item.id.trim()))) { setError('编号只能包含字母、数字、中文、点、下划线或短横线'); return }
      if (items.some((item) => item.text.length > 4000 || (item.format?.length ?? 0) > 4000)) { setError('文案和建议格式最多 4000 字符'); return }
    } else if (!html.trim()) { setError('请粘贴或上传 HTML 页面'); return }
    setBusy(true)
    try {
      const input: ReviewInput = {
        title: title.trim(),
        description: description.trim(),
        kind,
        items: kind === 'custom' ? [] : items.map(({ fileName: _fileName, media, format: _format, params: _params, ...item }) => ({
          ...item,
          ...(kind === 'language' ? { format: _format, params: _params } : {}),
          ...(kind === 'effect' && media ? { media } : {}),
        })),
        html: kind === 'custom' ? html : undefined,
      }
      if (new Blob([JSON.stringify(input)]).size > 32 * 1024 * 1024) throw new Error('整份任务超过 32 MiB，请压缩素材或分成多个任务')
      onCreated(await reviewApi.create(input))
    } catch (reason) { setError(failureMessage(reason)) } finally { setBusy(false) }
  }

  return (
    <form className="review-creator" onSubmit={(event) => void submit(event)}>
      <PageHeader title="新建协作确认" description="创建一个独立任务，策划只能看到你放入的内容。" />
      <section className="review-panel review-creator-panel">
        <div className="review-creator-grid">
          <label className="field-label">
            任务类型
            <select className="select" value={kind} onChange={(event) => setKind(event.target.value as ReviewKind)}>
              <option value="language">多语言回填</option>
              <option value="effect">效果确认</option>
              <option value="custom">自定义 HTML</option>
            </select>
          </label>
          <label className="field-label">
            任务标题
            <input className="field" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：赛季日历多语言回填" />
          </label>
          <label className="field-label review-creator-wide">
            说明
            <textarea className="field review-creator-description" maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="告诉策划需要确认什么，参数和占位符如何填写。" />
          </label>
        </div>
      </section>
      {kind === 'custom' ? (
        <section className="review-panel review-creator-panel">
          <div className="section-heading">
            <div>
              <h2>自定义 HTML</h2>
              <p className="review-muted">只导入你信任的、资源已内嵌的 HTML。文件原文会发送给策划，请勿放入密钥或本机路径。</p>
            </div>
            <label className="tool-button">
              <Upload size={14} />上传 HTML
              <input className="review-creator-file" type="file" accept=".html,.htm,text/html" onChange={addHtmlFile} />
            </label>
          </div>
          <textarea className="field review-creator-code" value={html} onChange={(event) => setHtml(event.target.value)} placeholder="粘贴完整 HTML 源码" spellCheck={false} />
          <div className="review-creator-example">
            <strong>接口示例</strong>
            <span>策划页面可调用</span>
            <code>window.BayReview.submit({`{ choice: 'A' }`})</code>
            <span>读取已有回复</span>
            <code>window.BayReview.data</code>
            <ToolButton type="button" onClick={() => setHtml(customExample)}>载入示例</ToolButton>
          </div>
        </section>
      ) : (
        <section className="review-panel review-creator-panel">
          <div className="section-heading">
            <div>
              <h2>{kind === 'effect' ? '效果条目' : '多语言条目'}</h2>
              <p className="review-muted">{kind === 'effect' ? '可为每一项添加单独的图片或视频，单个文件不超过 16 MiB。' : '最终文案将预填建议格式。未指定时，沿用去掉 @@ 的原文。'}</p>
            </div>
            <ToolButton type="button" onClick={addItem}><Plus size={14} />添加条目</ToolButton>
          </div>
          <div className="review-creator-items">
            {items.map((item, index) => <DraftItemEditor key={index} item={item} index={index} kind={kind} count={items.length} update={updateItem} remove={removeItem} addMedia={addMedia} />)}
          </div>
          <details className="review-creator-import">
            <summary>批量粘贴 TSV 或 JSON</summary>
            <p className="review-muted">TSV 列名支持：编号、页面、使用场景、当前文案、建议文案格式、参数说明、代码位置。JSON 数组可包含 id、page、scene、text、format、params、source。</p>
            <textarea className="field review-creator-import-area" value={importText} onChange={(event) => setImportText(event.target.value)} placeholder={'编号\t页面\t使用场景\t当前文案\t建议文案格式\t参数说明\t代码位置\nCALENDAR-01\t赛季日历\t活动标题\t@@活动\t活动\t\tSeasonCalendar.lua'} spellCheck={false} />
            <ToolButton type="button" onClick={importItems}>导入并替换当前条目</ToolButton>
          </details>
        </section>
      )}
      <InlineError>{error}</InlineError>
      <div className="review-creator-actions"><ToolButton type="submit" className="primary" disabled={busy}>{busy ? '创建中…' : '创建任务'}</ToolButton></div>
    </form>
  )
}
