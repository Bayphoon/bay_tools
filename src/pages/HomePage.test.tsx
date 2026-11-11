// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { JsonScratchpad, MarkdownScratchpad } from '../../shared/types'
import { localBridge } from '../lib/api'
import { useHomeJsonScratchpad, useHomeMarkdownScratchpad } from '../store/homeScratchpads'
import { HomePage } from './HomePage'

vi.mock('@monaco-editor/react', () => ({
  default: ({ language, value, onChange }: { language: string; value: string; onChange(value: string): void }) =>
    <textarea aria-label={language} value={value} onChange={(event) => onChange(event.currentTarget.value)} />,
  DiffEditor: () => null,
}))

const now = '2026-11-11T00:00:00.000Z'

afterEach(() => {
  cleanup()
  useHomeJsonScratchpad.setState(useHomeJsonScratchpad.getInitialState(), true)
  useHomeMarkdownScratchpad.setState(useHomeMarkdownScratchpad.getInitialState(), true)
  vi.restoreAllMocks()
})

it('saves additional JSON panes and Markdown in the two home scratchpads without opening tool files', async () => {
  let json: JsonScratchpad = {
    schemaVersion: 2, revision: 1, updatedAt: now, autoFormat: false,
    panes: [{ id: 'pane-1', title: 'JSON 1', text: '{"draft":true}', view: 'text' }],
  }
  let markdown: MarkdownScratchpad = {
    schemaVersion: 1, revision: 1, updatedAt: now, content: '', mode: 'source', tocOpen: false, syncScroll: true,
  }
  vi.spyOn(localBridge, 'getJsonScratchpad').mockImplementation(async () => json)
  vi.spyOn(localBridge, 'getMarkdownScratchpad').mockImplementation(async () => markdown)
  vi.spyOn(localBridge, 'updateJsonScratchpad').mockImplementation(async (draft) => {
    json = { ...draft, revision: draft.revision + 1 }
    return json
  })
  vi.spyOn(localBridge, 'updateMarkdownScratchpad').mockImplementation(async (draft) => {
    markdown = { ...draft, revision: draft.revision + 1 }
    return markdown
  })
  const createWorkspace = vi.spyOn(localBridge, 'createJsonWorkspace')
  const readWorkspace = vi.spyOn(localBridge, 'getJsonWorkspace')
  const createDocument = vi.spyOn(localBridge, 'createManagedMarkdownDocument')
  const readDocument = vi.spyOn(localBridge, 'getManagedMarkdownDocument')

  render(<HomePage />)
  fireEvent.click(await screen.findByRole('button', { name: /新增 JSON/ }))
  fireEvent.change(screen.getAllByRole('textbox', { name: 'json' })[1]!, { target: { value: '{"added":true}' } })
  fireEvent.click(screen.getByRole('button', { name: '文档编辑器' }))
  const text = await screen.findByRole('textbox', { name: 'markdown' })
  await waitFor(() => expect(json.panes.map((pane) => pane.text)).toEqual(['{"draft":true}', '{"added":true}']))

  fireEvent.change(text, { target: { value: '# 从主页编辑' } })
  fireEvent.click(screen.getByRole('button', { name: 'JSON 编辑器' }))
  await waitFor(() => expect(markdown.content).toBe('# 从主页编辑'))
  expect((await screen.findAllByRole('textbox', { name: 'json' }))[1]).toHaveProperty('value', '{"added":true}')
  expect(screen.queryByLabelText('选择 JSON 工作区')).toBeNull()

  expect(createWorkspace).not.toHaveBeenCalled()
  expect(readWorkspace).not.toHaveBeenCalled()
  expect(createDocument).not.toHaveBeenCalled()
  expect(readDocument).not.toHaveBeenCalled()
})
