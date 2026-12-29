// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AdminReview, ReviewInput } from '../../shared/review'
import { reviewApi } from '../lib/api'
import { CreateReview } from './ReviewCreator'

const created = (input: ReviewInput): AdminReview => ({
  ...input,
  id: 'review-1',
  version: 1,
  revision: 1,
  author: '',
  submitted: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
  readOnly: false,
  link: null,
  expiresAt: null,
  completed: 0,
  total: input.items.length,
  answers: {},
  history: [],
  checks: {},
  cacheTime: null,
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('creates a language task from rows and maps Chinese TSV headers', async () => {
  const create = vi.spyOn(reviewApi, 'create').mockImplementation(async (input) => created(input))
  const onCreated = vi.fn()
  render(<CreateReview onCreated={onCreated} />)
  fireEvent.change(screen.getByLabelText('任务标题'), { target: { value: '赛季日历回填' } })
  fireEvent.change(screen.getByLabelText('使用场景'), { target: { value: '活动标题' } })
  fireEvent.change(screen.getByLabelText('当前文案'), { target: { value: '@@活动' } })
  fireEvent.change(screen.getByPlaceholderText(/编号/), { target: { value: '编号\t页面\t使用场景\t当前文案\t建议文案格式\t参数说明\t代码位置\nCAL-01\t日历\t活动标题\t@@活动\t活动\t\tCalendar.lua' } })
  fireEvent.click(screen.getByRole('button', { name: '导入并替换当前条目' }))
  fireEvent.click(screen.getByRole('button', { name: '创建任务' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const input = create.mock.calls[0]![0]
  expect(input.kind).toBe('language')
  expect(input.items[0]).toMatchObject({ id: 'CAL-01', page: '日历', scene: '活动标题', text: '@@活动', source: 'Calendar.lua' })
  expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'review-1' }))
})

it('creates an effect task without language-only format or params', async () => {
  const create = vi.spyOn(reviewApi, 'create').mockImplementation(async (input) => created(input))
  render(<CreateReview onCreated={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('任务类型'), { target: { value: 'effect' } })
  fireEvent.change(screen.getByLabelText('任务标题'), { target: { value: '动画效果确认' } })
  fireEvent.change(screen.getByLabelText('使用场景'), { target: { value: '入场动画' } })
  fireEvent.change(screen.getByLabelText('效果说明'), { target: { value: '镜头跟随角色移动' } })
  fireEvent.click(screen.getByRole('button', { name: '创建任务' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const item = create.mock.calls[0]![0].items[0]!
  expect(create.mock.calls[0]![0].kind).toBe('effect')
  expect(item).toMatchObject({ scene: '入场动画', text: '镜头跟随角色移动' })
  expect(item).not.toHaveProperty('format')
  expect(item).not.toHaveProperty('params')
})

it('loads the custom HTML example and submits source without rendering it', async () => {
  const create = vi.spyOn(reviewApi, 'create').mockImplementation(async (input) => created(input))
  render(<CreateReview onCreated={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('任务类型'), { target: { value: 'custom' } })
  fireEvent.change(screen.getByLabelText('任务标题'), { target: { value: '方案选择' } })
  fireEvent.click(screen.getByRole('button', { name: '载入示例' }))
  expect(screen.getByDisplayValue(/window.BayReview.submit/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '创建任务' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const input = create.mock.calls[0]![0]
  expect(input.kind).toBe('custom')
  expect(input.items).toEqual([])
  expect(input.html).toContain("choice: 'A'")
})
