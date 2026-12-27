import { useMemo, useState } from 'react'
import {
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2
} from 'lucide-react'
import type { HistoricalSession } from '@shared/types'
import { useI18n } from '../i18n'
import { formatModelAndEffort } from '../modelUtils'
import { ContextBadge } from './ContextBadge'

interface SessionHistorySidebarProps {
  sessions: HistoricalSession[]
  openConversationIds: Set<string>
  activeConversationId: string | null
  loading: boolean
  collapsed: boolean
  onToggleCollapse: () => void
  onRefresh: () => void
  onOpenNewModal: () => void
  onSelectHistorical: (item: HistoricalSession) => void
  onRenameHistorical?: (id: string, title: string) => void
  onHideHistorical?: (id: string) => void
}

function formatRelativeDate(ts: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  const timeStr = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
  if (sameDay) return `dziś ${timeStr}`

  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return `wczoraj ${timeStr}`
  }

  return d.toLocaleDateString('pl-PL', { day: '2-digit', month: 'short' })
}

export function SessionHistorySidebar({
  sessions,
  openConversationIds,
  activeConversationId,
  loading,
  collapsed,
  onToggleCollapse,
  onRefresh,
  onOpenNewModal,
  onSelectHistorical,
  onRenameHistorical,
  onHideHistorical
}: SessionHistorySidebarProps): React.JSX.Element {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<'all' | 'agy' | 'claude'>('all')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return sessions.filter((s) => {
      if (sourceFilter !== 'all' && s.source !== sourceFilter) return false
      if (!q) return true
      return (
        s.title.toLowerCase().includes(q) ||
        (s.projectName?.toLowerCase().includes(q) ?? false) ||
        s.id.toLowerCase().includes(q)
      )
    })
  }, [sessions, query, sourceFilter])

  if (collapsed) {
    return (
      <aside
        className="flex w-9 shrink-0 flex-col items-center gap-1.5 border-r-2 py-2 select-none"
        style={{
          backgroundColor: 'var(--mc-surface-solid)',
          borderColor: 'var(--mc-border-strong)'
        }}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Rozwiń pasek historii sesji"
          className="mc-pixel-btn border-2 p-1.5"
          style={{
            backgroundColor: 'var(--mc-surface)',
            borderColor: 'var(--mc-border-strong)',
            color: 'var(--mc-accent)'
          }}
        >
          <PanelLeftOpen className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenNewModal}
          title="Nowa sesja (⌘T)"
          className="mc-pixel-btn border-2 p-1.5"
          style={{
            backgroundColor: 'var(--mc-accent)',
            borderColor: 'var(--mc-accent)',
            color: 'var(--mc-accent-fg)'
          }}
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
        </button>
        <span
          className="mt-3 text-[10px] font-bold tracking-widest uppercase opacity-60"
          style={{
            writingMode: 'vertical-rl',
            transform: 'rotate(180deg)',
            color: 'var(--mc-text-muted)'
          }}
        >
          Historia ({sessions.length})
        </span>
      </aside>
    )
  }

  return (
    <aside
      className="flex w-64 shrink-0 flex-col border-r-2 select-none"
      style={{
        backgroundColor: 'var(--mc-surface-solid)',
        borderColor: 'var(--mc-border-strong)'
      }}
    >
      {/* Header */}
      <div
        className="flex h-8 shrink-0 items-center justify-between border-b-2 px-2"
        style={{
          backgroundColor: 'var(--mc-title-active-bg)',
          borderColor: 'var(--mc-border)',
          color: 'var(--mc-title-active-fg)'
        }}
      >
        <div className="flex items-center gap-1.5">
          <History className="h-3.5 w-3.5" style={{ color: 'var(--mc-accent)' }} />
          <span className="text-[11px] font-bold uppercase tracking-wider">{t('sidebar.title')}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title={t('sidebar.refresh')}
            className="mc-pixel-btn border p-0.5 opacity-85 hover:opacity-100 disabled:opacity-40"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
          >
            <RefreshCw className={['h-3 w-3', loading ? 'animate-spin' : ''].join(' ')} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title={t('sidebar.collapse')}
            className="mc-pixel-btn border p-0.5 opacity-85 hover:opacity-100"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
          >
            <PanelLeftClose className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* New Session Button + Search & Source Filter */}
      <div
        className="flex flex-col gap-1.5 border-b px-2 py-2"
        style={{ borderColor: 'var(--mc-border)' }}
      >
        <button
          type="button"
          onClick={onOpenNewModal}
          title="Uruchom nową sesję terminala (⌘T)"
          className="mc-pixel-btn flex w-full items-center justify-center gap-1.5 border-2 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wide transition-opacity hover:opacity-90"
          style={{
            borderColor: 'var(--mc-accent)',
            backgroundColor: 'var(--mc-accent)',
            color: 'var(--mc-accent-fg)'
          }}
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>{t('sidebar.newSession')}</span>
          <kbd className="text-[10px] opacity-80">⌘T</kbd>
        </button>

        <div
          className="mc-pixel-inset flex items-center gap-1.5 border px-1.5 py-1"
          style={{
            backgroundColor: 'var(--mc-surface)',
            borderColor: 'var(--mc-border)'
          }}
        >
          <Search className="h-3 w-3 shrink-0 opacity-60" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('sidebar.searchPlaceholder')}
            className="w-full bg-transparent text-[11px] outline-none placeholder:opacity-50"
            style={{ color: 'var(--mc-text)' }}
          />
        </div>

        <div className="flex items-center gap-1 text-[10px] font-bold">
          {(['all', 'agy', 'claude'] as const).map((src) => {
            const active = sourceFilter === src
            return (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className="mc-pixel-btn flex-1 border px-1.5 py-0.5 uppercase transition-colors"
                style={{
                  backgroundColor: active ? 'var(--mc-accent)' : 'var(--mc-surface)',
                  color: active ? 'var(--mc-accent-fg)' : 'var(--mc-text-muted)',
                  borderColor: 'var(--mc-border)'
                }}
              >
                {src === 'all' ? 'Wszystkie' : src}
              </button>
            )
          })}
        </div>
      </div>

      {/* Session List */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
        {filtered.length === 0 ? (
          <div
            className="py-6 text-center text-[11px] opacity-60"
            style={{ color: 'var(--mc-text-muted)' }}
          >
            {loading ? 'Wczytywanie sesji...' : 'Brak pasujących sesji.'}
          </div>
        ) : (
          filtered.map((item) => {
            const isOpenTab = openConversationIds.has(item.id)
            const isActiveTab = activeConversationId === item.id
            const isHistoricalInactive = !isOpenTab

            return (
              <div
                key={`${item.source}:${item.id}`}
                onClick={() => onSelectHistorical(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelectHistorical(item)
                  }
                }}
                title={
                  isOpenTab
                    ? `${item.title}\nOtwarta w zakładce — kliknij, aby przejść`
                    : `${item.title}\nSesja historyczna — kliknij, aby otworzyć w nowej zakładce`
                }
                className={[
                  'mc-pixel-btn group flex cursor-pointer flex-col gap-1.5 border-2 p-2 transition-all',
                  isActiveTab
                    ? 'shadow-[inset_0_-2px_0_var(--mc-accent)]'
                    : 'hover:border-[var(--mc-accent)]',
                  isHistoricalInactive ? 'opacity-55 hover:opacity-90' : 'opacity-100'
                ].join(' ')}
                style={{
                  backgroundColor: isActiveTab
                    ? 'var(--mc-tab-active-bg)'
                    : 'var(--mc-surface)',
                  borderColor: isActiveTab ? 'var(--mc-accent)' : 'var(--mc-border-strong)'
                }}
              >
                <div className="flex items-start justify-between gap-1.5">
                  {editingId === item.id ? (
                    <input
                      autoFocus
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={() => {
                        const trimmed = draftTitle.trim()
                        if (trimmed && onRenameHistorical) onRenameHistorical(item.id, trimmed)
                        setEditingId(null)
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Enter') {
                          const trimmed = draftTitle.trim()
                          if (trimmed && onRenameHistorical) onRenameHistorical(item.id, trimmed)
                          setEditingId(null)
                        }
                        if (e.key === 'Escape') setEditingId(null)
                      }}
                      className="w-full border bg-black/50 px-1 py-0.5 text-[11px] font-bold text-white outline-none"
                      style={{ borderColor: 'var(--mc-accent)' }}
                    />
                  ) : (
                    <>
                      <span
                        className="line-clamp-2 flex-1 text-[11px] font-bold leading-snug"
                        style={{
                          color: isHistoricalInactive ? 'var(--mc-text-muted)' : 'var(--mc-text)'
                        }}
                      >
                        {item.title}
                      </span>
                      {onRenameHistorical && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setDraftTitle(item.title)
                            setEditingId(item.id)
                          }}
                          title={t('sidebar.renameTitle')}
                          className="shrink-0 opacity-0 transition-opacity group-hover:opacity-80 hover:!opacity-100"
                          style={{ color: 'var(--mc-text-muted)' }}
                        >
                          <Pencil className="h-2.5 w-2.5" />
                        </button>
                      )}
                      {onHideHistorical && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onHideHistorical(item.id)
                          }}
                          title={t('sidebar.deleteTitle')}
                          className="shrink-0 opacity-0 transition-opacity group-hover:opacity-80 hover:text-[var(--mc-danger)] hover:!opacity-100"
                          style={{ color: 'var(--mc-text-muted)' }}
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1 text-[9px]">
                  <div className="flex min-w-0 items-center gap-1">
                    <span
                      className="inline-flex h-[16px] shrink-0 items-center justify-center border px-1 font-mono text-[9px] font-bold leading-none uppercase"
                      style={{
                        borderColor:
                          item.source === 'agy' ? 'var(--mc-accent)' : 'var(--mc-warn)',
                        color: item.source === 'agy' ? 'var(--mc-accent)' : 'var(--mc-warn)',
                        backgroundColor:
                          item.source === 'agy'
                            ? 'color-mix(in srgb, var(--mc-accent) 12%, transparent)'
                            : 'color-mix(in srgb, var(--mc-warn) 12%, transparent)'
                      }}
                    >
                      {item.source}
                    </span>
                    <ContextBadge percent={item.contextPercent} size="xs" />
                    {(() => {
                      const modelInfo = formatModelAndEffort(item.modelName)
                      if (!modelInfo) return null
                      return (
                        <span
                          title={`Model: ${item.modelName}`}
                          className="inline-flex h-[16px] max-w-[92px] shrink-0 items-center gap-0.5 truncate border px-1 font-mono text-[9px] leading-none"
                          style={{
                            borderColor: 'var(--mc-border-strong)',
                            backgroundColor: 'var(--mc-surface)',
                            color: 'var(--mc-text)'
                          }}
                        >
                          <span className="truncate">{modelInfo.label}</span>
                          {modelInfo.effort && (
                            <span
                              className="shrink-0 font-bold uppercase"
                              style={{ color: 'var(--mc-accent)' }}
                            >
                              ·{modelInfo.effort}
                            </span>
                          )}
                        </span>
                      )
                    })()}
                    {item.projectName && (
                      <span
                        className="truncate opacity-80"
                        style={{ color: 'var(--mc-text-muted)' }}
                      >
                        {item.projectName}
                      </span>
                    )}
                  </div>

                  <span className="shrink-0" style={{ color: 'var(--mc-text-muted)' }}>
                    {formatRelativeDate(item.modifiedAt)}
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}
