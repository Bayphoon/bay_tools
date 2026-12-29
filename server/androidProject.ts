import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import type { CalendarCheck, CalendarInput } from '../shared/android.js'
import { type CalendarPlan, calendarModules } from './calendarCapture.js'
import { AppError, ConflictError } from './errors.js'
import { readJson } from './filesystem.js'
import type { ReviewStore } from './reviewStore.js'

const runGit = promisify(execFile)
const luaDir = 'Assets/Main/LuaScripts'
const slash = (path: string) => path.replaceAll('\\', '/')

function invalid(message: string): never {
  throw new AppError(400, 'ANDROID_PROJECT', message)
}

function inside(parent: string, file: string) {
  const path = relative(parent, file)
  return path && !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)
}

async function projectDirs(value: string) {
  if (typeof value !== 'string' || !isAbsolute(value) || /^[/\\]{2}/.test(value) || value.includes('\0')) {
    invalid('请选择本机 Unity 工程的绝对路径')
  }
  try {
    const project = await realpath(value)
    const root = await realpath(join(project, luaDir))
    if (inside(project, root) && (await stat(root)).isDirectory()
        && (await stat(join(project, 'ProjectSettings', 'ProjectVersion.txt'))).isFile()) return { project, root }
  } catch { /* Describe the expected layout rather than exposing system errors. */ }
  return invalid('请检查工程目录，应包含 ProjectSettings/ProjectVersion.txt 和 ' + luaDir)
}

function modulePath(path: string) {
  if (typeof path !== 'string') invalid('Lua 文件名格式不正确')
  const clean = slash(path.trim()).replace(/^Assets\/Main\/LuaScripts\//, '')
  // A require key uses "." and "/" interchangeably. Reject ambiguous keys and absolute paths.
  if (clean.length > 480 || !/^(?:[\p{L}\p{N}_-]+\/)*[\p{L}\p{N}_-]+\.lua$/u.test(clean)) {
    invalid('仅支持 ' + luaDir + ' 下的 .lua 相对路径')
  }
  return clean
}

export async function changedLuaFiles(project: string) {
  const dirs = await projectDirs(project)
  const { stdout } = await runGit('git', [
    '--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', dirs.project,
    'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', luaDir,
  ], { windowsHide: true, timeout: 20000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' })
    .catch(() => invalid('无法读取 Git 改动，请确认该工程是可用的 Git 工作区，或手动选择文件'))
  const files = new Set<string>()
  for (const entry of stdout.split('\0')) {
    const path = entry.slice(3)
    if (!path.startsWith(luaDir + '/') || !path.endsWith('.lua') || /[DU]/.test(entry.slice(0, 2))) continue
    files.add(path.slice(luaDir.length + 1))
  }
  return { files: [...files].sort() }
}

export interface LuaFile {
  file: string
  key: string
  data: Buffer
}

export async function loadLuaFiles(project: string, paths: string[]): Promise<LuaFile[]> {
  if (!Array.isArray(paths) || paths.length < 1 || paths.length > 60) invalid('请一次选择 1 至 60 个 Lua 文件')
  const { root } = await projectDirs(project)
  const result: LuaFile[] = []
  const names = new Set<string>()
  let total = 0
  for (const raw of paths) {
    const file = modulePath(raw)
    if (names.has(file.toLowerCase())) invalid('Lua 文件重复 ' + file)
    names.add(file.toLowerCase())
    const path = await realpath(join(root, file)).catch(() => invalid('找不到 Lua 文件 ' + file))
    if (!inside(root, path) || !path.endsWith('.lua')) invalid('文件不在 Lua 源码目录内 ' + file)
    const actual = slash(relative(root, path))
    if (actual !== file) invalid('路径大小写或链接与实际模块不一致，请使用 ' + actual)
    const meta = await stat(path)
    if (!meta.isFile() || !meta.size || meta.size > 1024 * 1024) invalid('Lua 文件必须非空且不超过 1 MiB ' + file)
    const data = await readFile(path)
    total += data.length
    if (data.length !== meta.size || data.includes(0) || data[0] === 0x1b || total > 8 * 1024 * 1024) {
      invalid('请使用稳定的 Lua 源文件，合计不超过 8 MiB')
    }
    try { new TextDecoder('utf-8', { fatal: true }).decode(data) }
    catch { invalid('文件不是 UTF-8 编码 ' + file) }
    result.push({ file, key: file.slice(0, -4), data })
  }
  return result
}

// Only the checked-in plan selects the UI path. Shared task fields are never interpolated into Lua.
export async function prepareCalendar(store: ReviewStore, input: CalendarInput) {
  const { project, reviewId, version } = input
  if (typeof reviewId !== 'string' || !Number.isSafeInteger(version)) invalid('请选择赛季日历多语言回填任务')
  const review = await store.admin(reviewId)
  if (review.version !== version) throw new ConflictError('任务版本已更新，请刷新列表后重新预检')
  if (review.kind !== 'language') invalid('需要多语言回填任务')
  const plan = await readJson<CalendarPlan>(join(process.cwd(), 'scripts', 'season-calendar.capture.json'))
  const texts = new Map(review.items.map(({ id, text }) => [id, text.replace(/^@@/, '')]))
  const different = plan.items.filter(item => texts.get(item.id) !== item.text)
  if (different.length) invalid('任务与赛季日历清单不匹配，请核对编号和原文 ' + different.map(row => row.id).join('、'))
  const modules = await loadLuaFiles(project, calendarModules.map(key => key + '.lua'))
  const hash = createHash('sha256').update(JSON.stringify([resolve(project), reviewId, version, plan]))
  for (const { file, data } of modules) hash.update(JSON.stringify([file, data.length])).update(data)
  const covered = new Set(review.screenshots?.flatMap(shot => shot.marks.map(mark => mark.id)))
  const check: CalendarCheck = {
    files: modules.map(m => m.file),
    items: plan.items.map(({ id, text }) => ({ id, text })),
    digest: hash.digest('hex'),
    existing: plan.items.filter(item => covered.has(item.id)).length,
  }
  return { check, modules, plan }
}
