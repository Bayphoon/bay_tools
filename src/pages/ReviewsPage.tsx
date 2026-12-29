import { Copy, Download, ExternalLink, FileCode2, Image as ImageIcon, Lock, Plus, RefreshCw, Share2, Smartphone, Square, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { languageAnswerStatus, languageResolutionOf, type AdminReview, type ReviewItem, type ReviewList, type ReviewMark } from '../../shared/review'
import { thumbnailCrop } from '../../shared/reviewThumbnail'
import { InlineError, PageHeader, Spinner, ToolButton } from '../components/ui'
import { reviewApi } from '../lib/api'
import { copyFilePath, showAppNotice } from '../lib/clipboard'
import { confirmAction } from '../lib/confirmation'
import { CreateReview } from './ReviewCreator'
import '../reviews.css'

const kinds = { language: '多语言回填', effect: '效果确认', custom: '自定义 HTML' }
const message = (e: unknown) => e instanceof Error ? e.message : '操作失败，请重试'
const when = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })
const languageLabels = { all: '全部', todo: '待填写', filled: '已填 key', hide: '不显示', pending: '待定' }
type ResultFilter = keyof typeof languageLabels

type DetailProps = { review: AdminReview, onUpdated: (value: AdminReview) => void }

function SharePanel({ review, list, onUpdated }: DetailProps & { list: ReviewList }) {
  const [address, setAddress] = useState('')
  const [hours, setHours] = useState('168')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const link = list.bind ? review.link : null
  const selected = list.bind ?? address
  async function mutate(action: () => Promise<AdminReview>) {
    setBusy(true)
    setError('')
    try { onUpdated(await action()) }
    catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }

  return <section className="review-panel review-share-panel">
    <div className="section-heading">
      <h2>内网分享</h2>
      <span className={link ? 'status-badge review-status-live' : 'status-badge'}>{link ? '分享中' : '未分享'}</span>
    </div>
    {link ? <>
      <div className="review-link-row">
        <code title={link}>{link}</code>
        <ToolButton onClick={() => void copyFilePath(async () => link, '完整分享链接')}><Copy size={14} />复制链接</ToolButton>
        <a className="tool-button" href={link} target="_blank" rel="noreferrer"><ExternalLink size={14} />预览</a>
      </div>
      <p>{review.expiresAt && when(review.expiresAt)} 到期 · 停止后旧链接失效</p>
    </> : <form className="review-share-form" onSubmit={event => {
      event.preventDefault()
      void mutate(() => reviewApi.share(review.id, selected, Number(hours)))
    }}>
      <label className="field-label">内网地址
        <select className="select" required value={selected} disabled={!!list.bind} onChange={e => setAddress(e.target.value)}>
          <option value="">选择网卡</option>
          {list.addresses.map(ip => <option key={ip}>{ip}</option>)}
        </select>
      </label>
      <label className="field-label">有效期
        <select className="select" value={hours} onChange={e => setHours(e.target.value)}>
          <option value="8">8 小时</option><option value="24">1 天</option><option value="72">3 天</option>
          <option value="168">7 天</option><option value="720">30 天</option>
        </select>
      </label>
      <ToolButton className="primary" type="submit" disabled={busy || !selected}><Share2 size={14} />生成链接</ToolButton>
    </form>}
    <p>限同一子网，HTTP 未加密。持完整链接者可查看本任务及当前回复{review.readOnly ? '。' : '，也可修改回复。'}{review.kind === 'language' ? '持链接者还可同步和搜索简体中文缓存，包括本任务以外的词条。' : ''}</p>
    <div className="review-share-actions">
      {review.expiresAt && <ToolButton disabled={busy} onClick={() => void mutate(() => reviewApi.stop(review.id))}><Square size={13} />停止分享</ToolButton>}
      <ToolButton disabled={busy} onClick={() => void mutate(() => reviewApi.lock(review.id, !review.readOnly))}>
        <Lock size={13} />{review.readOnly ? '解除只读' : '锁定只读'}
      </ToolButton>
    </div>
    <InlineError>{error}</InlineError>
  </section>
}

function VersionEditor({ review, onUpdated, close }: DetailProps & { close: () => void }) {
  const [title, setTitle] = useState(review.title)
  const [description, setDescription] = useState(review.description)
  const [body, setBody] = useState(() => review.kind === 'custom' ? review.html ?? ''
    : JSON.stringify(review.items.map(item => ({ ...item, media: undefined })), null, 2))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save() {
    setBusy(true)
    setError('')
    try {
      const rows: ReviewItem[] = review.kind === 'custom' ? [] : JSON.parse(body)
      if (!Array.isArray(rows)) throw new Error('提交内容需要是条目数组')
      const items = rows.map(row => ({ ...row, media: row.media ?? review.items.find(i => i.id === row.id)?.media }))
      if (!await confirmAction('新版本将沿用原有分享链接和读写权限。当前回复将进入历史记录，新版本需重新填写。', { confirmLabel: '保存新版本' })) return
      onUpdated(await reviewApi.update(review.id, { title, description, kind: review.kind, items, html: review.kind === 'custom' ? body : undefined }))
      close()
      showAppNotice({ message: '新版本已保存', kind: 'success' })
    } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  return <section className="review-panel">
    <div className="section-heading">
      <h2>更新页面内容</h2>
      <ToolButton onClick={close}><X size={14} />取消</ToolButton>
    </div>
    <label className="field-label">标题<input className="field" value={title} onChange={e => setTitle(e.target.value)} /></label>
    <label className="field-label">说明<textarea className="field review-textarea" value={description} onChange={e => setDescription(e.target.value)} /></label>
    <label className="field-label">{review.kind === 'custom' ? 'HTML 源码' : review.kind === 'language' ? '条目 JSON · 游戏截图需按版本重新关联' : '条目 JSON · 相同编号将沿用原有素材'}
      <textarea className="field review-code-area" value={body} onChange={e => setBody(e.target.value)} spellCheck={false} />
    </label>
    <InlineError>{error}</InlineError>
    <div className="review-form-actions"><ToolButton className="primary" disabled={busy} onClick={() => void save()}>保存为新版本</ToolButton></div>
  </section>
}

type Capture = { image: string; mark: ReviewMark }

function CaptureMark({ mark }: { mark: ReviewMark }) {
  return <span className="review-capture-mark" aria-hidden="true" style={{
    left: mark.x * 100 + '%', top: mark.y * 100 + '%', width: mark.width * 100 + '%', height: mark.height * 100 + '%',
  }} />
}

function CaptureThumbnail({ capture, open }: { capture: Capture, open: () => void }) {
  const { image, mark } = capture
  const [size, setSize] = useState<{ width: number, height: number }>()
  const crop = size && thumbnailCrop(mark, size.width, size.height)
  return <button type="button" className="review-capture-open" aria-label={mark.id + ' 查看截图'} onClick={open}>
    <span className="review-capture-preview" style={crop ? {
      left: -100 * crop.x / crop.width + '%', top: -100 * crop.y / crop.height + '%',
      width: 100 / crop.width + '%', height: 100 / crop.height + '%',
    } : { visibility: 'hidden' }}>
      <img src={image} alt="" decoding="async" onLoad={({ currentTarget }) => {
        setSize({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })
      }} />
      <CaptureMark mark={mark} />
    </span>
  </button>
}

function CaptureDialog({ item, capture, dismiss }: { item: ReviewItem, capture: Capture, dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [original, setOriginal] = useState(false)
  const { image, mark } = capture
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])
  function centerMark() {
    const area = viewport.current
    if (!area || !original) return
    area.scrollLeft = (mark.x + mark.width / 2) * area.scrollWidth - area.clientWidth / 2
    area.scrollTop = (mark.y + mark.height / 2) * area.scrollHeight - area.clientHeight / 2
  }
  useLayoutEffect(centerMark, [original, mark.x, mark.y, mark.width, mark.height])
  const zoomLabel = original ? '适应窗口' : '查看原图'
  return <dialog ref={dialog} className="review-capture-dialog" aria-labelledby="review-capture-title" onClose={dismiss}
    onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}>
    <div className="review-capture-heading">
      <div>
        <h2 id="review-capture-title">{item.id} · {item.scene}</h2>
        <p>{item.text.replace(/^@@/, '')}</p>
      </div>
      <ToolButton onClick={() => setOriginal(!original)}>{zoomLabel}</ToolButton>
      <ToolButton aria-label="关闭截图" onClick={() => dialog.current?.close()}><X size={15} /></ToolButton>
    </div>
    <div className="review-capture-viewport" ref={viewport}>
      <button type="button" className={'review-capture-frame' + (original ? ' original' : '')}
        title={zoomLabel} onClick={() => setOriginal(!original)}>
        <img src={image} alt={item.scene + ' 游戏截图'} onLoad={centerMark} />
        <CaptureMark mark={mark} />
      </button>
    </div>
  </dialog>
}

function Results({ review }: { review: AdminReview }) {
  const [preview, setPreview] = useState<string>()
  const captures = new Map<string, Capture>()
  if (review.kind === 'language') {
    for (const { image, marks } of review.screenshots ?? []) {
      for (const mark of marks) captures.set(mark.id, { image, mark })
    }
  }
  const showCaptures = captures.size > 0
  const selected = review.items.find(item => item.id === preview)
  const active = selected && captures.get(selected.id)
  const [filter, setFilter] = useState<ResultFilter>('all')
  const counts = { all: review.total, todo: 0, filled: 0, hide: 0, pending: 0 }
  const visibleItems = review.kind === 'language' ? review.items.filter(item => {
    const status = languageAnswerStatus(review.answers[item.id])
    counts[status]++
    return filter === 'all' || status === filter
  }) : review.items
  return <section className="review-panel review-items-panel">
    <div className="section-heading">
      <div>
        <h2>回填结果</h2>
        {review.kind === 'language' && <p>按正式 key 精确核对中文缓存 · {review.cacheTime ? when(review.cacheTime) : '尚未同步'}</p>}
      </div>
      {review.kind === 'language' && <span className="review-capture-count" title="已关联游戏截图的条目数">
        <ImageIcon size={14} />截图 {captures.size}/{review.total}
      </span>}
      <span className="status-badge">{review.submitted ? '已提交' : '草稿'}</span>
    </div>
    {review.kind === 'language' && <div className="review-result-filters" role="group" aria-label="回填状态筛选">
      {(Object.keys(languageLabels) as ResultFilter[]).map(value =>
        <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}
          className={'review-result-filter' + (filter === value ? ' active' : '')}>
          {languageLabels[value]} {counts[value]}
        </button>)}
    </div>}
    {review.kind === 'custom'
      ? <pre>{JSON.stringify(review.answers.custom?.data ?? {}, null, 2)}</pre>
      : <div className={'review-items-table' + (showCaptures ? ' has-captures' : '')}>
        <div className="review-item-head">
          <span>编号 / 场景</span>{showCaptures && <span>截图</span>}
          <span>当前内容</span><span>策划回填</span><span>{review.kind === 'language' ? '核对结果' : '意见'}</span>
        </div>
        {!visibleItems.length && <p>暂无符合筛选条件的条目</p>}
        {visibleItems.map(item => {
          const capture = captures.get(item.id)
          const answer = review.answers[item.id]
          const resolution = languageResolutionOf(answer)
          const status = languageAnswerStatus(answer)
          return <div className="review-item-row" key={item.id}>
            <div><strong>{item.id}</strong><span>{item.scene}</span>{item.page && <small>{item.page}</small>}
              {item.source && <details><summary>代码位置</summary>{item.source}</details>}
            </div>
            {showCaptures && <div>{capture
              ? <CaptureThumbnail capture={capture} open={() => setPreview(item.id)} />
              : <span>—</span>}</div>}
            <div><p>{item.text}</p>
              {item.format && item.format !== item.text.replace(/^@@/, '') && <small>建议格式　{item.format}</small>}
              {item.params && <small>{item.params}</small>}
              {item.media?.startsWith('data:image/') && <img src={item.media} alt={item.scene} />}
              {item.media?.startsWith('data:video/') && <video src={item.media} controls preload="metadata" />}
            </div>
            <div>
              {review.kind === 'language' && <span className={'review-resolution ' + status}>{languageLabels[status]}</span>}
              {resolution === 'key' && answer?.key && <code>{answer.key}</code>}
              {resolution === 'key' && answer?.text && <p>{answer.text}</p>}
              {answer?.params && <small>{answer.params}</small>}
              {answer?.decision && <span className={'review-decision ' + answer.decision}>{answer.decision === 'pass' ? '通过' : '需修改'}</span>}
              {review.kind === 'language' && answer?.comment && <small>{answer.comment}</small>}
              {review.kind === 'effect' && !answer?.decision && <small>待确认</small>}
            </div>
            <div className="review-check">{(review.kind === 'language' ? review.checks[item.id] : answer?.comment) || '—'}</div>
          </div>
        })}
      </div>}
    {active && selected && <CaptureDialog item={selected} capture={active} dismiss={() => setPreview(undefined)} />}
  </section>
}

function ReviewDetail({ review, list, onUpdated }: DetailProps & { list: ReviewList }) {
  const [editing, setEditing] = useState(false)
  const base = '/api/reviews/' + review.id + '/export.'
  return <>
    <PageHeader title={review.title} description={kinds[review.kind] + ' · v' + review.version + ' · 修订 ' + review.revision}
      actions={<>
        {review.kind === 'language' && <Link className="tool-button" to={'/android?review=' + encodeURIComponent(review.id)}>
          <Smartphone size={14} />安卓采集
        </Link>}
        <ToolButton onClick={() => setEditing(!editing)}><FileCode2 size={14} />更新内容</ToolButton>
        <a className="tool-button" href={base + 'json'} download><Download size={14} />JSON</a>
        <a className="tool-button" href={base + 'xlsx'} download><Download size={14} />Excel</a>
      </>} />
    {editing && <VersionEditor review={review} onUpdated={onUpdated} close={() => setEditing(false)} />}
    <div className="review-detail-grid">
      <section className="review-panel">
        <div className="review-overview-top">
          <div><h2>{review.submitted ? '策划已提交' : review.completed ? '正在填写' : '等待填写'}</h2><p>{review.description}</p></div>
          <div className="review-progress">
            <strong>{review.completed} / {review.total}</strong><span>已处理</span>
            <div><i style={{ width: (100 * review.completed / review.total) + '%' }} /></div>
          </div>
        </div>
        <div className="review-meta">{review.kind !== 'language' && review.author && <span>填写人　{review.author}</span>}
          <span>{when(review.updatedAt)} 更新</span><span>{review.readOnly ? '只读' : '可编辑'}</span>
        </div>
      </section>
      <SharePanel review={review} list={list} onUpdated={onUpdated} />
    </div>
    <Results key={review.version} review={review} />
    <section className="review-panel">
      <h2>修改历史</h2>
      <p>连续草稿合并展示，保留近期提交和版本切换记录。</p>
      <div className="review-history">
        {review.history.map(entry => <details key={entry.revision}>
          <summary>v{entry.version} · 修订 {entry.revision}　{review.kind !== 'language' && (entry.author || '未填写姓名') + '　'}{when(entry.updatedAt)}　{entry.submitted ? '已提交' : '草稿'}</summary>
          <pre>{JSON.stringify(entry.answers, null, 2)}</pre>
        </details>)}
        {!review.history.length && <span className="review-muted">暂无历史记录</span>}
      </div>
    </section>
  </>
}

export function ReviewsPage() {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()
  const [list, setList] = useState<ReviewList>()
  const [review, setReview] = useState<AdminReview>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const epoch = useRef(0)
  const selected = id && id !== 'new' ? id : null
  useEffect(() => {
    const generation = ++epoch.current
    let stopped = false
    let timer: number
    const current = () => !stopped && generation === epoch.current
    async function load(force: boolean) {
      try {
        const next = await reviewApi.list()
        if (!current()) return
        setList(next)
        if (!id) {
          navigate('/reviews/' + (next.tasks[0]?.id ?? 'new'), { replace: true })
          return
        }
        const summary = next.tasks.find(s => s.id === selected)
        if (selected && (force || summary?.updatedAt !== review?.updatedAt || summary?.revision !== review?.revision || summary?.link !== review?.link)) {
          const detail = await reviewApi.get(selected)
          if (!current()) return
          setReview(detail)
        }
        setError('')
      } catch (e) {
        if (current()) setError(message(e))
      } finally {
        if (current()) timer = window.setTimeout(() => void load(false), 5000)
      }
    }
    void load(true)
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [id, refresh, review?.revision, review?.updatedAt, review?.link])
  function updated(value: AdminReview) {
    if (value.id !== selected) return
    setReview(value)
    setRefresh(n => n + 1)
  }
  return <div className="reviews-page"><div className="reviews-layout">
    <aside className="reviews-index">
      <div className="reviews-index-heading">
        <div><span className="eyebrow">BAY REVIEW</span><h1>协作确认</h1></div>
        <ToolButton className="primary" onClick={() => navigate('/reviews/new')}><Plus size={15} />新建</ToolButton>
      </div>
      <ToolButton className="review-refresh" onClick={() => setRefresh(n => n + 1)}><RefreshCw size={13} />刷新任务与校验</ToolButton>
      <div className="review-list">
        {list?.tasks.map(item => <button type="button" key={item.id} className={'review-list-item' + (selected === item.id ? ' active' : '')}
          onClick={() => navigate('/reviews/' + item.id)}>
          <strong>{item.title}</strong><span>{kinds[item.kind]} · {item.completed}/{item.total}</span>
          <small>{item.link ? '分享中' : '未分享'} · {item.submitted ? '已提交' : '待提交'}</small>
        </button>)}
      </div>
    </aside>
    <div className="reviews-main">
      <InlineError>{error || list?.warning}</InlineError>
      {id === 'new'
        ? <CreateReview onCreated={value => navigate('/reviews/' + value.id)} />
        : list && review?.id === selected && review
          ? <ReviewDetail key={review.id} review={review} list={list} onUpdated={updated} />
          : !error && <Spinner label="正在加载协作任务" />}
    </div>
  </div></div>
}
