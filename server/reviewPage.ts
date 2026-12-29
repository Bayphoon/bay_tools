import { lookupScript, lookupStyles } from './reviewLookup.js'
import { screenshotScript, screenshotStyles } from './reviewScreenshotViewer.js'
import { languageEditor } from './reviewLanguage.js'

/** The shared document contains no credentials, task metadata, or references to BayTools assets. */
export function reviewPage(): string {
  return String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>协作确认</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f7f8,#10171a);--card:light-dark(#fff,#1b2429);
 --ink:light-dark(#1b3039,#e5f0f4);--sub:light-dark(#526872,#a6bbc4);--line:light-dark(#dce5e7,#384950);
 --accent:light-dark(#006f60,#74ddc7);--tint:light-dark(#e5f5ef,#143933);--alert:light-dark(#a1400b,#ffb887)}
*{box-sizing:border-box;min-width:0}
body{margin:0;color:var(--ink);background:var(--bg);font:14px/1.6 system-ui,"Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
main{max-width:1160px;margin:0 auto;padding:32px 28px 60px}
h1,h2,p{margin:0}h1{font-size:25px;letter-spacing:-.4px;margin:4px 0 6px}h2{font-size:15px}
header p,.item-copy,.context{white-space:pre-wrap}
header p,.muted,small,label,summary{color:var(--sub)}
.brand,.id{color:var(--accent);font-size:12px;font-weight:650}
.brand{letter-spacing:1px;display:flex;align-items:center;gap:8px}
.brand:before{content:'✓';display:grid;place-items:center;width:22px;height:22px;color:var(--card);border-radius:6px;background:var(--accent)}
button,input,select,textarea{font:inherit;color:inherit;border:1px solid var(--line);background:var(--card);border-radius:8px;padding:8px 11px}
button,summary,select{cursor:pointer}
button:hover,button[aria-pressed=true]{color:var(--accent);background:var(--tint);border-color:var(--accent)}
button[aria-pressed=true]:before{content:'✓ '}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button.primary{font-weight:600;background:var(--accent);border-color:var(--accent);color:var(--card)}
:disabled{opacity:.74;cursor:not-allowed}
textarea{resize:vertical;min-height:72px}
#tools,.list,article,.custom{background:var(--card);border:1px solid var(--line);border-radius:14px}
#tools{padding:14px 20px;margin:20px 0 14px;box-shadow:0 4px 10px #001e3005}
.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.spread{justify-content:space-between}
#status{font-size:13px;color:var(--accent)}
#status.error,.warning{color:var(--alert)}
.track{height:5px;border-radius:5px;margin:10px 0 14px;background:var(--line);overflow:hidden}
#fill{height:100%;background:var(--accent);transition:width .18s}
#author{width:180px}
#filter{margin-left:auto}
.field{display:grid;gap:4px;align-content:start}
label,summary,small,.context,.warning{font-size:12px}
.field input,.field textarea{width:100%;color:var(--ink);font-size:14px}
.field input{height:40px}
.field .multiline{min-height:45px}
.id{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:2px}
.item-copy{color:var(--sub);font-size:13px}
.context{color:var(--sub);margin-top:3px}
.pill{display:inline-block;color:var(--sub);font-size:12px;padding:3px 10px;border-radius:14px;background:var(--bg)}
.pill.done{color:var(--accent);background:var(--tint)}
.result{text-align:right}
article{margin:12px 0;padding:18px 20px}
article .row{margin:12px 0}
.media{display:block;max-width:100%;max-height:520px;margin:12px auto;border-radius:8px}
.custom{padding:4px}
iframe{border:0;display:block;width:100%;height:clamp(370px,69vh,1100px);border-radius:10px;background:#fff}
.empty{padding:42px 16px;color:var(--sub);text-align:center}
[hidden]{display:none!important}
@media(min-width:900px){#tools{position:sticky;top:6px;z-index:2;box-shadow:0 5px 18px #112c3510}article{scroll-margin-top:170px}}
@media(max-width:850px){main{padding:18px 14px 42px}#tools,article{padding:14px}#filter{margin-left:0}h1{font-size:22px}}
@media(max-width:500px){.toolbar{display:grid;grid-template-columns:1fr 1fr}.toolbar label{grid-column:1/-1}
  #author{width:100%}input,button,select,textarea,.field input{min-height:44px;font-size:16px}.field input{padding:7px}.row{gap:7px}}
/* The language editor is a single sheet. Only its column labels repeat on small screens. */
main.sheet{--head:light-dark(#f1f5f7,#202e34);--focus:light-dark(#f1fbf8,#14332f);
  --edit:light-dark(#f8fafb,#151e22);--input:light-dark(#cedade,#41535b);
  width:100%;height:100vh;height:100dvh;max-width:none;display:grid;grid-template-rows:auto minmax(0,1fr);
  padding:18px clamp(14px,1.5vw,28px) 14px;--bar-height:72px}
.sheet header{display:grid;grid-template-columns:minmax(0,1fr) minmax(150px,200px);column-gap:32px;align-items:center;margin-bottom:16px;max-height:26dvh;overflow:auto}
.sheet .brand,.sheet h1{grid-column:1}
.sheet .brand{letter-spacing:.4px}
.sheet .brand:before{content:'';width:17px;height:16px;border:2px solid currentColor;color:var(--accent);border-radius:4px;
  background:linear-gradient(currentColor,currentColor) 0 28%/100% 2px no-repeat,
    linear-gradient(currentColor,currentColor) 0 67%/100% 1px no-repeat,
    linear-gradient(currentColor,currentColor) 34% 100%/1px 72% no-repeat}
.sheet h1{font-size:24px;font-weight:700;line-height:1.4;margin:4px 0}
.sheet header p{grid-column:1/-1;font-size:14px}
.sheet .completion{grid-column:2;grid-row:1/3;align-self:center;text-align:right}
.sheet .track{margin:8px 0 0;height:6px;background:var(--input)}
.sheet #count{font-size:14px;font-variant-numeric:tabular-nums}
.sheet #tools{margin:0;padding:15px 18px;border-radius:13px 13px 0 0;border-bottom:0;box-shadow:none;background:var(--card)}
.sheet .toolbar{gap:10px}
.sheet #status{margin-left:auto;text-align:right;max-width:40%;padding-inline:5px}
.sheet button,.sheet input,.sheet textarea{padding:8px 11px;border-radius:7px;border-color:var(--input);line-height:21px}
.sheet button{padding-inline:16px;font-weight:550}
.sheet button.primary{border-color:var(--accent)}
.sheet button.primary:hover{filter:brightness(1.1)}
.sheet input::placeholder,.sheet textarea::placeholder{color:light-dark(#83939c,#8b9ea6)}
.sheet .list{border-radius:0 0 13px 13px;box-shadow:0 4px 18px #172b3905}
.sheet table{border-collapse:separate;border-spacing:0;width:100%;table-layout:fixed;font-size:14px}
.sheet th,.sheet td{padding:12px 9px;text-align:left;vertical-align:middle;line-height:1.5}
.sheet th:first-child,.sheet td:first-child{padding-left:18px}
.sheet th:last-child,.sheet td:last-child{padding-right:16px}
.sheet thead th{font-size:13px;font-weight:600;color:var(--sub);background:var(--head);padding-block:11px;border-bottom:1px solid var(--line)}
.sheet thead .required{color:var(--accent)}
.sheet .required:after{content:' *';font-weight:600;color:var(--accent)}
.sheet thead th.number{width:9%}
.sheet th.scene{width:16%}
.sheet th.original{width:10%}
.sheet th.state{width:16%}
.sheet th.key{width:13%}
.sheet th.text{width:13%}
.sheet th.params{width:12%}
.sheet th.note{width:11%}
.sheet tbody tr+tr>*{border-top:1px solid var(--line)}
.sheet tbody th{font-weight:400}
.sheet tbody tr:hover>*{background:var(--edit)}
.sheet tbody tr:focus-within>*{background:var(--focus)}
.sheet tbody tr:focus-within th{box-shadow:inset 3px 0 var(--accent)}
.sheet .number .id{font:600 13px/1.6 ui-monospace,Consolas,monospace;margin-bottom:1px;letter-spacing:.15px}
.sheet .number small{display:block;font-size:12px}
.sheet .scene h2{font-size:14px;font-weight:550;white-space:pre-wrap}
.sheet .context{font-size:12px;line-height:1.55}
.sheet .original .item-copy{font-size:14px;color:var(--ink)}
.sheet .media{max-height:110px;object-fit:contain;margin:5px 0 0}
.sheet td.state,.sheet th.state{border-left:1px solid var(--line);padding-inline:12px}
.sheet .field input,.sheet .field textarea{display:block;font:inherit;font-size:14px;line-height:21px;min-height:39px;
  margin:0;max-height:270px;resize:none;background:var(--card);color:var(--ink);padding:8px 10px}
.sheet .field textarea{field-sizing:content}
.sheet .field input{height:39px;font-family:ui-monospace,Consolas,"Microsoft YaHei",monospace}
.sheet .field input::placeholder{font-family:system-ui,"Microsoft YaHei",sans-serif}
.sheet .field textarea:placeholder-shown{background:var(--edit);border-color:var(--line)}
.sheet .field :is(input,textarea):focus{outline:0;border-color:var(--accent);background:var(--card);
  box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 13%,transparent)}
.sheet .field :disabled{cursor:default;opacity:1;background:transparent;border-color:transparent}
.sheet .pill{padding:3px 7px;font-size:12px;white-space:nowrap}
.sheet .field-title{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.sheet .warning:empty{display:none}
.sheet .sheet-help{margin-top:13px;font-size:12px;color:var(--sub);display:flex;gap:16px;flex-wrap:wrap}
.sheet kbd{display:inline-block;padding:0 5px;background:var(--card);border-radius:4px;border:1px solid var(--input);font:12px/1.6 system-ui}
.sheet .choices{display:flex;align-items:center;gap:3px}
.sheet .choices button:before{content:none}
.sheet .choices button{font-size:13px;line-height:20px;background:transparent;white-space:nowrap;min-height:0;
  padding:7px 10px;font-weight:500;color:var(--sub);border:1px solid transparent}
.sheet .choices button:hover{background:var(--head);color:var(--ink)}
.sheet .choices button[aria-pressed=true]{color:var(--accent);font-weight:650;background:var(--tint)}
.sheet #filters{flex-wrap:wrap}
.sheet .amount{font-variant-numeric:tabular-nums;margin-left:6px;font-size:12px}
.sheet .state{text-align:center}
.sheet .state .choices{padding:3px;border-radius:8px;background:var(--head);gap:0}
.sheet .state button{padding:5px 0;font-size:clamp(12px,.95vw,13px);flex:1;border-radius:6px}
.sheet .state button:last-child{flex:.78}
.sheet .state button:hover{color:var(--accent);background:var(--card)}
.sheet .state button[aria-pressed=true]{background:var(--card);box-shadow:0 1px 4px #112c3518;border-color:var(--line)}
.sheet .state [data-resolution=pending][aria-pressed=true]{color:var(--alert)}
.sheet .state [data-resolution=hide][aria-pressed=true]{color:var(--ink)}
.sheet .id .pill{padding:0;background:none;color:var(--accent)}
.sheet .field :disabled{color:var(--sub)}
.sheet button.find,.sheet button.link{color:var(--accent);padding:0;border:0;background:transparent;font-size:12px;min-height:0}
.sheet .find:before{content:'';display:inline-block;height:8px;width:8px;border-radius:50%;border:1.4px solid currentColor;
  margin-right:6px;box-shadow:4px 4px 0 -3px currentColor;vertical-align:1px}
.sheet button.find:hover,.sheet button.link:hover{text-decoration:underline}
${lookupStyles}
${screenshotStyles}
/* Each panel owns its scroll offset. Breakpoints for the table follow its usable width. */
.sheet .review-workspace{display:grid;grid-template-columns:minmax(0,var(--sheet-size,68%)) 22px minmax(0,1fr);min-height:0}
.sheet :is(#sheet-pane,#lookup){min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;
  scrollbar-color:var(--input) transparent;scrollbar-gutter:stable;border-radius:12px}
.sheet #sheet-pane{container:editor / inline-size}
.sheet .pane-tabs{display:none}
.sheet #splitter{display:grid;position:relative;place-items:center;cursor:col-resize;touch-action:none;user-select:none;outline:none}
.sheet #splitter:before,.sheet #splitter:after{content:'';position:absolute;border-radius:10px;background:var(--input);transition:background .15s}
.sheet #splitter:before{width:1px;inset-block:5px}
.sheet #splitter:after{height:48px;width:7px;box-shadow:0 0 0 3px var(--bg);
  background:radial-gradient(circle,var(--card) 1px,transparent 1.5px) center/7px 7px repeat-y var(--sub)}
.sheet #splitter:is(:hover,:focus-visible):before,.sheet .resizing #splitter:before{background:var(--accent);width:2px}
.sheet #splitter:is(:hover,:focus-visible):after,.sheet .resizing #splitter:after{background-color:var(--accent)}
.sheet .resizing{cursor:col-resize;user-select:none}
.sheet #tools{position:sticky;top:0;z-index:3}
.sheet thead th{position:sticky;top:var(--bar-height);z-index:2}
.sheet #sheet-pane :is(input,textarea,button){scroll-margin-top:calc(var(--bar-height) + 55px);scroll-margin-bottom:12px}
.sheet tbody tr.lookup-target>*{background:var(--focus)}
.sheet tbody tr.lookup-target th{box-shadow:inset 3px 0 var(--accent)}
.sheet tbody tr.lookup-target .find{font-weight:700;text-decoration:underline}
@container editor (max-width:1150px){
  .sheet #tools{padding:12px}
  .sheet th,.sheet td{padding:10px 6px}
  .sheet th:first-child,.sheet td:first-child{padding-left:11px}
  .sheet th:last-child,.sheet td:last-child{padding-right:9px}
  .sheet td.state,.sheet th.state{padding-inline:6px}
  .sheet #filters button{padding-inline:6px}
  .sheet th.state{width:17%}
  .sheet th.scene{width:15%}
  .sheet .pill{padding-inline:4px;font-size:11px}
  .sheet .field input,.sheet .field textarea{padding-inline:7px;font-size:13px}
  .sheet #status{max-width:28%;font-size:12px}
  .sheet .state button{font-size:12px}
  .sheet .toolbar{gap:6px}
  .sheet .toolbar>button{padding-inline:12px}
}
@container editor (max-width:940px){
  .sheet .number .id{font-size:12px;letter-spacing:0;gap:2px}
  .sheet .number small,.sheet .context{font-size:11px}
  .sheet .scene h2,.sheet .original .item-copy{font-size:13px}
  .sheet .state button{font-size:11px}
  .sheet .state .choices{padding:2px}
  .sheet #filters button{font-size:12px;padding-inline:5px}
  .sheet .toolbar>button{padding-inline:9px;font-size:13px}
  .sheet td.state,.sheet th.state{padding-inline:3px}
  .sheet #status{max-width:23%}
  .sheet thead th{font-size:12px}
  .sheet th:first-child,.sheet td:first-child{padding-left:8px}
}
@container editor (max-width:810px){
  .sheet #tools{padding:10px 12px}
  .sheet #status{order:5;margin:0;text-align:left;max-width:none;width:100%;padding:0 4px}
  .sheet #filters{margin-right:auto}
  .sheet table,.sheet tbody{display:block}
  .sheet thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  .sheet tbody tr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-items:start;gap:10px 12px;padding:13px;
    position:relative;scroll-margin-top:calc(var(--bar-height) + 10px)}
  .sheet tbody tr+tr{border-top:1px solid var(--line)}
  .sheet tbody :is(td,th):nth-child(n){padding:0;border:0}
  .sheet tbody tr:is(:focus-within,.lookup-target) th{box-shadow:none}
  .sheet tbody tr:is(:focus-within,.lookup-target){box-shadow:inset 3px 0 var(--accent);background:var(--focus)}
  .sheet tbody .number:first-child{display:flex;align-items:center;gap:8px;grid-column:1/3}
  .sheet .number .id{font-size:13px}
  .sheet .number small,.sheet .context{font-size:12px}
  .sheet .scene{grid-column:1/3}
  .sheet .original{grid-column:3/5;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .sheet .original .item-copy{font-size:14px}
  .sheet .original:before{content:'当前文案';display:block;font-size:12px;color:var(--sub)}
  .sheet .state{grid-column:3/5;grid-row:1}
  .sheet .state button{font-size:13px;padding:4px 0}
  .sheet button.find{min-height:24px}
  .sheet .field-title{position:static;clip-path:none;width:auto;height:auto;font:500 13px/1.5 system-ui}
  .sheet .sheet-help{gap:5px 12px}
  .sheet #sheet-pane :is(input,textarea,button){scroll-margin-top:calc(var(--bar-height) + 28px)}
}
@container editor (max-width:630px){
  .sheet .toolbar{display:grid;grid-template-columns:1fr 1fr;gap:7px}
  .sheet #filters,.sheet #status{grid-column:1/-1}
  .sheet #filters{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));width:100%;gap:1px}
  .sheet #filters button{padding:4px 0;font-size:clamp(11px,3.5cqw,13px);line-height:18px}
  .sheet #filters .amount{display:block;margin-left:0}
  .sheet .field :is(input,textarea),.sheet .toolbar>button{font-size:15px;min-height:41px}
  .sheet .field :is(input,textarea){padding:9px 8px}
  .sheet tbody tr{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px}
  .sheet tbody .number:first-child{grid-column:1/-1}
  .sheet .scene,.sheet .original{grid-column:auto}
  .sheet .original{display:block}
  .sheet .state{grid-column:1/-1;grid-row:3}
  .sheet .state button{font-size:14px;padding:7px 0}
  .sheet .sheet-help span+span{display:none}
}
@media(max-width:980px){
  main.sheet{padding:14px 12px 12px}
  .sheet header{grid-template-columns:minmax(0,1fr) 130px;column-gap:18px}
  .sheet h1{font-size:21px}
}
@media(max-width:759px){
  main.sheet{grid-template-rows:auto auto minmax(0,1fr);padding:10px}
  .sheet header{display:block;margin-bottom:10px}
  .sheet h1{font-size:19px;margin:4px 0}
  .sheet header p{font-size:13px}
  .sheet .completion{text-align:left;margin-top:6px;display:flex;gap:12px;align-items:center}
  .sheet .track{margin:0;flex:1}
  .sheet .pane-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px}
  .sheet .pane-tabs button{font-size:14px;min-height:40px}
  .sheet .pane-tabs button:before{content:none}
  .sheet #splitter{display:none}
  .sheet .review-workspace{grid-template-columns:100%;grid-template-rows:100%}
  .sheet :is(#sheet-pane,#lookup){grid-area:1/1;scrollbar-gutter:auto}
  .sheet [data-active="sheet-pane"] #lookup,.sheet [data-active="lookup"] #sheet-pane{visibility:hidden}
}
@media(max-height:590px){
  .sheet #tools{position:static}
  .sheet thead th{top:0}
  .sheet #sheet-pane :is(input,textarea,button){scroll-margin-top:42px}
  .sheet header{max-height:20dvh}
}
</style>
</head>
<body>
<main>
  <header>
    <div class="brand" id="kind">协作确认</div>
    <h1 id="title">正在打开任务…</h1>
    <p id="description"></p>
  </header>
  <section id="tools" hidden>
    <div class="row spread"><strong id="count"></strong><span id="status" role="status" aria-live="polite"></span></div>
    <div class="track"><div id="fill"></div></div>
    <div class="row toolbar">
      <label for="author">填写人</label>
      <input id="author" aria-label="填写人姓名" placeholder="请填写姓名" maxlength="64" autocomplete="off">
      <select id="filter" aria-label="筛选条目"><option value="all">全部条目</option><option value="todo">只看未完成</option></select>
      <button id="draft" type="button">保存草稿</button>
      <button id="submit" type="button" class="primary">提交确认</button>
    </div>
  </section>
  <section id="list"></section>
</main>
<script>
(()=>{
  'use strict'
  const byId = id => document.getElementById(id)
  const list = byId('list'), author = byId('author'), filter = byId('filter')
  const endpoint = location.pathname + '/data'
  const token = location.hash.slice(1)
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
  const rows = new Map()
  let task, answers, revision, frame, timer, conflict = false
  let editing = 0, saved = 0, queue = Promise.resolve()

  function element(tag, cls, text) {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  function status(text, error = false) {
    byId('status').textContent = text
    byId('status').className = error ? 'error' : ''
  }
  function complete(item) {
    const a = answers[item.id]
    if (task.kind === 'language') return a.resolution === 'hide' || a.resolution === 'pending' || !!(a.key?.trim() && a.text?.trim())
    return a.decision === 'pass' || (a.decision === 'change' && !!a.comment?.trim())
  }
  function count() {
    if (task.kind === 'custom') return Object.keys(answers.custom?.data || {}).length ? 1 : 0
    return task.items.filter(complete).length
  }
  function progress() {
    const total = task.items.length || 1, n = count()
    if (task.kind === 'language') updateCounts()
    byId('count').textContent = (task.kind === 'language' ? '已处理 ' : '已完成 ') + n + ' / ' + total
    byId('fill').style.width = (100 * n / total) + '%'
  }
  function refreshRow(item) {
    const row = rows.get(item.id), ok = complete(item)
    if (!row.warn) {
      row.pill.textContent = ok ? '✓ 已完成' : '待填写'
      row.pill.classList.toggle('done', ok)
      return
    }
    const mode = answers[item.id].resolution
    for (const button of row.choices.children) button.setAttribute('aria-pressed', String(button.dataset.resolution === mode))
    row.pill.textContent = ok && mode === 'key' ? '✓' : ''
    row.pill.title = '已填 key'
    row.pill.hidden = !row.pill.textContent
    row.key.placeholder = mode === 'key' ? '填写 key' : '无需填写'
    for (const field of [row.key,row.text]) {
      field.disabled = task.readOnly || mode !== 'key'
      field.setAttribute('aria-required', String(mode === 'key'))
    }
    if (mode !== 'key') { row.warn.textContent = ''; return }
    const markers = text => (text.match(/\{\d+\}/g) || []).join(',')
    const text = answers[item.id].text || ''
    row.warn.textContent = markers(item.format || item.text) !== markers(text) ||
      /[{}]/.test(text.replace(/\{\d+\}/g,'')) ? '请核对文案中的占位符' : ''
  }
  function changed(item) {
    if (task.readOnly || conflict) return
    ++editing
    if (item) refreshRow(item)
    progress()
    status('等待保存…')
    byId('submit').textContent = '提交确认'
    clearTimeout(timer)
    timer = setTimeout(() => enqueue(false), 700)
  }
  // Serialize saves and snapshot the current form before waiting. A response never
  // replaces the editable DOM or reverts keystrokes made while a request was in flight.
  function enqueue(submitted) {
    if (conflict || task.readOnly) return
    if (submitted && task.kind !== 'language' && !author.value.trim()) {
      author.focus()
      status('请先填写姓名', true)
      return
    }
    if (submitted && count() !== (task.items.length || 1)) {
      if (task.kind === 'language') {
        panes.activate('sheet-pane')
        filterLanguage('todo')
        const first = rows.get(task.items.find(item => !complete(item)).id)
        const missing = first.key.value.trim() ? first.text : first.key
        missing.focus()
        status('请补全 key 和文案，或选择「不显示」「待定」', true)
      } else status(task.kind === 'custom' ? '请先在页面中填写内容' : '请先补全未完成的条目', true)
      return
    }
    clearTimeout(timer)
    const seq = editing
    const body = JSON.stringify({ author: task.kind === 'language' ? undefined : author.value.trim(), answers, submitted })
    queue = queue.then(async () => {
      if (conflict) return
      status(submitted ? '正在提交…' : '正在保存…')
      try {
        const response = await fetch(endpoint, { method: 'PUT', headers, body: JSON.stringify({ ...JSON.parse(body), revision }) })
        const next = await response.json()
        if (!response.ok) {
          if ([403,404,409].includes(response.status)) {
            conflict = true
            byId('draft').disabled = byId('submit').disabled = true
          }
          throw new Error(next.message || '保存失败，请重试')
        }
        revision = next.revision
        saved = seq
        if (editing !== seq) return
        status(submitted ? '✓ 已提交，发起人可查看结果' : '✓ 草稿已保存')
        byId('submit').textContent = submitted ? '再次提交' : '提交确认'
      } catch (e) {
        status(conflict ? e.message + '。请保留未提交内容，刷新后核对。' : '未保存 · ' + e.message, true)
      }
    })
  }

  function field(item, name, label, options = {}) {
    const wrap = element('label','field')
    wrap.append(element('span','field-title',label))
    const input = element(options.area ? 'textarea' : 'input', options.area ? 'multiline' : '')
    if (task.kind === 'language') {
      if (options.area) input.rows = 1
      input.setAttribute('aria-label', item.id + ' ' + label)
      input.setAttribute('aria-required', String(name === 'key' || name === 'text'))
    }
    input.value = answers[item.id][name] ?? ''
    input.maxLength = name === 'key' ? 128 : 4000
    input.placeholder = options.placeholder || ''
    input.autocomplete = 'off'
    input.disabled = task.readOnly
    input.addEventListener('input', () => {
      answers[item.id][name] = input.value
      changed(item)
    })
    wrap.append(input)
    return wrap
  }
${lookupScript}
${screenshotScript}
${languageEditor}
  function makeRow(item, index, body) {
    const a = answers[item.id] ||= {}
    const language = task.kind === 'language'
    const scene = element('div'), pill = element('span','pill')
    if (!language) scene.append(element('div','id',[item.id,item.page].filter(Boolean).join(' · ')))
    scene.append(element('h2','',item.scene))
    if (!language && item.text) scene.append(element('div','item-copy',item.text))
    if (item.params) scene.append(element('div','context',item.params))
    if (item.media) {
      const video = item.media.startsWith('data:video/')
      const media = element(video ? 'video' : 'img','media')
      if (video) { media.controls = true; media.preload = 'metadata' }
      else { media.alt = item.scene; media.loading = 'lazy' }
      media.src = item.media
      scene.append(media)
    }
    if (language) {
      addLanguageRow(item,index,body,scene,pill)
    } else {
      const card = element('article'), result = element('div','result')
      result.append(pill)
      rows.set(item.id,{card,pill})
      card.append(scene)
      const actions = element('div','row'), comment = field(item,'comment','修改意见',{ area:true, placeholder:'请说明需要调整的地方' })
      const options = [['pass','通过'],['change','需修改']]
      function sync() {
        options.forEach(([value],i) => actions.children[i].setAttribute('aria-pressed', String(a.decision === value)))
        comment.hidden = a.decision !== 'change'
      }
      for (const [value, label] of options) {
        const button = element('button','',label)
        button.disabled = task.readOnly
        button.onclick = () => {
          a.decision = value
          if (value === 'pass') { a.comment = ''; comment.querySelector('textarea').value = '' }
          sync()
          changed(item)
        }
        actions.append(button)
      }
      actions.append(result)
      card.append(actions, comment)
      sync()
      list.append(card)
    }
    refreshRow(item)
  }

  function customPage() {
    frame = element('iframe')
    frame.title = task.title
    frame.setAttribute('sandbox','allow-scripts')
    const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'unsafe-inline\';style-src \'unsafe-inline\';img-src data: blob:;media-src data: blob:;connect-src \'none\';form-action \'none\';base-uri \'none\';frame-src \'none\'">'
    const initial = JSON.stringify(answers.custom?.data || {}).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026')
    const bridge = '<scr'+'ipt>window.BayReview={data:' + initial + ',readOnly:' + task.readOnly +
      ',save(data){parent.postMessage({type:"save",data},"*")},submit(data){parent.postMessage({type:"submit",data},"*")}};<\/scr'+'ipt>'
    window.addEventListener('message', event => {
      if (event.source !== frame.contentWindow || event.origin !== 'null' || task.readOnly || conflict) return
      const msg = event.data
      if (!msg || !['submit','save'].includes(msg.type) || !msg.data || typeof msg.data !== 'object' || Array.isArray(msg.data)) return
      try {
        const json = JSON.stringify(msg.data)
        if (new Blob([json]).size > 262144) throw new Error()
        answers.custom = { data: JSON.parse(json) }
        changed()
        if (msg.type === 'submit') enqueue(true)
      } catch { status('请填写不超过 256 KiB 的 JSON 数据', true) }
    })
    frame.srcdoc = '<!doctype html><meta charset="utf-8">' + csp + bridge + task.html
    list.className = 'custom'
    list.append(frame)
  }
  async function load() {
    try {
      if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new Error('链接无效，请使用完整的分享链接')
      const response = await fetch(endpoint, { headers })
      if (!response.ok) throw new Error('链接无效或已停止分享')
      task = await response.json()
      answers = task.answers
      revision = task.revision
      byId('kind').textContent = ({ language:'多语言回填', effect:'效果确认', custom:'页面确认' })[task.kind] + ' · V' + task.version
      document.title = byId('title').textContent = task.title
      byId('description').textContent = task.description
      author.value = task.author
      author.disabled = task.readOnly
      author.oninput = () => changed()
      byId('tools').hidden = false
      byId('draft').hidden = byId('submit').hidden = task.readOnly
      byId('draft').onclick = () => enqueue(false)
      byId('submit').onclick = () => enqueue(true)
      if (task.submitted) byId('submit').textContent = '再次提交'
      status(task.readOnly ? '已锁定 · 仅可查看' : task.submitted ? '✓ 已提交' : '草稿自动保存，填完请提交确认')
      if (task.kind === 'custom') {
        filter.hidden = true
        customPage()
      } else {
        const body = task.kind === 'language' ? languageTable() : null
        task.items.forEach((item,index) => makeRow(item,index,body))
        const empty = element('p','empty',body ? '暂无符合筛选条件的条目' : '所有条目已完成')
        empty.hidden = true
        list.append(empty)
        if (!body) filter.onchange = () => {
          for (const item of task.items) rows.get(item.id).card.hidden = filter.value === 'todo' && complete(item)
          empty.hidden = filter.value !== 'todo' || task.items.some(item => !complete(item))
        }
      }
      progress()
    } catch (e) {
      byId('title').textContent = '暂时无法打开任务'
      byId('description').textContent = e.message
    }
  }
  window.addEventListener('beforeunload', e => {
    if (saved !== editing) { e.preventDefault(); e.returnValue = '' }
  })
  void load()
})()
</script></body></html>`
}
