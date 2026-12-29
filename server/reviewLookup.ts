/** Embedded, dependency-free companion to the language editor on the isolated review listener. */
export const lookupStyles = String.raw`
#lookup{display:flex;flex-direction:column;gap:12px;container:lookup / inline-size}
#lookup>*{flex:none}
#lookup .lookup-bar{position:sticky;top:0;z-index:1;background:var(--card);border:1px solid var(--line);
  border-radius:12px;padding:14px;display:grid;gap:10px;box-shadow:0 4px 0 var(--bg)}
#lookup .lookup-head{gap:7px}
#lookup .lookup-head h2{font-size:16px}
#lookup #language-sync{margin-left:auto;min-height:32px;padding:5px 11px;gap:6px}
#lookup #language-sync:disabled{opacity:1;color:var(--sub);border-color:var(--line);background:var(--edit)}
#lookup #language-sync[aria-busy=true] svg{animation:sync-spin 1s linear infinite}
@keyframes sync-spin{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:reduce){#lookup #language-sync[aria-busy=true] svg{animation:none}}
#lookup .lookup-meta{display:flex;gap:4px 10px;flex-wrap:wrap;justify-content:space-between;align-items:center;color:var(--sub);font-size:12px}
#lookup .lookup-meta>*:empty,#lookup .lookup-meta:has(#cache:empty + #sync-feedback:empty){display:none}
#lookup #sync-feedback{font-size:12px;color:var(--accent)}
#lookup #sync-feedback.error{color:var(--alert)}
#lookup #target{font-size:12px;gap:6px}
#lookup #target span{flex:1;max-height:52px;overflow:auto}
#lookup .language-primary-search{width:100%;margin:0}
#lookup .language-search-controls{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px}
#lookup .language-primary-search .language-search-controls{display:flex;flex-direction:column;gap:10px}
#lookup .language-search{display:flex;align-items:center;gap:8px;width:100%;height:38px;padding:0 10px;
  color:var(--sub);background:var(--edit);border:1px solid var(--input);border-radius:7px}
#lookup .language-primary-search .language-search{height:43px;padding:0 12px;border-radius:9px;background:var(--card)}
#lookup .language-search:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 12%,transparent)}
#lookup .language-search input{padding:0;flex:1;border:0;background:transparent;color:var(--ink);font-size:14px;outline:0}
#lookup .language-primary-search input{font-size:16px}
#lookup svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
#lookup .language-primary-search .language-search>svg{width:19px;height:19px}
#lookup button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:0;font-size:13px;line-height:1.5}
#lookup button[aria-pressed=true]:before{content:none}
#lookup .search-clear-button{padding:0;width:26px;height:26px;color:var(--sub);background:transparent;border:0}
#lookup .search-clear-button:hover{background:var(--head)}
#lookup .segmented{display:inline-flex;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:3px;gap:2px}
#lookup .segmented button{padding:5px 12px;border:0;border-radius:5px;background:transparent;color:var(--sub);font-weight:500}
#lookup .language-primary-search .segmented button{font-size:14px}
#lookup .segmented button:hover{color:var(--accent)}
#lookup .segmented button.active{background:var(--card);color:var(--ink);font-weight:600;box-shadow:0 1px 4px #112c3526}
#lookup #target{color:var(--accent)}
#lookup .language-section{display:grid;gap:11px;padding:14px;background:var(--card);border:1px solid var(--line);
  border-radius:12px}
#lookup .language-section-heading{display:flex;align-items:center;justify-content:space-between;gap:16px}
#lookup .language-section-heading span{display:block;margin-top:3px;color:var(--sub);font-size:12px}
#lookup .language-section-heading strong{font-size:13px;font-weight:600;white-space:nowrap;color:var(--sub)}
#lookup .language-section[aria-busy=true] .language-entry-grid{opacity:.55}
#lookup .language-section[aria-busy=true] .language-section-heading strong:before{content:'查询中…  ';font-weight:400}
#lookup .language-entry-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));align-items:start;gap:8px}
#lookup .language-entry-card{margin:0;padding:9px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:9px;
  min-height:76px;border:1px solid var(--line);border-radius:7px;background:var(--edit)}
#lookup .language-entry-card:hover{border-color:color-mix(in srgb,var(--accent) 35%,var(--line));background:var(--focus)}
#lookup .language-entry-card.wide{grid-column:1/-1}
#lookup .language-entry-main{display:grid;gap:3px}
#lookup .language-copy-target{width:100%;min-height:31px;justify-content:space-between;text-align:left;gap:12px;cursor:copy;
  background:transparent;color:var(--ink);border:1px solid transparent;padding:5px 8px;border-radius:5px;font-weight:400;overflow-wrap:anywhere}
#lookup .language-copy-target.key{font:600 13px/1.5 Consolas,monospace;color:var(--accent)}
#lookup .language-copy-target.content{white-space:pre-wrap;line-height:1.55}
#lookup .language-copy-target:hover{border-color:color-mix(in srgb,var(--accent) 28%,transparent);background:var(--card)}
#lookup .language-copy-state{flex:none;display:inline-flex;align-items:center;gap:4px;color:var(--sub);white-space:nowrap;
  font:500 11px/1.5 system-ui,"Microsoft YaHei",sans-serif}
#lookup .language-copy-state svg{width:12px;height:12px}
#lookup .language-entry-actions{display:grid;grid-template-columns:auto auto;gap:5px;justify-content:end}
#lookup .tool-button{border:1px solid var(--input);border-radius:6px;padding:5px 7px;min-width:29px;min-height:29px;
  font-size:12px;color:var(--sub);background:var(--card)}
#lookup .tool-button:hover:enabled{border-color:var(--accent);color:var(--accent)}
#lookup .favorite-icon.active{color:light-dark(#b67405,#faca60)}
#lookup .favorite-icon.active svg{fill:currentColor}
#lookup .remove-favorite:hover:enabled{color:var(--alert);border-color:var(--alert)}
#lookup .apply{grid-column:1/-1;max-width:150px;background:var(--tint);color:var(--accent);border-color:transparent}
#lookup .copied{background:var(--tint);border-color:var(--accent);color:var(--accent)}
#lookup .copied .language-copy-state{color:var(--accent)}
#lookup .language-empty{grid-column:1/-1;display:grid;place-items:center;text-align:center;min-height:68px;color:var(--sub);font-size:13px}
#lookup .language-pagination{display:flex;gap:10px;align-items:center;justify-content:flex-end}
#lookup .language-pagination span{min-width:78px;font-size:12px;text-align:center;color:var(--sub)}
#lookup .language-pagination button:disabled{opacity:.5}
@media(max-height:590px){#lookup .lookup-bar{position:static}}
@container lookup (max-width:488px){
  #lookup .language-search-controls{grid-template-columns:1fr}
  #lookup .segmented{justify-self:start}
  #lookup .language-primary-search .segmented button{font-size:13px}
  #lookup .lookup-bar,#lookup .language-section{padding:12px}
  #lookup .language-entry-card{padding:7px;gap:4px}
  #lookup .language-copy-target{padding-inline:5px;gap:6px}
  #lookup .language-entry-grid{grid-template-columns:minmax(0,1fr)}
  #lookup .language-entry-actions{gap:4px}
  #lookup .apply{max-width:108px}
}
@container lookup (max-width:352px){
  #lookup .language-section{padding:12px}
  #lookup .language-search-controls{grid-template-columns:1fr}
  #lookup .segmented{justify-self:start}
  #lookup .segmented button{min-height:33px}
  #lookup .language-search input{font-size:16px}
  #lookup .language-search{height:44px}
  #lookup .language-entry-card{grid-template-columns:minmax(0,1fr);gap:6px}
  #lookup .language-entry-actions{display:flex;flex-wrap:wrap}
  #lookup .tool-button{min-width:34px;min-height:34px}
  #lookup .language-pagination{justify-content:center;gap:5px}
  #lookup .language-pagination .tool-button{padding-inline:4px}
  #lookup .language-pagination span{min-width:0}
}
`

export const lookupScript = String.raw`
  // The page is served as a single document. Use only this task's query route.
  function createLookup(main) {
    const root = element('section','language-page')
    root.id = 'lookup'
    root.setAttribute('aria-label','多语言查询')
    const bar = element('div','lookup-bar')
    const head = element('div','row lookup-head')
    const sync = element('button','primary')
    sync.id = 'language-sync'
    sync.title = '从已配置的简体中文数据源同步最新文案'
    const syncLabel = element('span','','同步')
    sync.append(icon('sync'),syncLabel)
    sync.onclick = synchronize
    head.append(element('h2','','多语言查询'),element('span','pill','简体中文'),sync)
    const meta = element('div','lookup-meta')
    const cache = element('small')
    cache.id = 'cache'
    const feedback = element('span')
    feedback.id = 'sync-feedback'
    feedback.setAttribute('role','status')
    meta.append(cache,feedback)
    const primary = element('section','language-primary-search')
    primary.setAttribute('aria-label','搜索多语言')
    const target = element('div','row')
    target.id = 'target'
    target.hidden = true
    const reset = element('button','link','取消定位')
    reset.onclick = () => setTarget(null)
    target.append(element('span'),reset)
    const alert = element('div','warning')
    alert.id = 'lookup-info'
    alert.setAttribute('role','alert')
    bar.append(head,meta,primary,target,alert)
    root.append(bar)
    main.append(root)

    let destination = null, copied, copyTimer
    // Scope the snapshots to this page version. Never persist the share credential or use server favorites.
    const storageKey = 'bay-review:favorites:' + location.pathname + ':v' + task.version
    let localOnly = false, favorites = []
    const results = section('results','搜索结果')
    const saved = section('favorites','收藏')
    const prompt = task.readOnly ? '输入 key 或多语言内容后自动搜索' : '输入后自动搜索。点击表格中的「查词」，可从搜索结果或收藏回填。'
    function unavailable() {
      localOnly = true
      saved.hint.textContent = '浏览器存储不可用，收藏仅在本次打开期间保留。'
    }
    function loadFavorites() {
      try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || '[]')
        if (!Array.isArray(stored)) return
        favorites = stored.filter(item => typeof item?.key === 'string' && typeof item.content === 'string')
      } catch { unavailable() }
    }
    function toggleFavorite(entry) {
      const index = favorites.findIndex(item => item.key === entry.key)
      if (index >= 0) favorites.splice(index,1)
      else favorites.push({key:entry.key,content:entry.content})
      if (!localOnly) {
        try { localStorage.setItem(storageKey,JSON.stringify(favorites)) }
        catch { unavailable() }
      }
      refreshFavorites()
    }
    function refreshFavorites() {
      for (const star of results.grid.querySelectorAll('.favorite-icon')) updateStar(star)
      const needle = saved.input.value.trim().toLocaleLowerCase()
      const matches = value => saved.mode === 'exact' ? value === needle : value.includes(needle)
      const filtered = !needle ? favorites : favorites.filter(entry =>
        matches(entry.key.toLocaleLowerCase()) || matches(entry.content.toLocaleLowerCase()))
      const totalPages = Math.max(1,Math.ceil(filtered.length / 10))
      const page = Math.min(saved.page,totalPages)
      render(saved,{items:filtered.slice((page - 1) * 10,page * 10),total:favorites.length,page,totalPages},
        needle ? '没有匹配的收藏' : '暂时没有收藏')
    }
    loadFavorites()
    window.addEventListener('storage',event => {
      if (!localOnly && (event.key === storageKey || event.key === null)) {
        loadFavorites()
        refreshFavorites()
      }
    })
    refreshFavorites()
    showEmpty(results,prompt)
    setHint()

    function showTime(time) {
      if (time) cache.textContent = '最后更新 ' + new Date(time).toLocaleString('zh-CN',{hour12:false})
    }
    function cooldown(delay) {
      const until = Date.now() + delay
      function tick() {
        const seconds = Math.ceil((until - Date.now()) / 1000)
        sync.disabled = seconds > 0
        syncLabel.textContent = seconds > 0 ? seconds + ' 秒后可同步' : '同步'
        if (seconds > 0) setTimeout(tick,1000)
      }
      tick()
    }
    async function synchronize() {
      if (sync.disabled) return
      sync.disabled = true
      sync.setAttribute('aria-busy','true')
      syncLabel.textContent = '同步中'
      feedback.textContent = ''
      feedback.classList.remove('error')
      let delay = 10000
      try {
        const response = await fetch(location.pathname + '/sync',{method:'POST',headers,body:'{}'})
        const data = await response.json()
        if (!response.ok) {
          if (response.status === 429 && data.retryAfterMs > 0) delay = data.retryAfterMs
          feedback.textContent = data.message || '同步失败，请稍后重试'
          feedback.classList.add('error')
          return
        }
        showTime(data.cacheTime)
        feedback.textContent = '已同步 ' + data.entryCount.toLocaleString('zh-CN') + ' 条'
        if (results.input.value.trim()) schedule(results,1,true)
      } catch {
        feedback.textContent = '同步失败，请检查连接后重试'
        feedback.classList.add('error')
      } finally {
        sync.removeAttribute('aria-busy')
        cooldown(delay)
      }
    }

    function icon(name) {
      const paths = {
        sync:'M20 5v6h-6 M4 19v-6h6 M5 9a8 8 0 0 1 13.5-2L20 10 M19 15a8 8 0 0 1-13.5 2L4 14',
        search:'M20.5 20.5 16 16 M18 10.5a7.5 7.5 0 1 1-15 0a7.5 7.5 0 1 1 15 0',
        close:'M6 6 18 18 M18 6 6 18',
        star:'M12 2 15 8.5 22 9.5 17 14.5 18.2 21.4 12 18 5.8 21.4 7 14.5 2 9.5 9 8.5Z',
        copy:'M8 8H21V21H8Z M15.5 5V3H3V15.5H5',
        check:'M4 12 9 17 20 6',
        prev:'M15 5 8 12 15 19', next:'M9 5 16 12 9 19',
      }
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
      svg.setAttribute('viewBox','0 0 24 24')
      svg.setAttribute('aria-hidden','true')
      const path = document.createElementNS(svg.namespaceURI,'path')
      path.setAttribute('d',paths[name])
      svg.append(path)
      return svg
    }
    function section(id,title) {
      const isResult = id === 'results'
      const panel = element('section','language-section' + (isResult ? '' : ' favorites-section'))
      panel.id = id
      panel.setAttribute('aria-label',title)
      const heading = element('div','language-section-heading')
      const label = element('div')
      const hint = element('span','',isResult ? '' : '仅保存在本浏览器的当前页面，不与 BayTools 同步')
      const total = element('strong','','0 条')
      total.setAttribute('aria-live','polite')
      label.append(element('h2','',title),hint)
      heading.append(label,total)
      panel.append(heading)
      const grid = element('div','language-entry-grid' + (isResult ? '' : ' favorites-grid'))
      const pages = element('div','language-pagination')
      pages.hidden = true
      const controls = element('div','language-search-controls')
      const box = element('div','language-search')
      const input = element('input')
      input.id = isResult ? 'query' : 'favorite-query'
      input.placeholder = isResult ? '输入 key 或多语言内容' : '搜索收藏的 key 或内容'
      input.setAttribute('aria-label',input.placeholder)
      input.autocomplete = 'off'
      input.spellcheck = false
      if (isResult) input.maxLength = 128
      const clear = element('button','search-clear-button')
      clear.setAttribute('aria-label','清空搜索')
      clear.append(icon('close'))
      clear.hidden = true
      box.append(icon('search'),input,clear)
      const modes = element('div','segmented language-search-mode')
      modes.setAttribute('role','group')
      modes.setAttribute('aria-label','搜索匹配方式')
      const state = {isResult,panel,hint,total,grid,pages,input,clear,mode:'fuzzy',page:1,sequence:0}
      for (const [mode,text] of [['fuzzy','模糊搜索'],['exact','全文匹配']]) {
        const option = element('button',mode === 'fuzzy' ? 'active' : '',text)
        option.setAttribute('aria-pressed',String(mode === 'fuzzy'))
        option.onclick = () => {
          if (state.mode === mode) return
          state.mode = mode
          for (const child of modes.children) {
            child.classList.toggle('active',child === option)
            child.setAttribute('aria-pressed',String(child === option))
          }
          if (isResult) setHint()
          schedule(state)
        }
        modes.append(option)
      }
      controls.append(box,modes)
      const host = isResult ? primary : panel
      host.append(controls)
      panel.append(grid,pages)
      root.append(panel)
      let composing = false
      clear.onclick = () => {
        input.value = ''
        schedule(state,1,true)
        input.focus({preventScroll:true})
      }
      input.oncompositionstart = () => { composing = true; cancel(state) }
      input.oncompositionend = () => { composing = false; schedule(state) }
      input.oninput = event => {
        clear.hidden = !input.value
        if (!composing && !event.isComposing) schedule(state)
      }
      input.onkeydown = event => {
        if (composing || event.isComposing || event.keyCode === 229) return
        if (event.key === 'Escape' && input.value) {
          event.preventDefault()
          event.stopPropagation()
          clear.click()
        } else if (event.key === 'Enter') {
          event.preventDefault()
          schedule(state,1,true)
        }
      }
      return state
    }
    function setHint() {
      results.hint.textContent = results.mode === 'exact' ? 'key 或内容必须与关键词完全一致' : 'key 或内容包含关键词即可匹配'
    }
    function cancel(state) {
      ++state.sequence
      clearTimeout(state.timer)
      state.controller?.abort()
      if (state.isResult) setSearching(false)
    }
    // Avoid applying a previous query's matches to a newly selected row during debounce or fetch.
    function setSearching(busy) {
      results.grid.inert = results.pages.inert = busy
      if (busy) results.panel.setAttribute('aria-busy','true')
      else results.panel.removeAttribute('aria-busy')
    }
    function schedule(state,page = 1,immediate = false) {
      cancel(state)
      alert.textContent = ''
      state.clear.hidden = !state.input.value
      state.page = page
      if (state.isResult && page === 1) root.scrollTop = 0
      const query = state.input.value.trim()
      if (state.isResult && !query) {
        showEmpty(state,prompt)
        return
      }
      if (state.isResult) setSearching(true)
      const run = () => state.isResult ? search(query,state.sequence) : refreshFavorites()
      if (immediate || !query) run()
      else state.timer = setTimeout(run,180)
    }
    async function search(query,sequence) {
      results.controller = new AbortController()
      try {
        const body = JSON.stringify({query,mode:results.mode,page:results.page})
        const response = await fetch(location.pathname + '/search',{method:'POST',headers,body,signal:results.controller.signal})
        const data = await response.json()
        if (sequence !== results.sequence) return
        if (!response.ok) throw new Error(data.message || '搜索失败，请稍后重试')
        showTime(data.cacheTime)
        render(results,data,'没有匹配的多语言条目')
      } catch (error) {
        if (sequence === results.sequence) showEmpty(results,error.message || '搜索失败，请稍后重试')
      } finally {
        if (sequence === results.sequence) setSearching(false)
      }
    }
    function showEmpty(state,text) {
      render(state,{items:[],page:1,total:0,totalPages:1},text)
    }
    function render(state,data,message) {
      state.page = data.page
      state.total.textContent = data.total + ' 条'
      state.grid.replaceChildren()
      if (!data.items.length) state.grid.append(element('div','language-empty',message))
      else for (const entry of data.items) state.grid.append(card(entry,state.isResult))
      state.pages.replaceChildren()
      state.pages.hidden = data.totalPages <= 1
      if (state.pages.hidden) return
      const prev = element('button','tool-button','上一页')
      const next = element('button','tool-button','下一页')
      prev.prepend(icon('prev'))
      next.append(icon('next'))
      prev.disabled = data.page <= 1
      next.disabled = data.page >= data.totalPages
      function change(page) {
        const offset = state.panel.getBoundingClientRect().top - root.getBoundingClientRect().top
        const pinned = getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight + 12 : 0
        root.scrollTop += offset - pinned
        schedule(state,page,true)
      }
      prev.onclick = () => change(data.page - 1)
      next.onclick = () => change(data.page + 1)
      state.pages.append(prev,element('span','','第 ' + data.page + ' / ' + data.totalPages + ' 页'),next)
    }
    function updateStar(star) {
      const active = favorites.some(item => item.key === star.dataset.key)
      star.classList.toggle('active',active)
      star.setAttribute('aria-pressed',String(active))
      star.title = active ? '取消收藏' : '收藏'
      star.setAttribute('aria-label',star.title)
    }
    function card(entry,isResult) {
      const wide = entry.content.includes('\n') || entry.content.length > 48 || entry.key.length + entry.content.length > 72
      const article = element('article','language-entry-card' + (wide ? ' wide' : ''))
      const main = element('div','language-entry-main')
      for (const kind of ['key','content']) {
        const field = element('button','language-copy-target ' + kind)
        field.title = kind === 'key' ? '点击复制 key' : '点击复制多语言内容'
        const hint = element('span','language-copy-state')
        hint.append(icon('copy'),'点击复制')
        field.append(element(kind === 'key' ? 'code' : 'span','',entry[kind]),hint)
        field.onclick = () => copy(field,entry[kind])
        main.append(field)
      }
      const actions = element('div','language-entry-actions')
      const favorite = element('button','tool-button ' + (isResult ? 'favorite-icon' : 'remove-favorite'))
      if (isResult) {
        favorite.dataset.key = entry.key
        favorite.append(icon('star'))
        updateStar(favorite)
      } else favorite.append(icon('close'),'移除')
      favorite.onclick = () => toggleFavorite(entry)
      const line = element('button','tool-button')
      const text = entry.key + '=' + entry.content
      line.title = '复制完整原文行'
      line.setAttribute('aria-label','复制 ' + text)
      line.append(icon('copy'))
      line.onclick = () => copy(line,text)
      actions.append(favorite,line)
      if (!task.readOnly) {
        const apply = element('button','tool-button apply')
        updateApply(apply)
        apply.onclick = () => {
          if (isResult && results.grid.inert) return
          if (destination && useEntry(destination,entry)) setTarget(null)
        }
        actions.append(apply)
      }
      article.append(main,actions)
      return article
    }
    function copyFeedback(button,success) {
      button.classList.toggle('copied',success)
      const state = button.querySelector('.language-copy-state')
      const glyph = icon(success ? 'check' : 'copy')
      if (state) state.replaceChildren(glyph,success ? '已复制' : '点击复制')
      else button.replaceChildren(glyph)
    }
    async function copy(button,value) {
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value)
        else {
          // The shared LAN origin generally lacks the secure-context Clipboard API.
          const field = element('textarea')
          field.value = value
          field.style.position = 'fixed'
          field.style.opacity = '0'
          document.body.append(field)
          try {
            field.select()
            if (!document.execCommand('copy')) throw new Error()
          } finally { field.remove(); button.focus({preventScroll:true}) }
        }
        alert.textContent = ''
        if (copied) copyFeedback(copied,false)
        clearTimeout(copyTimer)
        copyFeedback(button,true)
        copied = button
        copyTimer = setTimeout(() => { copyFeedback(button,false); copied = null },1400)
      } catch {
        alert.textContent = '复制失败，请检查浏览器剪贴板权限。'
      }
    }
    function updateApply(button) {
      button.hidden = !destination
      button.textContent = destination ? '填入 ' + destination.id : '填入此行'
      button.title = '填入 key 和对应的中文文案'
    }
    function setTarget(item) {
      if (destination) rows.get(destination.id).card.classList.remove('lookup-target')
      destination = item
      if (item) rows.get(item.id).card.classList.add('lookup-target')
      target.hidden = !item
      target.firstElementChild.textContent = item ? '回填到 ' + item.id + ' · ' + item.scene : ''
      for (const button of root.querySelectorAll('.apply')) updateApply(button)
    }
    return {
      find(item) {
        setTarget(!task.readOnly && !conflict && answers[item.id].resolution === 'key' ? item : null)
        results.input.value = item.text.replace(/^@@/,'').trim().slice(0,128)
        if (window.matchMedia?.('(pointer: fine)').matches) {
          results.input.focus({preventScroll:true})
          results.input.select()
        }
        root.scrollTop = 0
        schedule(results,1,true)
      },
      cancel(item) {
        if (item === destination) setTarget(null)
      },
    }
  }
`
