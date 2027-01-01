import { create } from 'zustand'
import { messages, setLocale, type Messages } from '@shared/i18n'
import type { InvokeChannel, InvokeMap, LauncherState, ProgressInfo } from '@shared/ipc'

/** Speed samples kept for the chart: about one per second. */
const SPEED_SAMPLES = 60

const PLAY_OPTIONS_KEY = 'play-options'

function readPlayOptions(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(PLAY_OPTIONS_KEY) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

export type Screen = 'ports' | 'servers'

interface LauncherStore {
  state: LauncherState | null
  /** progresso separado do estado: só quem lê progresso re-renderiza a cada tick */
  progress: ProgressInfo | null
  /** latest download speeds (bytes/s), oldest first */
  speeds: number[]
  /** chosen way to open each port (index in playOptions) */
  playOption: Record<string, number>
  setPlayOption(id: string, option: number): void
  /** which screen shows once the game is ready */
  screen: Screen
  setScreen(screen: Screen): void
  /** server picked in the Servers screen */
  chosenServer: string | null
  setChosenServer(id: string): void
  drawerOpen: boolean
  actionError: string | null
  /** versão escolhida no seletor de cada provider (só da tela; o main não guarda) */
  chosenVersion: Record<string, string>
  setChosenVersion(id: string, tag: string): void
  setDrawer(open: boolean): void
  clearActionError(): void
  act<C extends InvokeChannel>(channel: C, ...args: InvokeMap[C]['args']): Promise<InvokeMap[C]['ret'] | undefined>
}

export const useLauncher = create<LauncherStore>((set) => ({
  state: null,
  progress: null,
  speeds: [],
  playOption: readPlayOptions(),
  setPlayOption: (id, option) =>
    set((s) => {
      const playOption = { ...s.playOption, [id]: option }
      localStorage.setItem(PLAY_OPTIONS_KEY, JSON.stringify(playOption))
      return { playOption }
    }),
  screen: 'ports',
  setScreen: (screen) => set({ screen, actionError: null }),
  chosenServer: null,
  setChosenServer: (id) => set({ chosenServer: id }),
  drawerOpen: false,
  actionError: null,
  chosenVersion: {},
  setChosenVersion: (id, tag) => set((s) => ({ chosenVersion: { ...s.chosenVersion, [id]: tag } })),
  setDrawer: (open) => set({ drawerOpen: open }),
  clearActionError: () => set({ actionError: null }),
  async act(channel, ...args) {
    set({ actionError: null })
    const r = await window.launcher.invoke(channel, ...args)
    if (!r.ok) {
      set({ actionError: r.error })
      return undefined
    }
    return r.data
  }
}))

/** Liga o store ao processo principal. Devolve a função de limpeza. */
export function connectLauncher(): () => void {
  const offState = window.launcher.on('state:changed', (state) => {
    applyLocale(state)
    useLauncher.setState({ state, progress: state.progress ?? useLauncher.getState().progress })
  })
  const offProgress = window.launcher.on('download:progress', (progress) =>
    useLauncher.setState((s) => ({
      progress,
      speeds: s.state?.phase === 'downloading' || s.state?.phase === 'verifying' ? [...s.speeds, progress.speed].slice(-SPEED_SAMPLES) : s.speeds
    }))
  )
  void window.launcher.invoke('state:get').then((r) => {
    if (r.ok) {
      applyLocale(r.data)
      useLauncher.setState({ state: r.data, progress: r.data.progress })
    }
  })
  return () => {
    offState()
    offProgress()
  }
}

/** Idioma vem do main junto com o estado: formatadores (format.ts) e o <html lang> seguem. */
function applyLocale(state: LauncherState): void {
  setLocale(state.locale)
  document.documentElement.lang = state.locale
}

/** Textos no idioma da tela; o componente re-renderiza quando o idioma muda. */
export function useT(): Messages {
  return messages[useLauncher((s) => s.state?.locale ?? 'en')]
}
