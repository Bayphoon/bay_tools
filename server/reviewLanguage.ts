/** Embedded into the shared page. All lookups use the active task's limited endpoint. */
export const languageEditor = String.raw`
  function splitView(main,tools) {
    const tabs = element('nav','pane-tabs')
    tabs.setAttribute('aria-label','工作区域')
    const workspace = element('div','review-workspace')
    const left = element('section')
    left.id = 'sheet-pane'
    left.setAttribute('aria-label','回填列表')
    left.append(tools,list)
    const splitter = element('div')
    splitter.id = 'splitter'
    splitter.tabIndex = 0
    splitter.title = '左右拖动调整宽度，双击恢复默认比例'
    splitter.setAttribute('role','separator')
    splitter.setAttribute('aria-orientation','vertical')
    splitter.setAttribute('aria-label','调整回填列表和多语言查询的宽度')
    splitter.setAttribute('aria-controls','sheet-pane lookup')
    workspace.append(left,splitter)
    main.append(tabs,workspace)
    for (const [id,text] of [['sheet-pane','回填列表'],['lookup','多语言查询']]) {
      const tab = element('button','',text)
      tab.setAttribute('aria-controls',id)
      tab.onclick = () => activate(id)
      tabs.append(tab)
    }
    function activate(id) {
      workspace.dataset.active = id
      for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.getAttribute('aria-controls') === id))
    }
    activate('sheet-pane')

    const key = 'bay-review:split:' + location.pathname
    const defaultRatio = .70
    let ratio = defaultRatio, drag = null
    try {
      const value = Number(localStorage.getItem(key))
      if (value > 0 && value < 1) ratio = value
    } catch { /* Let the divider work even when storage is disabled. */ }

    function resize(requested) {
      const width = workspace.clientWidth - splitter.offsetWidth
      if (width <= 0 || !splitter.offsetWidth) return
      const min = 380, max = width - 310
      const size = Math.round(Math.min(max,Math.max(min,(requested ?? ratio) * width)))
      workspace.style.setProperty('--sheet-size',size + 'px')
      splitter.setAttribute('aria-valuemin',String(Math.round(100 * min / width)))
      splitter.setAttribute('aria-valuemax',String(Math.round(100 * max / width)))
      splitter.setAttribute('aria-valuenow',String(Math.round(100 * size / width)))
      if (requested !== undefined) ratio = size / width
    }
    function saveRatio() {
      try { localStorage.setItem(key,String(ratio)) } catch { /* Session-only layout. */ }
    }
    splitter.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary || drag) return
      event.preventDefault()
      splitter.focus({preventScroll:true})
      splitter.setPointerCapture(event.pointerId)
      drag = {id:event.pointerId,offset:event.clientX - splitter.getBoundingClientRect().left}
      workspace.classList.add('resizing')
    }
    splitter.onpointermove = event => {
      if (drag?.id !== event.pointerId) return
      const width = workspace.clientWidth - splitter.offsetWidth
      resize((event.clientX - workspace.getBoundingClientRect().left - drag.offset) / width)
    }
    splitter.onlostpointercapture = event => {
      if (drag?.id !== event.pointerId) return
      workspace.classList.remove('resizing')
      drag = null
      saveRatio()
    }
    splitter.ondblclick = () => { ratio = defaultRatio; resize(); saveRatio() }
    splitter.onkeydown = event => {
      const width = workspace.clientWidth - splitter.offsetWidth
      const step = event.shiftKey ? .05 : .02
      const current = left.offsetWidth / width
      const choices = {ArrowLeft:current - step, ArrowRight:current + step, Home:0, End:1}
      if (!Object.hasOwn(choices,event.key)) return
      event.preventDefault()
      resize(choices[event.key])
      saveRatio()
    }
    if (window.ResizeObserver) {
      new ResizeObserver(() => resize()).observe(workspace)
      new ResizeObserver(() => {
        left.style.setProperty('--bar-height',tools.offsetHeight + 'px')
      }).observe(tools)
    } else window.addEventListener('resize',() => resize())
    resize()
    return {workspace,activate}
  }

  function languageTable() {
    const main = document.querySelector('main')
    const tools = byId('tools')
    main.classList.add('sheet')
    author.remove()
    tools.querySelector('label[for="author"]').remove()
    const filters = element('div', 'choices')
    filters.id = 'filters'
    filters.setAttribute('role','group')
    filters.setAttribute('aria-label','筛选条目')
    for (const [value, label] of [['all','全部'],['todo','待填写'],['key','已填 key'],['hide','不显示'],['pending','待定']]) {
      const button = element('button','',label)
      button.dataset.filter = value
      button.setAttribute('aria-pressed', String(value === 'all'))
      button.append(element('span','amount'))
      button.onclick = () => filterLanguage(value)
      filters.append(button)
    }
    filter.replaceWith(filters)
    const completion = element('div','completion')
    completion.append(byId('count'), tools.querySelector('.track'))
    document.querySelector('header').append(completion)
    tools.querySelector('.toolbar').insertBefore(byId('status'), byId('draft'))
    tools.querySelector('.spread').remove()
    panes = splitView(main,tools)

    list.className = 'list'
    const table = element('table')
    table.setAttribute('aria-label','多语言回填清单')
    screenshotPreview = screenshotPreviews()
    table.classList.toggle('has-shots',Boolean(screenshotPreview))
    const heading = table.createTHead().insertRow()
    const columns = [
      ['number','编号 / 页面'], ['scene','使用场景'],
      ...(screenshotPreview ? [['screenshot','截图']] : []), ['original','当前文案'],
      ['state','处理方式'], ['key required','正式 key'], ['text required','最终文案'],
      ['params','参数说明'], ['note','备注'],
    ]
    for (const [cls, label] of columns) {
      const th = element('th',cls,label)
      th.scope = 'col'
      heading.append(th)
    }
    list.append(table)
    if (!task.readOnly) {
      const help = element('div','sheet-help')
      const nav = element('span')
      nav.append('填写 key 时，按 ',element('kbd','','Enter'),' 到下一行，按 ',element('kbd','','Shift + Enter'),' 返回上一行')
      help.append(element('span','','仅「填 key」时需填写带 * 的两项'),nav)
      list.after(help)
    }
    lookup = createLookup(panes.workspace)
    return table.createTBody()
  }

  function nextKey(event, index) {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const step = event.shiftKey ? -1 : 1
    for (let i = index + step; i >= 0 && i < task.items.length; i += step) {
      const row = rows.get(task.items[i].id)
      if (!row.card.hidden && !row.key.disabled) {
        row.key.focus()
        row.key.select()
        return
      }
    }
  }

  function addLanguageRow(item, index, body, scene, pill) {
    const a = answers[item.id]
    const original = item.text.replace(/^@@/,'')
    a.resolution ??= 'key'
    a.text ??= item.format || original
    const card = body.insertRow()
    card.className = 'line'
    const identity = element('th','number')
    identity.scope = 'row'
    const id = element('div','id',item.id)
    id.append(pill)
    identity.append(id)
    if (item.page) identity.append(element('small','',item.page))
    card.append(identity)
    function cell(cls, ...children) {
      const td = card.insertCell()
      td.className = cls
      td.append(...children)
    }
    cell('scene',scene)
    if (screenshotPreview) cell('screenshot',screenshotPreview(item))
    const find = element('button','find','查词')
    find.title = '查询「' + original + '」'
    find.setAttribute('aria-label',item.id + ' 查词')
    find.onclick = () => {
      panes.activate('lookup')
      lookup.find(item)
    }
    cell('original',element('div','item-copy',original),find)
    const choices = element('div','choices')
    choices.setAttribute('role','group')
    choices.setAttribute('aria-label',item.id + ' 处理方式')
    for (const [value, label] of [['key','填 key'],['hide','不显示'],['pending','待定']]) {
      const button = element('button','',label)
      button.dataset.resolution = value
      button.disabled = task.readOnly
      button.onclick = () => {
        if (task.readOnly || conflict || a.resolution === value) return
        // Keep an unsaved keyboard entry locally for an immediate undo. Never send it for hide/pending.
        const row = rows.get(item.id)
        if (a.resolution === 'key') row.previousKey = key.value
        a.resolution = value
        a.key = key.value = value === 'key' ? row.previousKey || '' : ''
        if (value !== 'key') lookup.cancel(item)
        changed(item)
        filterLanguage(activeFilter)
      }
      choices.append(button)
    }
    cell('state',choices)
    const keyField = field(item,'key','正式 key',{placeholder:'填写 key'})
    const key = keyField.querySelector('input')
    key.spellcheck = false
    key.addEventListener('keydown', event => nextKey(event,index))
    cell('key',keyField)
    const warn = element('div','warning')
    warn.setAttribute('aria-live','polite')
    const textField = field(item,'text','最终文案',{area:true,placeholder:'填写最终文案'})
    const text = textField.querySelector('textarea')
    cell('text',textField,warn)
    cell('params',field(item,'params','参数说明',{area:true,placeholder:'选填'}))
    cell('note',field(item,'comment','备注',{area:true,placeholder:'选填'}))
    rows.set(item.id,{card,pill,warn,key,text,choices})
    // While typing under a filter, defer hiding the current row until focus leaves it.
    card.addEventListener('focusout', event => {
      if (activeFilter !== 'all' && !card.contains(event.relatedTarget)) {
        setTimeout(() => { if (!card.contains(document.activeElement)) filterLanguage(activeFilter) }, 0)
      }
    })
  }
  let activeFilter = 'all', lookup, panes, screenshotPreview

  function category(item) {
    return complete(item) ? answers[item.id].resolution : 'todo'
  }
  function updateCounts() {
    const counts = {all:task.items.length, todo:0, key:0, hide:0, pending:0}
    for (const item of task.items) counts[category(item)]++
    for (const button of byId('filters').children) {
      button.lastElementChild.textContent = counts[button.dataset.filter]
    }
  }
  function filterLanguage(value) {
    activeFilter = value
    for (const button of byId('filters').children) button.setAttribute('aria-pressed', String(button.dataset.filter === value))
    let visible = 0
    for (const item of task.items) {
      const row = rows.get(item.id)
      row.card.hidden = value !== 'all' && category(item) !== value
      if (!row.card.hidden) visible++
    }
    list.querySelector('.empty').hidden = !!visible
  }

  function useEntry(item,entry) {
    if (!item || task.readOnly || conflict || answers[item.id].resolution !== 'key') return
    const a = answers[item.id], row = rows.get(item.id)
    if (entry.key.length > 128 || entry.content.length > 4000) {
      byId('lookup-info').textContent = '词条过长，无法直接回填，请复制 key 后手动核对。'
      return
    }
    const initial = item.format || item.text.replace(/^@@/,'')
    if (((a.key?.trim() && a.key.trim() !== entry.key) || (a.text !== initial && a.text !== entry.content)) &&
        !window.confirm('覆盖 ' + item.id + ' 已填写的 key 和最终文案？')) return
    a.key = row.key.value = entry.key
    a.text = row.text.value = entry.content
    changed(item)
    if (activeFilter !== 'all' && activeFilter !== category(item)) filterLanguage('all')
    panes.activate('sheet-pane')
    row.key.focus({preventScroll:true})
    row.key.scrollIntoView?.({block:'nearest',inline:'nearest'})
    return true
  }
`
