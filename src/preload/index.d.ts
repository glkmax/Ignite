import type { LauncherAPI } from '../shared/ipc'

declare global {
  interface Window {
    launcher: LauncherAPI
  }
}

export {}
