import { thumbnailCrop } from '../shared/reviewThumbnail.js'

/** Shared language screenshots are embedded once per image. Highlight coordinates are relative to it. */
export const screenshotStyles = String.raw`
.sheet .screenshot{text-align:center;color:var(--sub)}
.sheet .view-shot{position:relative;display:block;overflow:hidden;width:100%;max-width:154px;aspect-ratio:5/3;
  min-height:0;padding:0;margin:auto;background:var(--head);border:0;border-radius:7px;cursor:zoom-in}
.sheet .view-shot:after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 0 0 1px #162c4326}
.sheet .view-shot:hover:after{box-shadow:inset 0 0 0 2px var(--accent)}
.sheet .shot-crop{display:block;position:absolute;inset:0 auto auto 0;width:100%;height:100%}
.sheet .shot-crop img{display:block;width:100%;height:100%;max-width:none}
.sheet .thumb-mark{position:absolute;pointer-events:none;border:1.5px solid #ff3030;border-radius:2px;box-shadow:0 0 0 1px #fff,0 1px 4px #25000099}
.sheet .has-shots thead .number{width:8%;white-space:nowrap}
.sheet .has-shots th.scene{width:12%}
.sheet .has-shots th.screenshot{width:12%}
.sheet .has-shots th.original{width:9%}
.sheet .has-shots th.state{width:15%}
.sheet .has-shots th.key,.sheet .has-shots th.text{width:12%}
.sheet .has-shots th.params,.sheet .has-shots th.note{width:10%}
@container editor (max-width:1150px){
  .sheet .has-shots thead .number{width:8.5%}
  .sheet .has-shots th.scene{width:10.5%}
  .sheet .has-shots th.screenshot{width:13%}
  .sheet .has-shots th.state{width:16%}
  .sheet .has-shots th.key,.sheet .has-shots th.text{width:11%}
  .sheet .has-shots th.params,.sheet .has-shots th.note{width:10.5%}
}
@container editor (max-width:810px){
  .sheet .has-shots td.screenshot{grid-column:3;grid-row:2;align-self:center}
  .sheet .has-shots td.original{grid-column:4;grid-row:2}
  .sheet .has-shots td.scene,.sheet .has-shots td.original{align-self:center}
}
@container editor (max-width:630px){
  .sheet .has-shots td.scene{grid-column:1;grid-row:2}
  .sheet .has-shots td.screenshot{grid-column:2;grid-row:2/4}
  .sheet .has-shots td.original{grid-column:1;grid-row:3}
  .sheet .has-shots td.state{grid-row:4}
}
#shot-viewer{width:min(1060px,96vw);max-width:none;height:min(1040px,93dvh);max-height:none;
  padding:0;overflow:hidden;border:1px solid var(--line);background:var(--card);color:var(--ink);
  border-radius:15px;box-shadow:0 24px 80px #0005}
#shot-viewer[open]{display:grid;grid-template-rows:auto minmax(0,1fr)}
#shot-viewer::backdrop{background:#07141dd1}
#shot-viewer .shot-top{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line)}
#shot-viewer .shot-caption{flex:1}
#shot-viewer .shot-caption small{display:block;color:var(--accent);font-weight:600}
#shot-viewer .shot-caption h2{font-size:17px;white-space:pre-wrap;max-height:12dvh;overflow:auto}
#shot-viewer .shot-top button{flex:none;height:36px;min-height:0;font-size:13px;padding:0 12px}
#shot-viewer .shot-top .shot-close{font-size:24px;width:36px;padding:0;line-height:1}
#shot-viewer .shot-body{display:grid;grid-template-columns:minmax(0,1fr) 230px;min-height:0}
#shot-viewer .shot-stage{background:#10181f;overflow:auto;display:flex;overscroll-behavior:contain;padding:12px}
#shot-viewer .shot-frame{position:relative;display:block;margin:auto;flex:none;padding:0;border:0;
  border-radius:3px;overflow:hidden;background:none;cursor:zoom-in;min-height:0}
#shot-viewer .shot-frame.zoomed{cursor:zoom-out}
#shot-viewer .shot-image{display:block;height:auto;max-width:none}
#shot-viewer .shot-mark{position:absolute;pointer-events:none;border:2px solid #ff3232;border-radius:3px;
  box-shadow:0 0 0 1px #fff,0 1px 5px #25000099,0 0 0 9999px #0002}
#shot-viewer .shot-error{margin:auto;color:#fff}
#shot-viewer .shot-aside{display:flex;flex-direction:column;gap:10px;min-height:0;padding:14px;background:var(--bg)}
#shot-viewer .shot-picker{display:flex;flex-direction:column;overflow:auto;gap:7px;overscroll-behavior:contain}
#shot-viewer .shot-picker button{flex:none;display:grid;text-align:left;font-size:13px;gap:2px;padding:9px 12px}
#shot-viewer .shot-picker button:before{content:none}
#shot-viewer .shot-picker button[aria-pressed=true] small{color:var(--accent)}
#shot-viewer .shot-picker span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
@media(max-width:700px){
  #shot-viewer{height:96dvh;border-radius:10px}
  #shot-viewer .shot-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
  #shot-viewer .shot-top{gap:6px;padding:9px}
  #shot-viewer .shot-caption h2{font-size:15px}
  #shot-viewer .shot-aside{padding:8px}
  #shot-viewer .shot-aside>small{display:none}
  #shot-viewer .shot-picker{flex-direction:row}
  #shot-viewer .shot-picker button{max-width:145px;padding:5px 10px}
  #shot-viewer .shot-picker span{display:block;white-space:nowrap;text-overflow:ellipsis}
}
`

export const screenshotScript = String.raw`
  const thumbnailCrop = ${thumbnailCrop.toString()}

  function screenshotPreviews() {
    const items = new Map(task.items.map(item => [item.id,item]))
    const pictures = new Map()
    for (const shot of task.screenshots || []) {
      if (!shot.image?.startsWith('data:image/png;base64,')) continue
      for (const mark of shot.marks) {
        if (items.has(mark.id)) pictures.set(mark.id,{shot,mark})
      }
    }
    if (!pictures.size) return null
    let viewer
    return item => {
      const entry = pictures.get(item.id)
      if (!entry) return '—'
      const {shot,mark} = entry
      const show = element('button','view-shot')
      show.type = 'button'
      show.dataset.id = item.id
      show.title = '点击查看完整截图'
      show.setAttribute('aria-label',item.id + ' 查看截图')
      show.setAttribute('aria-haspopup','dialog')
      const layer = element('span','shot-crop')
      const image = element('img')
      image.alt = item.scene + ' 游戏截图'
      image.loading = 'lazy'
      image.decoding = 'async'
      const box = element('span','thumb-mark')
      image.draggable = false
      layer.style.opacity = '0'
      layer.append(image,box)
      show.append(layer)
      image.onload = () => {
        const crop = thumbnailCrop(mark,image.naturalWidth,image.naturalHeight)
        layer.style.left = -100 * crop.x / crop.width + '%'
        layer.style.top = -100 * crop.y / crop.height + '%'
        layer.style.width = 100 / crop.width + '%'
        layer.style.height = 100 / crop.height + '%'
        positionMark(box,mark)
        layer.style.opacity = ''
      }
      image.onerror = () => show.replaceWith(element('small','','图片加载失败'))
      image.src = shot.image
      show.onclick = () => {
        viewer ??= createScreenshotViewer(items)
        viewer(shot,item.id)
      }
      return show
    }
  }

  function positionMark(box,mark) {
    box.dataset.id = mark.id
    for (const [name,value] of [['left',mark.x],['top',mark.y],['width',mark.width],['height',mark.height]]) {
      box.style[name] = (100 * value) + '%'
    }
  }

  function createScreenshotViewer(items) {
    const dialog = element('dialog')
    dialog.id = 'shot-viewer'
    dialog.setAttribute('aria-labelledby','shot-title')
    const top = element('div','shot-top')
    const caption = element('div','shot-caption')
    caption.setAttribute('aria-live','polite')
    const label = element('small')
    const title = element('h2')
    title.id = 'shot-title'
    caption.append(label,title)
    const zoom = element('button','shot-zoom','放大')
    const close = element('button','shot-close','×')
    close.setAttribute('aria-label','关闭截图')
    close.autofocus = true
    top.append(caption,zoom,close)
    const body = element('div','shot-body')
    const stage = element('div','shot-stage')
    const frame = element('button','shot-frame')
    const image = element('img','shot-image')
    image.draggable = false
    const box = element('span','shot-mark')
    box.setAttribute('aria-hidden','true')
    const error = element('p','shot-error','截图加载失败，请刷新页面重试。')
    frame.append(image,box)
    stage.append(frame,error)
    const aside = element('div','shot-aside')
    const picker = element('div','shot-picker')
    picker.setAttribute('role','group')
    picker.setAttribute('aria-label','切换截图中的文案')
    aside.append(element('small','','同一画面中的文案'),picker)
    body.append(stage,aside)
    dialog.append(top,body)
    document.body.append(dialog)

    let current, active, enlarged = false
    function fit() {
      if (!dialog.open || !image.naturalWidth || !stage.clientWidth || !active) return
      const width = Math.max(1,stage.clientWidth - 24)
      const height = Math.max(1,stage.clientHeight - 24)
      const scale = Math.min(width / image.naturalWidth,height / image.naturalHeight)
      image.style.width = Math.floor(image.naturalWidth * (enlarged ? Math.max(1,scale * 2) : scale)) + 'px'
      // Center the selected text inside this viewport without moving either editor pane.
      stage.scrollLeft = image.offsetWidth * (active.x + active.width / 2) - width / 2
      stage.scrollTop = image.offsetHeight * (active.y + active.height / 2) - height / 2
    }
    function setZoom(value) {
      enlarged = value
      frame.classList.toggle('zoomed',value)
      zoom.textContent = value ? '适应窗口' : '放大'
      frame.setAttribute('aria-label',zoom.textContent + '截图')
      fit()
    }
    function select(mark) {
      active = mark
      const item = items.get(mark.id)
      label.textContent = [item.id,item.page,item.scene].filter(Boolean).join(' · ')
      title.textContent = item.text.replace(/^@@/,'')
      image.alt = item.scene + ' · 游戏截图'
      positionMark(box,mark)
      for (const button of picker.children) {
        button.setAttribute('aria-pressed',String(button.dataset.id === item.id))
      }
      fit()
    }
    image.onload = () => { frame.hidden = false; error.hidden = true; zoom.disabled = false; fit() }
    image.onerror = () => { frame.hidden = true; error.hidden = false; zoom.disabled = true }
    if (window.ResizeObserver) new ResizeObserver(fit).observe(stage)
    else window.addEventListener('resize',fit)
    zoom.onclick = frame.onclick = () => setZoom(!enlarged)
    close.onclick = () => dialog.close()
    dialog.onclick = event => { if (event.target === dialog) dialog.close() }
    // Native modal dialogs handle escape, trapping focus and returning it to the row.
    return (shot,id) => {
      if (current !== shot) {
        current = shot
        frame.hidden = error.hidden = true
        zoom.disabled = true
        image.src = shot.image
        picker.replaceChildren()
        for (const mark of shot.marks) {
          const item = items.get(mark.id)
          if (!item) continue
          const button = element('button')
          button.dataset.id = item.id
          button.title = item.scene
          button.append(element('small','',item.id),element('span','',item.text.replace(/^@@/,'')))
          button.onclick = () => select(mark)
          picker.append(button)
        }
      }
      select(shot.marks.find(mark => mark.id === id))
      dialog.showModal()
      setZoom(false)
      picker.querySelector('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest',inline:'nearest'})
    }
  }
`
