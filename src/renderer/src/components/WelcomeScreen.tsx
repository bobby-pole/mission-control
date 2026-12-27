import { useMemo, useState } from 'react'
import { Folder, FolderOpen, GitBranch, History, Layers, RotateCcw, Search, Terminal, X } from 'lucide-react'
import type { LaunchProfile, ProjectEntry, SessionResumeSummary } from '@shared/types'
import type { WorkspacePreset } from '../presets'
import { PROFILE_META } from '../theme'
import type { GridColumns } from './TopBar'

export interface SavedTerminalItem {
  title: string
  cwd: string
  profile: LaunchProfile
  customCommand?: string
  collapsed: boolean
  resumeConversationId?: string
  transcriptPath?: string
  contextPercent?: number
  modelName?: string
  resumeSummary?: SessionResumeSummary
  savedBufferTail?: string
}

export interface LastWorkspaceSnapshot {
  savedAt: number
  gridCols: GridColumns
  sessions: SavedTerminalItem[]
}

interface WelcomeScreenProps {
  projects: ProjectEntry[]
  homeDir: string
  lastWorkspace: LastWorkspaceSnapshot | null
  presets: WorkspacePreset[]
  onRestoreLastWorkspace: (snapshot: LastWorkspaceSnapshot) => void
  onClearLastWorkspace: () => void
  onApplyPreset: (preset: WorkspacePreset) => void
  onDeletePreset: (id: string) => void
  onLaunch: (opts: {
    title: string
    cwd: string
    profile: LaunchProfile
    customCommand?: string
  }) => void
  onOpenCustomModal: () => void
}

const QUICK_PROFILES: LaunchProfile[] = ['agy', 'agy-remote', 'claude', 'codex', 'zsh']

export function WelcomeScreen({
  projects,
  homeDir,
  lastWorkspace,
  presets,
  onRestoreLastWorkspace,
  onClearLastWorkspace,
  onApplyPreset,
  onDeletePreset,
  onLaunch,
  onOpenCustomModal
}: WelcomeScreenProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [selectedProfile, setSelectedProfile] = useState<LaunchProfile>('agy')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return projects
    return projects.filter((p) => p.name.toLowerCase().includes(q))
  }, [projects, query])

  return (
    <div className="flex h-full w-full flex-col items-center justify-center overflow-y-auto px-6 py-8">
      <div
        className="mc-pixel-card w-full max-w-3xl border-2 p-6 backdrop-blur-md"
        style={{
          backgroundColor: 'var(--mc-surface)',
          borderColor: 'var(--mc-border-strong)',
          color: 'var(--mc-text)'
        }}
      >
        <div className="mb-5 flex flex-col gap-1">
          <h1 className="text-lg font-bold uppercase tracking-wider">
            Mission Control • Wybierz projekt
          </h1>
          <p className="text-xs" style={{ color: 'var(--mc-text-muted)' }}>
            Wybierz profil startowy i kliknij projekt z <code>Projects/</code> albo naciśnij{' '}
            <kbd
              className="border px-1.5 py-0.5 text-[10px] font-bold"
              style={{
                borderColor: 'var(--mc-border-strong)',
                backgroundColor: 'var(--mc-chrome)',
                color: 'var(--mc-text)'
              }}
            >
              ⌘T
            </kbd>
            .
          </p>
        </div>

        {/* Last Closed Workspace Suggestion */}
        {lastWorkspace && lastWorkspace.sessions.length > 0 && (
          <div className="mb-5 rounded-xl border border-[#7aa2f7]/35 bg-[#1f2335]/80 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#7aa2f7]" />
                <span className="text-xs font-semibold text-[#c0caf5]">
                  Ostatni układ sesji
                </span>
                <span className="text-[11px] text-[#787c99]">
                  {lastWorkspace.sessions.length}{' '}
                  {lastWorkspace.sessions.length === 1
                    ? 'terminal'
                    : lastWorkspace.sessions.length < 5
                      ? 'terminale'
                      : 'terminali'}{' '}
                  • {lastWorkspace.gridCols} {lastWorkspace.gridCols === 1 ? 'kolumna' : 'kolumny'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onRestoreLastWorkspace(lastWorkspace)}
                  className="flex items-center gap-1.5 rounded-md bg-[#7aa2f7] px-2.5 py-1 text-xs font-semibold text-[#15161e] transition-colors hover:bg-[#89b4fa]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Przywróć układ</span>
                </button>
                <button
                  type="button"
                  onClick={onClearLastWorkspace}
                  title="Ukryj sugestię"
                  className="rounded p-1 text-[#787c99] hover:bg-[#292e42] hover:text-[#c0caf5]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {lastWorkspace.sessions.map((item, idx) => {
                const profileMeta = PROFILE_META[item.profile]
                const badgeText =
                  item.profile === 'custom' && item.customCommand
                    ? item.customCommand.split(/\s+/)[0]
                    : profileMeta.label
                return (
                  <span
                    key={`${item.cwd}-${idx}`}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]',
                      item.collapsed
                        ? 'border-[#292e42] bg-[#16161e]/80 text-[#787c99]'
                        : 'border-[#292e42] bg-[#1a1b26] text-[#c0caf5]'
                    ].join(' ')}
                  >
                    <span className="max-w-[140px] truncate font-medium">{item.title}</span>
                    <span
                      className={[
                        'rounded border px-1 py-0.5 font-mono text-[10px] leading-none',
                        profileMeta.badgeClass
                      ].join(' ')}
                    >
                      {badgeText}
                    </span>
                    {item.collapsed && (
                      <span className="text-[10px] text-[#565f89]">(zwinięty)</span>
                    )}
                  </span>
                )
              })}
            </div>
          </div>
        )}

        {/* Saved Workspace Presets */}
        {presets.length > 0 && (
          <div className="mb-5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#787c99]">
              <Layers className="h-3.5 w-3.5 text-[#bb9af7]" />
              <span>Zapisane presety układów</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {presets.map((preset) => (
                <div
                  key={preset.id}
                  onClick={() => onApplyPreset(preset)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onApplyPreset(preset)
                    }
                  }}
                  className="group flex cursor-pointer items-center gap-2 rounded-lg border border-[#bb9af7]/35 bg-[#1f2335] px-3 py-2 text-xs transition-colors hover:border-[#bb9af7]/70 hover:bg-[#24283b]"
                >
                  <span className="font-semibold text-[#c0caf5]">{preset.name}</span>
                  <span className="text-[11px] text-[#787c99]">
                    {preset.sessions.length} ok.
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDeletePreset(preset.id)
                    }}
                    title="Usuń preset"
                    className="rounded p-0.5 text-[#565f89] opacity-0 transition-opacity hover:bg-[#f7768e]/20 hover:text-[#f7768e] group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Profile & Search Bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--mc-text-muted)' }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj projektu..."
              autoFocus
              className="mc-pixel-inset w-full border py-2 pl-9 pr-3 text-xs outline-none"
              style={{
                borderColor: 'var(--mc-border-strong)',
                backgroundColor: 'var(--mc-bg)',
                color: 'var(--mc-text)'
              }}
            />
          </div>

          <div
            className="mc-pixel-inset flex items-center gap-1 border p-1"
            style={{
              borderColor: 'var(--mc-border-strong)',
              backgroundColor: 'var(--mc-chrome)'
            }}
          >
            {QUICK_PROFILES.map((profile) => {
              const active = selectedProfile === profile
              return (
                <button
                  key={profile}
                  type="button"
                  onClick={() => setSelectedProfile(profile)}
                  className="mc-pixel-btn border px-2 py-1 font-mono text-[11px] font-bold transition-colors"
                  style={{
                    borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border)',
                    backgroundColor: active ? 'var(--mc-accent)' : 'var(--mc-surface)',
                    color: active ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
                  }}
                >
                  {PROFILE_META[profile].label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Projects Grid */}
        <div className="grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
          {filtered.map((project) => (
            <button
              key={project.path}
              type="button"
              onClick={() =>
                onLaunch({
                  title: project.name,
                  cwd: project.path,
                  profile: selectedProfile
                })
              }
              className="mc-pixel-btn group flex items-center justify-between gap-2 border px-3 py-2 text-left transition-opacity hover:opacity-90"
              style={{
                borderColor: 'var(--mc-border-strong)',
                backgroundColor: 'var(--mc-chrome)',
                color: 'var(--mc-text)'
              }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Folder className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--mc-accent)' }} />
                <span className="truncate text-xs font-bold">{project.name}</span>
              </div>
              {project.isGit && <GitBranch className="h-3 w-3 shrink-0 opacity-60" />}
            </button>
          ))}
        </div>

        {/* Footer Quick Actions */}
        <div
          className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t-2 pt-4"
          style={{ borderColor: 'var(--mc-border)' }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onLaunch({
                  title: 'zsh (~)',
                  cwd: homeDir,
                  profile: 'zsh'
                })
              }
              className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold"
              style={{
                borderColor: 'var(--mc-border-strong)',
                backgroundColor: 'var(--mc-chrome)',
                color: 'var(--mc-text)'
              }}
            >
              <Terminal className="h-3.5 w-3.5" style={{ color: 'var(--mc-accent-2)' }} />
              <span>Pusty shell (~)</span>
            </button>

            <button
              type="button"
              onClick={onOpenCustomModal}
              className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold"
              style={{
                borderColor: 'var(--mc-border-strong)',
                backgroundColor: 'var(--mc-chrome)',
                color: 'var(--mc-text)'
              }}
            >
              <FolderOpen className="h-3.5 w-3.5" style={{ color: 'var(--mc-accent)' }} />
              <span>SSH / Własna komenda / Inny katalog…</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-bold" style={{ color: 'var(--mc-text-muted)' }}>
            <span>⌘P Paleta</span>
            <span>⌘T Nowy</span>
            <span>⌘1–9 Przełącz</span>
            <span>⌘⇧U Alerty</span>
          </div>
        </div>
      </div>
    </div>
  )
}
