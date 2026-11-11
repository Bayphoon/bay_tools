import { create } from 'zustand'
import { ApiError, localBridge } from '../lib/api'

type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict'

interface ScratchpadState<T> {
  draft?: T
  loading: boolean
  status: SaveStatus
  error?: string
  load(replace?: boolean): Promise<void>
  update(change: (draft: T) => Partial<T>): void
  save(): Promise<void>
}

function createScratchpad<T extends { revision: number; updatedAt: string }>(read: () => Promise<T>, write: (draft: T) => Promise<T>) {
  return create<ScratchpadState<T>>((set, get) => {
    let timer: number | undefined
    let writing: Promise<void> | undefined
    let dirty = false

    const cancelTimer = () => {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = undefined
    }

    const schedule = () => {
      cancelTimer()
      timer = window.setTimeout(() => { void get().save() }, 500)
    }

    return {
      loading: false,
      status: 'idle',
      load: async (replace = false) => {
        const state = get()
        if (state.loading || writing || (state.draft && !replace)) return
        cancelTimer()
        set({ loading: true, error: undefined })
        try {
          const draft = await read()
          dirty = false
          set({ draft, status: 'idle' })
        } catch (value) {
          set({ error: value instanceof Error ? value.message : '读取草稿失败' })
        } finally {
          set({ loading: false })
        }
      },
      update: (change) => {
        const { draft, loading, status } = get()
        if (!draft || loading) return
        dirty = true
        if (status === 'conflict') set({ draft: { ...draft, ...change(draft) } })
        else {
          set({ draft: { ...draft, ...change(draft) }, status: 'pending', error: undefined })
          schedule()
        }
      },
      save: () => {
        cancelTimer()
        if (writing) return writing
        const { draft, loading, status } = get()
        if (!draft || !dirty || loading || status === 'conflict') return Promise.resolve()
        dirty = false
        set({ status: 'saving', error: undefined })
        writing = write(draft).then((saved) => {
          set((state) => ({
            draft: dirty ? { ...state.draft!, revision: saved.revision, updatedAt: saved.updatedAt } : saved,
            status: dirty ? 'pending' : 'saved',
          }))
          if (dirty) schedule()
        }).catch((value) => {
          dirty = true
          cancelTimer()
          set({
            status: value instanceof ApiError && value.status === 409 ? 'conflict' : 'error',
            error: value instanceof Error ? value.message : '保存草稿失败',
          })
        }).finally(() => { writing = undefined })
        return writing
      },
    }
  })
}

export const useHomeJsonScratchpad = createScratchpad(() => localBridge.getJsonScratchpad(), (draft) => localBridge.updateJsonScratchpad(draft))
export const useHomeMarkdownScratchpad = createScratchpad(() => localBridge.getMarkdownScratchpad(), (draft) => localBridge.updateMarkdownScratchpad(draft))
