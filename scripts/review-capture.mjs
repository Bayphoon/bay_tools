// Run locally on the BayTools host. Only the generated method body goes to UnityMCP.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const base = 'http://127.0.0.1:4319'
const readJson = async file => JSON.parse(await readFile(file, 'utf8'))
const slash = path => path.replaceAll('\\', '/')
function check(condition, message) {
  if (!condition) throw new Error(message)
}
async function request(path, options) {
  const response = await fetch(base + path, { redirect: 'error', ...options })
  const result = await response.json()
  check(response.ok, result.message || 'BayTools HTTP ' + response.status)
  return result
}
function reviewPath(id) {
  check(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id), '请使用任务 ID')
  return '/api/reviews/' + id
}

function match(task, items) {
  check(task.kind === 'language' && items?.length > 0, '需要多语言任务和节点清单')
  check(new Set(items.map(row => row.id)).size === items.length, '清单编号重复')
  for (const { id, text } of items) {
    const entry = task.items.find(item => item.id === id)
    check(entry && text && entry.text.replace(/^@@/, '') === text, '任务原文与清单不符 ' + id)
  }
}

async function prepare(id, planPath, project, output) {
  const task = await request(reviewPath(id))
  const plan = await readJson(planPath)
  match(task, plan.items)
  check(isAbsolute(project) && isAbsolute(output), '请使用项目和采集输出的绝对路径')
  const name = basename(output)
  check(/^[\w-]{1,80}$/.test(name), '采集名称仅支持字母、数字、下划线及短横线')
  const { panelPath, scrollPath, items } = plan
  const paths = items.map(row => row.path)
  check([panelPath, scrollPath, ...paths].every(p => typeof p === 'string' && p), '缺少 Unity 节点路径')
  const header = {
    projectAssets: slash(resolve(project, 'Assets')), panelPath, scrollPath, job: 'BayReview.' + name,
    prefix: slash(resolve(output)) + '-', paths, texts: items.map(row => row.text),
  }
  // Escape line separators which C# treats as newlines even inside ordinary string literals.
  const literal = value => JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g,
    ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'))
  const source = Object.entries(header).map(([key, value]) => {
    const expr = Array.isArray(value) ? 'new string[]{' + value.map(literal).join(',') + '}' : literal(value)
    return 'var ' + key + '=' + expr + ';\n'
  }).join('') + await readFile(new URL('./review-capture.cs.txt', import.meta.url), 'utf8')
  const snapshot = { id, version: task.version, items: items.map(({ id, text }) => ({ id, text })) }
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output + '.task.json', JSON.stringify(snapshot, null, 2), { flag: 'wx' })
  await writeFile(output + '.cs.txt', source, { flag: 'wx' })
  console.log('UnityMCP.execute_code 运行文件内容', output + '.cs.txt')
  console.log('读取结果', 'return SessionState.GetString("' + header.job + '","missing");')
}

export async function batches(output, snapshot, result) {
  const { status, width, height, frames } = result
  check(status === 'complete' && Array.isArray(frames) && frames.length, '采集未完成或未找到可见文案')
  check([width, height].every(n => Number.isSafeInteger(n) && n > 0), '无效屏幕尺寸')
  const seen = new Set()
  const images = new Set()
  const data = []
  for (const { index, boxes } of frames) {
    check([0, 1].includes(index) && !images.has(index) && Array.isArray(boxes) && boxes.length, '无效截图序号或空标注')
    images.add(index)
    const png = await readFile(output + '-' + index + '.png')
    check(png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      png.readUInt32BE(16) === width && png.readUInt32BE(20) === height, '截图格式或尺寸不匹配')
    const marks = boxes.map(box => {
      check(Array.isArray(box) && box.length === 5 && box.every(Number.isSafeInteger), '无效标注')
      const [i, left, top, right, bottom] = box
      check(!seen.has(i) && snapshot.items[i] && left >= 0 && top >= 0 &&
        right > left && right <= width && bottom > top && bottom <= height, '重复标注、编号错误或坐标越界')
      seen.add(i)
      const { id, text } = snapshot.items[i]
      return { id, text, x: left / width, y: top / height, width: (right - left) / width, height: (bottom - top) / height }
    })
    data.push({ version: snapshot.version, image: 'data:image/png;base64,' + png.toString('base64'), marks })
  }
  return data
}

async function attach(output, resultPath) {
  const snapshot = await readJson(output + '.task.json')
  const path = reviewPath(snapshot.id)
  const task = await request(path)
  check(snapshot.version === task.version, '任务版本已更新，请重新采集')
  match(task, snapshot.items)
  const data = await batches(output, snapshot, await readJson(resultPath))
  const { token } = await request('/api/session')
  const attached = new Set()
  for (const body of data) {
    const saved = await request(path + '/screenshots', {
      method: 'POST', headers: { origin: base, 'content-type': 'application/json', 'x-baytools-token': token },
      body: JSON.stringify(body),
    })
    saved.attached.forEach(id => attached.add(id))
    console.log('已关联', saved.attached.join(', '))
  }
  const missing = snapshot.items.filter(row => !attached.has(row.id))
  if (missing.length) console.log('本次未命中，保留原状', missing.map(row => row.id).join(', '))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action, ...args] = process.argv.slice(2)
  try {
    if (action === 'prepare' && args.length === 4) await prepare(...args)
    else if (action === 'attach' && args.length === 2) await attach(...args)
    else throw new Error('prepare <任务ID> <清单> <Unity项目目录> <输出前缀> 或 attach <输出前缀> <采集结果.json>')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
