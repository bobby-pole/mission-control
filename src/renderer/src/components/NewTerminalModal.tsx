import { useEffect, useMemo, useRef, useState } from 'react'
import { Folder, FolderOpen, GitBranch, Home, Search, X } from 'lucide-react'
import type { LaunchProfile, ProjectEntry } from '@shared/types'
import { PROFILE_META } from '../theme'

interface NewTerminalModalProps {
  isOpen: boolean
  projects: ProjectEntry[]
  projectsError?: string
  homeDir: string
  onClose: () => void
  onCreate: (opts: {
    title: string
    cwd: string
    profile: LaunchProfile
    customCommand?: string
  }) => void
}

const PROFILES: LaunchProfile[] = ['agy', 'agy-remote', 'claude', 'codex', 'zsh', 'custom']

export function NewTerminalModal({
  isOpen,
  projects,
  projectsError,
  homeDir,
  onClose,
  onCreate
}: NewTerminalModalProps): React.JSX.Element | null {
  const [query, setQuery] = useState('')
  const [selectedPath, setSelectedPath] = useState<string>('')
  const [selectedTitle, setSelectedTitle] = useState<string>('')
  const [customPicked, setCustomPicked] = useState(false)
  const [profile, setProfile] = useState<LaunchProfile>('agy')
  const [customCommand, setCustomCommand] = useState('')
  const searchRef = useRef<HTMLInputElement | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return projects
    return projects.filter((p) => p.name.toLowerCase().includes(q))
  }, [projects, query])

  useEffect(() => {
    if (!isOpen) return
    setQuery('')
    setCustomCommand('')
    setCustomPicked(false)
    if (projects.length > 0) {
      setSelectedPath(projects[0].path)
      setSelectedTitle(projects[0].name)
    } else {
      setSelectedPath(homeDir)
      setSelectedTitle('zsh (~)')
    }
    const t = setTimeout(() => {
      searchRef.current?.focus()
    }, 40)
    return () => clearTimeout(t)
    // Only reset search/selection when modal opens, not when projects array refreshes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  // If projects finished loading after modal opened and nothing was selected yet, select first project
  useEffect(() => {
    if (!isOpen || selectedPath) return
    if (projects.length > 0) {
      setSelectedPath(projects[0].path)
      setSelectedTitle(projects[0].name)
    }
  }, [isOpen, projects, selectedPath])

  // Keep selection aligned with search filter ONLY when user hasn't picked a custom/~/ path
  useEffect(() => {
    if (!isOpen || customPicked) return
    if (filtered.length > 0 && !filtered.some((p) => p.path === selectedPath)) {
      setSelectedPath(filtered[0].path)
      setSelectedTitle(filtered[0].name)
    }
  }, [filtered, isOpen, selectedPath, customPicked])

  if (!isOpen) return null

  const handleBrowse = async (): Promise<void> => {
    const picked = await window.missionControl.browseDirectory()
    if (!picked) return
    const parts = picked.split('/').filter(Boolean)
    setCustomPicked(true)
    setSelectedPath(picked)
    setSelectedTitle(parts[parts.length - 1] || picked)
  }

  const handleSubmit = (e?: React.FormEvent): void => {
    e?.preventDefault()
    const cwd = selectedPath || homeDir
    const fallbackTitle =
      profile === 'custom' && customCommand.trim()
        ? customCommand.trim().split(/\s+/).slice(0, 2).join(' ')
        : selectedTitle || 'terminal'
    onCreate({
      title: selectedTitle || fallbackTitle,
      cwd,
      profile,
      customCommand: profile === 'custom' ? customCommand.trim() : undefined
    })
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="mc-pixel-card flex w-full max-w-lg flex-col overflow-hidden border-2 p-[2px]"
        style={{
          backgroundColor: 'var(--mc-surface-solid)',
          borderColor: 'var(--mc-border-strong)',
          color: 'var(--mc-text)'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b-2 px-3 py-2"
          style={{
            backgroundColor: 'var(--mc-title-active-bg)',
            borderColor: 'var(--mc-border)',
            color: 'var(--mc-title-active-fg)'
          }}
        >
          <h2 className="text-xs font-bold uppercase tracking-wider">Nowy terminal</h2>
          <button
            type="button"
            onClick={onClose}
            className="mc-pixel-btn border p-0.5"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-4 p-4">
          {/* Profile Selector */}
          <div>
            <label
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              Profil startowy
            </label>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {PROFILES.map((item) => {
                const active = profile === item
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setProfile(item)}
                    className="mc-pixel-btn border px-2 py-1.5 font-mono text-xs font-bold transition-colors"
                    style={{
                      borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border-strong)',
                      backgroundColor: active ? 'var(--mc-accent)' : 'var(--mc-chrome)',
                      color: active ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
                    }}
                  >
                    {PROFILE_META[item].label}
                  </button>
                )
              })}
            </div>

            {profile === 'custom' && (
              <input
                type="text"
                value={customCommand}
                onChange={(e) => setCustomCommand(e.target.value)}
                placeholder="np. ssh root@vps albo pnpm dev"
                className="mc-pixel-inset mt-2 w-full border px-3 py-2 font-mono text-xs outline-none"
                style={{
                  borderColor: 'var(--mc-border-strong)',
                  backgroundColor: 'var(--mc-bg)',
                  color: 'var(--mc-text)'
                }}
              />
            )}
          </div>

          {/* Directory Picker */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--mc-text-muted)' }}
              >
                Katalog roboczy
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustomPicked(true)
                    setSelectedPath(homeDir)
                    setSelectedTitle('home (~)')
                  }}
                  className="flex items-center gap-1 text-[11px] font-bold hover:underline"
                  style={{ color: 'var(--mc-accent-2)' }}
                >
                  <Home className="h-3 w-3" />
                  <span>~/</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleBrowse()}
                  className="flex items-center gap-1 text-[11px] font-bold hover:underline"
                  style={{ color: 'var(--mc-accent)' }}
                >
                  <FolderOpen className="h-3 w-3" />
                  <span>Inny…</span>
                </button>
              </div>
            </div>

            <div className="relative mb-2">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: 'var(--mc-text-muted)' }}
              />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setCustomPicked(false)
                  setQuery(e.target.value)
                }}
                placeholder="Filtruj projekty z Projects/..."
                className="mc-pixel-inset w-full border py-1.5 pl-8 pr-3 text-xs outline-none placeholder:opacity-70"
                style={{
                  borderColor: 'var(--mc-border-strong)',
                  backgroundColor: 'var(--mc-surface)',
                  color: 'var(--mc-text)'
                }}
              />
            </div>

            <div
              className="mc-pixel-inset max-h-52 min-h-[110px] overflow-y-auto border p-1"
              style={{
                borderColor: 'var(--mc-border-strong)',
                backgroundColor: 'var(--mc-chrome)'
              }}
            >
              {filtered.map((proj) => {
                const active = selectedPath === proj.path
                return (
                  <button
                    key={proj.path}
                    type="button"
                    onClick={() => {
                      setCustomPicked(false)
                      setSelectedPath(proj.path)
                      setSelectedTitle(proj.name)
                    }}
                    onDoubleClick={() => {
                      onCreate({
                        title: proj.name,
                        cwd: proj.path,
                        profile,
                        customCommand: profile === 'custom' ? customCommand.trim() : undefined
                      })
                      onClose()
                    }}
                    className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--mc-title-active-bg)' : 'transparent',
                      color: active ? 'var(--mc-title-active-fg)' : 'var(--mc-text)'
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Folder className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--mc-accent)' }} />
                      <span className="truncate font-bold">{proj.name}</span>
                    </span>
                    {proj.isGit && <GitBranch className="h-3 w-3 shrink-0 opacity-85" />}
                  </button>
                )
              })}

              {filtered.length === 0 && (
                <div className="px-3 py-4 text-center text-xs" style={{ color: projectsError ? 'var(--mc-warn)' : 'var(--mc-text-muted)' }}>
                  {projectsError || 'Brak pasujących katalogów w Projects/'}
                </div>
              )}
            </div>

            {selectedPath && (
              <div className="mt-1.5 truncate font-mono text-[11px]" style={{ color: 'var(--mc-text-muted)' }}>
                Wybrany: <span style={{ color: 'var(--mc-text)' }}>{selectedPath}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end gap-2 border-t-2 px-4 py-2.5"
          style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="mc-pixel-btn border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-border-strong)',
              backgroundColor: 'var(--mc-surface)',
              color: 'var(--mc-text)'
            }}
          >
            Anuluj
          </button>
          <button
            type="submit"
            className="mc-pixel-btn border px-3.5 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-accent)',
              backgroundColor: 'var(--mc-accent)',
              color: 'var(--mc-accent-fg)'
            }}
          >
            Uruchom (Enter)
          </button>
        </div>
      </form>
    </div>
  )
}
