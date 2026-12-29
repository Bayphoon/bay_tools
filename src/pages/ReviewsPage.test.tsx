// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { AdminReview } from '../../shared/review'
import { reviewApi } from '../lib/api'
import { ReviewsPage } from './ReviewsPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('refreshes screenshots without a revision change and highlights only the selected row on a shared image', async () => {
  // jsdom has no native dialog methods.
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) { this.open = true },
    close(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')) },
  })
  const review: AdminReview = {
    kind: 'language', id: 'fixture', title: '日历', description: '', version: 1, revision: 1, author: '',
    updatedAt: '2026-01-01T00:00:00.000Z', submitted: false, readOnly: false, link: null, expiresAt: null,
    completed: 0, total: 3, answers: {}, history: [], checks: {}, cacheTime: null,
    items: ['A', 'B', 'C'].map(id => ({ id, text: '@@活动', scene: '活动标题' })),
  }
  vi.spyOn(reviewApi, 'list').mockResolvedValue({ tasks: [review], bind: null, addresses: [], warning: null })
  const detail = vi.spyOn(reviewApi, 'get').mockResolvedValue(review)
  render(<MemoryRouter initialEntries={['/reviews/fixture']}>
    <Routes><Route path="/reviews/:id" element={<ReviewsPage />} /></Routes>
  </MemoryRouter>)
  await screen.findByText('截图 0/3')
  expect(screen.getByRole('link', { name: '安卓采集' }).getAttribute('href')).toBe('/android?review=fixture')
  expect(screen.queryByText('截图')).toBeNull()
  fireEvent.click(screen.getByText('更新内容'))
  fireEvent.change(screen.getByLabelText('标题'), { target: { value: '日历未保存草稿' } })
  const image = 'data:image/png;base64,AAAA'
  detail.mockResolvedValue({ ...review, screenshots: [{ image, marks: [
    { id: 'C', x: 0.5, y: 0.25, width: 0.125, height: 0.25 },
    { id: 'A', x: 0.125, y: 0.5, width: 0.25, height: 0.125 },
  ] }] })
  fireEvent.click(screen.getByText('刷新任务与校验'))
  await screen.findByText('截图 2/3')
  expect(screen.getByDisplayValue('日历未保存草稿')).toBeTruthy()
  expect(screen.queryByLabelText('B 查看截图')).toBeNull()
  expect(screen.getByText('编号 / 场景').nextElementSibling?.textContent).toBe('截图')
  expect(screen.getByText('B').parentElement?.nextElementSibling?.textContent).toBe('—')
  const thumbnail = screen.getByLabelText('A 查看截图')
  expect(thumbnail.textContent).toBe('')
  expect(screen.getByText('A').parentElement?.nextElementSibling?.contains(thumbnail)).toBe(true)
  const preview = thumbnail.querySelector('img')!
  expect(preview.src).toBe(image)
  Object.defineProperties(preview, { naturalWidth: { value: 800 }, naturalHeight: { value: 1200 } })
  fireEvent.load(preview)
  const frame = preview.parentElement!
  expect(parseFloat(frame.style.height)).toBeGreaterThan(100)
  expect(parseFloat(frame.style.top)).toBeLessThan(0)
  expect(frame.querySelector<HTMLElement>('.review-capture-mark')?.style.left).toBe('12.5%')
  fireEvent.click(preview)
  const dialog = screen.getByRole('dialog')
  expect(dialog.querySelector('img')?.src).toBe(image)
  expect(dialog.querySelectorAll('.review-capture-mark')).toHaveLength(1)
  expect(dialog.querySelector<HTMLElement>('.review-capture-mark')?.style).toMatchObject({
    left: '12.5%', top: '50%', width: '25%', height: '12.5%',
  })
  fireEvent.click(screen.getByText('查看原图'))
  expect(dialog.querySelector('.review-capture-frame.original')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('关闭截图'))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByLabelText('C 查看截图'))
  expect(screen.getByRole('dialog').querySelector<HTMLElement>('.review-capture-mark')?.style.left).toBe('50%')
  fireEvent.click(screen.getByLabelText('关闭截图'))
  fireEvent.click(screen.getByText('取消'))
  fireEvent.click(screen.getByText('更新内容'))
  const rows = screen.getByLabelText(/条目 JSON/) as HTMLTextAreaElement
  expect(JSON.parse(rows.value)).toEqual(review.items)
})
