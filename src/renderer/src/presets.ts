import type { GridColumns } from './components/TopBar'
import type { SavedTerminalItem } from './components/WelcomeScreen'

export interface WorkspacePreset {
  id: string
  name: string
  savedAt: number
  gridCols: GridColumns
  sessions: SavedTerminalItem[]
}

const PRESETS_STORAGE_KEY = 'mission-control:presets'

export function loadPresets(): WorkspacePreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as WorkspacePreset[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.sessions))
  } catch {
    return []
  }
}

export function savePresets(presets: WorkspacePreset[]): void {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets))
  } catch {
    // Ignore storage quota errors
  }
}
