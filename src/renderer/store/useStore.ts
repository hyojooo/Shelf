import { create } from 'zustand'
import type { Clip, ClipTab, Settings } from '../../shared/types'

export interface UpdateInfo {
  version: string
  notes: string
  /** 错误来源：check = 检查更新失败，download = 下载更新失败 */
  phase?: 'check' | 'download'
}

interface UIState {
  clips: Clip[]
  tab: ClipTab
  query: string
  selectedId: string | null
  previewId: string | null
  settings: Settings | null
  settingsOpen: boolean
  updateInfo: UpdateInfo | null
  updateStatus: string
  updatePercent: number
  toast: string | null
  setClips: (c: Clip[]) => void
  setTab: (t: ClipTab) => void
  setQuery: (q: string) => void
  select: (id: string | null) => void
  preview: (id: string | null) => void
  setSettings: (s: Settings) => void
  setSettingsOpen: (b: boolean) => void
  setUpdate: (info: UpdateInfo | null, status: string) => void
  setUpdatePercent: (percent: number) => void
  showToast: (msg: string) => void
  hideToast: () => void
}

export const useStore = create<UIState>((set) => ({
  clips: [],
  tab: 'all',
  query: '',
  selectedId: null,
  previewId: null,
  settings: null,
  settingsOpen: false,
  updateInfo: null,
  updateStatus: 'idle',
  updatePercent: 0,
  toast: null,
  setClips: (clips) =>
    set((state) => {
      const ids = new Set(clips.map((c) => c.id));
      return {
        clips,
        selectedId:
          state.selectedId && ids.has(state.selectedId)
            ? state.selectedId
            : null,
        previewId:
          state.previewId && ids.has(state.previewId)
            ? state.previewId
            : null,
      };
    }),
  setTab: (tab) => set({ tab }),
  setQuery: (query) => set({ query }),
  select: (selectedId) => set({ selectedId }),
  preview: (previewId) => set({ previewId }),
  setSettings: (settings) => set({ settings }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setUpdate: (updateInfo, updateStatus) => set({ updateInfo, updateStatus }),
  setUpdatePercent: (updatePercent) => set({ updatePercent }),
  showToast: (toast) => set({ toast }),
  hideToast: () => set({ toast: null }),
}))
