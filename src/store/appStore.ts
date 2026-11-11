import { create } from 'zustand'
import type { AppSettings, CodeCardLibrary, ConfigTableState, JsonFolder, JsonWorkspaceSummary, LanguageSourceSummary, ManagedMarkdownLibrary, MarkdownSourceTree } from '../../shared/types'
import { localBridge } from '../lib/api'

interface AppState {
  ready: boolean
  loading: boolean
  error?: string
  settings?: AppSettings
  jsonFolders: JsonFolder[]
  jsonWorkspaces: JsonWorkspaceSummary[]
  languageSources: LanguageSourceSummary[]
  markdownTrees: MarkdownSourceTree[]
  managedMarkdown?: ManagedMarkdownLibrary
  codeCards?: CodeCardLibrary
  configTables?: ConfigTableState
  markdownDirty: boolean
  fileWorkbenchDirty: boolean
  bootstrap(): Promise<void>
  refreshJson(): Promise<void>
  refreshLanguages(): Promise<void>
  refreshMarkdown(): Promise<void>
  refreshManagedMarkdown(): Promise<void>
  refreshCodeCards(): Promise<void>
  refreshConfigTables(): Promise<void>
  saveSettings(settings: AppSettings): Promise<void>
  setMarkdownDirty(value: boolean): void
  setFileWorkbenchDirty(value: boolean): void
}

export const useAppStore = create<AppState>((set) => {
  return {
    ready: false,
    loading: false,
    jsonFolders: [],
    jsonWorkspaces: [],
    languageSources: [],
    markdownTrees: [],
    markdownDirty: false,
    fileWorkbenchDirty: false,
    bootstrap: async () => {
      set({ loading: true, error: undefined })
      try {
        const [settings, jsonFolders, jsonWorkspaces, languageSources, markdownTrees, managedMarkdown, codeCards, configTables] = await Promise.all([
          localBridge.getSettings(),
          localBridge.listJsonFolders(),
          localBridge.listJsonWorkspaces(),
          localBridge.listLanguageSources(),
          localBridge.scanMarkdownSources(),
          localBridge.getManagedMarkdownLibrary(),
          localBridge.getCodeCardLibrary(),
          localBridge.getConfigTableState(),
        ])
        set({ ready: true, loading: false, settings, jsonFolders, jsonWorkspaces, languageSources, markdownTrees, managedMarkdown, codeCards, configTables })
      } catch (error) {
        set({ ready: true, loading: false, error: error instanceof Error ? error.message : '初始化失败' })
      }
    },
    refreshJson: async () => {
      const [jsonFolders, jsonWorkspaces] = await Promise.all([localBridge.listJsonFolders(), localBridge.listJsonWorkspaces()])
      set({ jsonFolders, jsonWorkspaces })
    },
    refreshLanguages: async () => set({ languageSources: await localBridge.listLanguageSources() }),
    refreshMarkdown: async () => set({ markdownTrees: await localBridge.scanMarkdownSources() }),
    refreshManagedMarkdown: async () => set({ managedMarkdown: await localBridge.getManagedMarkdownLibrary() }),
    refreshCodeCards: async () => set({ codeCards: await localBridge.getCodeCardLibrary() }),
    refreshConfigTables: async () => set({ configTables: await localBridge.getConfigTableState() }),
    saveSettings: async (settings) => set({ settings: await localBridge.updateSettings(settings) }),
    setMarkdownDirty: (markdownDirty) => set({ markdownDirty }),
    setFileWorkbenchDirty: (fileWorkbenchDirty) => set({ fileWorkbenchDirty }),
  }
})
