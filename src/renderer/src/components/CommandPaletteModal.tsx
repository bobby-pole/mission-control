import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookmarkPlus,
  Columns2,
  FileText,
  Folder,
  Layers,
  Maximize2,
  Palette,
  Plus,
  Radio,
  Search,
  Terminal
} from 'lucide-react'
import type { ProjectEntry, RemoteControlStatus } from '@shared/types'
import type { WorkspacePreset } from '../presets'
import type { TerminalSession } from './TerminalCard'

interface PaletteItem {
  id: string
  group: 'Otwarte sesje' | 'Presety' | 'Akcje' | 'Projekty (agy)'
  label: string
  hint?: string
  icon: React.ReactNode
  run: () => void
}

interface CommandPaletteModalProps {
  isOpen: boolean
  sessions: TerminalSession[]
  presets: WorkspacePreset[]
  projects: ProjectEntry[]
  activeSessionId: string | null
  remoteStatus: RemoteControlStatus
  onClose: () => void
  onSelectSession: (id: string) => void
  onApplyPreset: (preset: WorkspacePreset) => void
  onOpenProject: (project: ProjectEntry) => void
  onNewTerminal: () => void
  onOpenHandoff: (id: string) => void
  onSavePreset: () => void
  onToggleGridCols: () => void
  onToggleFocus: () => void
  onToggleRemote: () => void
  onOpenAppearance: () => void
}

export function CommandPaletteModal({
  isOpen,
  sessions,
  presets,
  projects,
  activeSessionId,
  remoteStatus,
  onClose,
  onSelectSession,
  onApplyPreset,
  onOpenProject,
  onNewTerminal,
  onOpenHandoff,
  onSavePreset,
  onToggleGridCols,
  onToggleFocus,
  onToggleRemote,
  onOpenAppearance
}: CommandPaletteModalProps): React.JSX.Element | null {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setQuery('')
    setActiveIndex(0)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [isOpen])

  const allItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = []

    for (const s of sessions) {
      items.push({
        id: `session:${s.id}`,
        group: 'Otwarte sesje',
        label: s.title,
        hint: s.collapsed ? `${s.profile} • zwinięty` : s.profile,
        icon: <Terminal className="h-3.5 w-3.5 text-[#7aa2f7]" />,
        run: () => onSelectSession(s.id)
      })
    }

    for (const p of presets) {
      items.push({
        id: `preset:${p.id}`,
        group: 'Presety',
        label: p.name,
        hint: `${p.sessions.length} terminali`,
        icon: <Layers className="h-3.5 w-3.5 text-[#bb9af7]" />,
        run: () => onApplyPreset(p)
      })
    }

    items.push({
      id: 'action:new',
      group: 'Akcje',
      label: 'Nowy terminal',
      hint: '⌘T',
      icon: <Plus className="h-3.5 w-3.5 text-[#9ece6a]" />,
      run: onNewTerminal
    })

    if (activeSessionId) {
      items.push({
        id: 'action:handoff',
        group: 'Akcje',
        label: 'Session Handoff dla aktywnej karty',
        hint: 'Ollama → Obsidian',
        icon: <FileText className="h-3.5 w-3.5 text-[#7dcfff]" />,
        run: () => onOpenHandoff(activeSessionId)
      })
    }

    if (sessions.length > 0) {
      items.push({
        id: 'action:save-preset',
        group: 'Akcje',
        label: 'Zapisz obecny układ jako preset',
        icon: <BookmarkPlus className="h-3.5 w-3.5 text-[#e0af68]" />,
        run: onSavePreset
      })
      items.push({
        id: 'action:toggle-cols',
        group: 'Akcje',
        label: 'Przełącz siatkę 1 / 2 kolumny',
        icon: <Columns2 className="h-3.5 w-3.5 text-[#a9b1d6]" />,
        run: onToggleGridCols
      })
      items.push({
        id: 'action:toggle-focus',
        group: 'Akcje',
        label: 'Przełącz tryb Focus',
        hint: '⌘⇧F',
        icon: <Maximize2 className="h-3.5 w-3.5 text-[#a9b1d6]" />,
        run: onToggleFocus
      })
    }

    items.push({
      id: 'action:appearance',
      group: 'Akcje',
      label: 'Wygląd: motywy Retro NASA, galeria tła i dźwięki',
      icon: <Palette className="h-3.5 w-3.5 text-[#ffb000]" />,
      run: onOpenAppearance
    })

    items.push({
      id: 'action:remote',
      group: 'Akcje',
      label: remoteStatus.running
        ? 'Zatrzymaj agy Remote Control'
        : 'Uruchom agy Remote Control (mac-studio)',
      hint: remoteStatus.running ? 'Online' : 'Offline',
      icon: (
        <Radio
          className={[
            'h-3.5 w-3.5',
            remoteStatus.running ? 'text-[#9ece6a]' : 'text-[#787c99]'
          ].join(' ')}
        />
      ),
      run: onToggleRemote
    })

    for (const proj of projects) {
      items.push({
        id: `project:${proj.path}`,
        group: 'Projekty (agy)',
        label: proj.name,
        hint: 'Otwórz w agy',
        icon: <Folder className="h-3.5 w-3.5 text-[#7aa2f7]/80" />,
        run: () => onOpenProject(proj)
      })
    }

    return items
  }, [
    sessions,
    presets,
    projects,
    activeSessionId,
    remoteStatus.running,
    onSelectSession,
    onApplyPreset,
    onOpenProject,
    onNewTerminal,
    onOpenHandoff,
    onSavePreset,
    onToggleGridCols,
    onToggleFocus,
    onToggleRemote,
    onOpenAppearance
  ])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allItems
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint?.toLowerCase().includes(q) ?? false)
    )
  }, [allItems, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  if (!isOpen) return null

  const execute = (item?: PaletteItem): void => {
    if (!item) return
    onClose()
    item.run()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-20 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="mc-pixel-card flex w-full max-w-xl flex-col overflow-hidden border-2 p-[2px]"
        style={{
          backgroundColor: 'var(--mc-surface-solid)',
          borderColor: 'var(--mc-border-strong)',
          color: 'var(--mc-text)'
        }}
      >
        <div
          className="flex items-center gap-2.5 border-b-2 px-3.5 py-2.5"
          style={{
            backgroundColor: 'var(--mc-title-active-bg)',
            borderColor: 'var(--mc-border)',
            color: 'var(--mc-title-active-fg)'
          }}
        >
          <Search className="h-4 w-4" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActiveIndex((i) =>
                  filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
                )
              } else if (e.key === 'Enter') {
                e.preventDefault()
                execute(filtered[activeIndex])
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              }
            }}
            placeholder="Szukaj sesji, presetów, akcji lub projektów..."
            className="w-full bg-transparent text-xs font-bold outline-none placeholder:opacity-65"
            style={{ color: 'var(--mc-title-active-fg)' }}
          />
          <kbd
            className="border px-1.5 py-0.5 text-[10px] font-bold"
            style={{
              borderColor: 'var(--mc-border)',
              backgroundColor: 'var(--mc-surface)',
              color: 'var(--mc-text)'
            }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.map((item, idx) => {
            const isHighlighted = idx === activeIndex
            const prevGroup = idx > 0 ? filtered[idx - 1].group : null
            const showGroup = item.group !== prevGroup

            return (
              <div key={item.id}>
                {showGroup && (
                  <div
                    className="px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: 'var(--mc-text-muted)' }}
                  >
                    {item.group}
                  </div>
                )}
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => execute(item)}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs transition-colors"
                  style={{
                    backgroundColor: isHighlighted ? 'var(--mc-title-active-bg)' : 'transparent',
                    color: isHighlighted ? 'var(--mc-title-active-fg)' : 'var(--mc-text)'
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {item.icon}
                    <span className="truncate font-bold">{item.label}</span>
                  </span>
                  {item.hint && (
                    <span className="shrink-0 font-mono text-[10px] opacity-75">
                      {item.hint}
                    </span>
                  )}
                </button>
              </div>
            )
          })}

          {filtered.length === 0 && (
            <div className="px-4 py-8 text-center text-xs" style={{ color: 'var(--mc-text-muted)' }}>
              Brak pasujących wyników
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
