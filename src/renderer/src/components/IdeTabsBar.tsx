import { useEffect, useRef, useState } from 'react'
import { GitBranch, Pencil, Play, Plus, Sparkles, X } from 'lucide-react'
import { PROFILE_META } from '../theme'
import { StatusIcon } from './StatusIcon'
import type { TerminalSession } from './TerminalCard'
import { useI18n } from '../i18n'

interface IdeTabsBarProps {
  sessions: TerminalSession[]
  selectedId: string | null
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onRename: (id: string, title: string) => void
  onResumeTab: (id: string) => void
  onCompactAndResumeTab: (id: string) => void
  compactingSessionId: string | null
  onNewTerminal: () => void
}

export function IdeTabsBar({
  sessions,
  selectedId,
  onSelect,
  onClose,
  onRename,
  onResumeTab,
  onCompactAndResumeTab,
  compactingSessionId,
  onNewTerminal
}: IdeTabsBarProps): React.JSX.Element {
  const { t } = useI18n()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (editingId) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editingId])

  const commitRename = (id: string): void => {
    const trimmed = draftTitle.trim()
    if (trimmed) onRename(id, trimmed)
    setEditingId(null)
  }

  return (
    <div
      className="flex flex-wrap items-center gap-1 border-b-2 px-2 py-1.5 select-none"
      style={{
        backgroundColor: 'var(--mc-surface-solid)',
        borderColor: 'var(--mc-border-strong)'
      }}
    >
      {sessions.map((session) => {
        const isActive = session.id === selectedId
        const isEditing = editingId === session.id
        const meta = PROFILE_META[session.profile] ?? PROFILE_META.custom
        const profileLabel =
          session.profile === 'custom' && session.customCommand
            ? session.customCommand.split(/\s+/)[0]
            : meta.label

        const borderColor =
          session.agentStatus === 'needs_input'
            ? 'var(--mc-warn)'
            : session.agentStatus === 'error'
              ? 'var(--mc-danger)'
              : isActive
                ? 'var(--mc-accent)'
                : session.agentStatus === 'done'
                  ? 'var(--mc-accent-2)'
                  : 'var(--mc-border-strong)'

        return (
          <div
            key={session.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(session.id)}
            onDoubleClick={(e) => {
              e.stopPropagation()
              setDraftTitle(session.title)
              setEditingId(session.id)
            }}
            title={
              session.statusMessage
                ? `${session.title} — ${session.statusMessage} (2x klik aby zmienić nazwę)`
                : `${session.title} — ${session.cwd} (2x klik aby zmienić nazwę)`
            }
            style={{
              backgroundColor: isActive ? 'var(--mc-tab-active-bg)' : 'var(--mc-surface)',
              color: 'var(--mc-text)',
              borderColor
            }}
            className={[
              'mc-pixel-btn group flex max-w-[280px] cursor-pointer items-center gap-1.5 border-2 px-2 py-1 text-[11px] transition-colors',
              isActive ? 'font-bold shadow-[inset_0_-2px_0_var(--mc-accent)]' : 'hover:border-[var(--mc-accent)]'
            ].join(' ')}
          >
            <StatusIcon
              status={session.agentStatus}
              isActiveOutput={session.isActiveOutput}
              isTyping={session.isTyping}
              exited={session.exited}
              dormant={session.dormant}
              size="sm"
              workingTitle={
                session.backgroundTaskCount && session.backgroundTaskCount > 0
                  ? `W tle (${session.backgroundTaskCount}): ${session.backgroundTaskLabel || 'proces potomny'}`
                  : undefined
              }
            />

            {isEditing ? (
              <input
                ref={inputRef}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={() => commitRename(session.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(session.id)
                  if (e.key === 'Escape') setEditingId(null)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="w-36 border bg-black/50 px-1.5 py-0 text-[11px] text-white outline-none"
                style={{ borderColor: 'var(--mc-accent)' }}
              />
            ) : (
              <>
                <span className="truncate">{session.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setDraftTitle(session.title)
                    setEditingId(session.id)
                  }}
                  title="Zmień nazwę sesji"
                  className="shrink-0 opacity-0 transition-opacity group-hover:opacity-80 hover:!opacity-100"
                >
                  <Pencil className="h-2.5 w-2.5" />
                </button>
              </>
            )}

            {session.isWorker && (
              <span
                title={session.branchName ? `Worker: ${session.branchName}` : 'Worker git worktree'}
                className="inline-flex h-[16px] shrink-0 items-center gap-0.5 border px-1 text-[9px] font-bold leading-none"
                style={{
                  borderColor: 'var(--mc-accent-2)',
                  color: 'var(--mc-accent-2)'
                }}
              >
                <GitBranch className="h-2.5 w-2.5" />
                <span>WT</span>
              </span>
            )}

            <span
              className="inline-flex h-[16px] shrink-0 items-center justify-center border px-1 text-[9px] font-semibold leading-none uppercase"
              style={{
                borderColor: 'var(--mc-border)',
                color: 'var(--mc-text-muted)'
              }}
            >
              {profileLabel}
            </span>

            {session.exited && !session.dormant && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onResumeTab(session.id)
                  }}
                  title="Wznów zakończoną sesję"
                  className="mc-pixel-btn flex shrink-0 items-center gap-0.5 border px-1 py-0 text-[9px] font-bold"
                  style={{
                    borderColor: 'var(--mc-ok)',
                    color: 'var(--mc-ok)'
                  }}
                >
                  <Play className="h-2.5 w-2.5" />
                  <span>{t('tabs.resume')}</span>
                </button>
                <button
                  type="button"
                  disabled={compactingSessionId === session.id}
                  onClick={(e) => {
                    e.stopPropagation()
                    onCompactAndResumeTab(session.id)
                  }}
                  title="Compact + Wznów (kompresja kontekstu i nowa sesja)"
                  className="mc-pixel-btn flex shrink-0 items-center gap-0.5 border px-1 py-0 text-[9px] font-bold disabled:opacity-50"
                  style={{
                    borderColor: 'var(--mc-accent-2)',
                    color: 'var(--mc-accent-2)'
                  }}
                >
                  <Sparkles
                    className={[
                      'h-2.5 w-2.5',
                      compactingSessionId === session.id ? 'animate-spin' : ''
                    ].join(' ')}
                  />
                  <span>{t('tabs.compact')}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onClose(session.id)
              }}
              title={t('tabs.closeTab')}
              className="shrink-0 opacity-60 transition-opacity hover:text-[var(--mc-danger)] hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )
      })}

      <button
        type="button"
        onClick={onNewTerminal}
        title="Nowa sesja (⌘T)"
        className="mc-pixel-btn flex items-center gap-1 border-2 px-2 py-1 text-[11px] font-bold opacity-80 hover:opacity-100"
        style={{
          backgroundColor: 'var(--mc-surface)',
          borderColor: 'var(--mc-border-strong)',
          color: 'var(--mc-accent)'
        }}
      >
        <Plus className="h-3 w-3" />
        <span>Nowa</span>
      </button>
    </div>
  )
}
