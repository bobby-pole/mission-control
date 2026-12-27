import { useEffect, useRef, useState } from 'react'
import type { ITheme } from '@xterm/xterm'
import {
  Check,
  ChevronDown,
  FileText,
  GitBranch,
  GitMerge,
  Maximize2,
  Minimize2,
  Minus,
  Network,
  Play,
  QrCode,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
  X
} from 'lucide-react'
import type { AgentStatus, LaunchProfile, SessionResumeSummary } from '@shared/types'
import type { CrtMode } from '../appearance'
import {
  buildModelId,
  EFFORT_LABELS,
  formatModelAndEffort,
  getCatalogForProfile,
  parseModelSelection,
  type EffortLevel,
  type ModelCatalogItem
} from '../modelUtils'
import { PROFILE_META } from '../theme'
import { ContextBadge } from './ContextBadge'
import { StatusIcon } from './StatusIcon'
import { XtermView } from './XtermView'

export interface WindowRect {
  x: number
  y: number
  width: number
  height: number
  zIndex: number
}

export interface TerminalSession {
  id: string
  title: string
  cwd: string
  profile: LaunchProfile
  customCommand?: string
  collapsed: boolean
  isActiveOutput: boolean
  isTyping?: boolean
  exited: boolean
  dormant?: boolean
  agentStatus: AgentStatus
  unreadAlert: boolean
  statusMessage?: string
  backgroundTaskCount?: number
  backgroundTaskLabel?: string
  transcriptPath?: string
  contextPercent?: number
  remoteUrl?: string
  modelName?: string
  resumeConversationId?: string
  continueLatest?: boolean
  autoCompact?: boolean
  resumeSummary?: SessionResumeSummary
  savedBufferTail?: string
  ptyGeneration?: number
  isWorker?: boolean
  parentSessionId?: string
  branchName?: string
  worktreePath?: string
  rect?: WindowRect
  expandedSpan?: boolean
}

interface TerminalCardProps {
  session: TerminalSession
  xtermTheme: ITheme
  terminalSurfaceCss: string
  terminalGlowCss: string
  crtMode?: CrtMode
  fontFamily: string
  fontSize: number
  isVisible: boolean
  isFocusedMode: boolean
  isFreeMode: boolean
  spanFullWidth: boolean
  isSelected: boolean
  layoutVersion: number
  workspaceRef: React.RefObject<HTMLDivElement | null>
  onSelect: (id: string) => void
  onBringToFront: (id: string) => void
  onUpdateRect: (id: string, rect: WindowRect) => void
  onDragSwap: (sourceId: string, targetId: string) => void
  onTitlebarDoubleClick: (id: string) => void
  onCollapse: (id: string) => void
  onToggleFocus: (id: string) => void
  onOpenHandoff: (id: string) => void
  onResumeTab: (id: string) => void
  onCompactAndResumeTab: (id: string) => void
  onStartFreshTab?: (id: string) => void
  onSummarizeTab?: (id: string) => void
  isSummarizing?: boolean
  onInjectDirector?: (id: string) => void
  onMergeWorker?: (id: string) => void
  onCleanupWorker?: (id: string) => void
  isCompacting?: boolean
  onTriggerRemote: (id: string) => void
  onRequestClose: (id: string) => void
  onRename: (id: string, title: string) => void
  onChangeModel?: (id: string, modelName: string) => void
  agyModelCatalog?: ModelCatalogItem[]
  onActivity: (id: string) => void
  onUserInput?: (id: string, submitted: boolean) => void
  onExit: (id: string, exitCode: number) => void
}

const SNAP_GRID = 16
const snap = (v: number): number => Math.round(v / SNAP_GRID) * SNAP_GRID

function getEngineBadgeStyle(profile: LaunchProfile): React.CSSProperties {
  switch (profile) {
    case 'agy':
      return {
        borderColor: 'var(--mc-accent)',
        color: 'var(--mc-accent)',
        backgroundColor: 'color-mix(in srgb, var(--mc-accent) 14%, transparent)'
      }
    case 'agy-remote':
      return {
        borderColor: 'var(--mc-accent-2)',
        color: 'var(--mc-accent-2)',
        backgroundColor: 'color-mix(in srgb, var(--mc-accent-2) 14%, transparent)'
      }
    case 'claude':
      return {
        borderColor: 'var(--mc-warn)',
        color: 'var(--mc-warn)',
        backgroundColor: 'color-mix(in srgb, var(--mc-warn) 14%, transparent)'
      }
    case 'codex':
      return {
        borderColor: 'var(--mc-ok)',
        color: 'var(--mc-ok)',
        backgroundColor: 'color-mix(in srgb, var(--mc-ok) 14%, transparent)'
      }
    default:
      return {
        borderColor: 'var(--mc-border-strong)',
        color: 'var(--mc-text-muted)',
        backgroundColor: 'var(--mc-chrome)'
      }
  }
}

export function TerminalCard({
  session,
  xtermTheme,
  terminalSurfaceCss,
  terminalGlowCss,
  crtMode = 'off',
  fontFamily,
  fontSize,
  isVisible,
  isFocusedMode,
  isFreeMode,
  spanFullWidth,
  isSelected,
  layoutVersion,
  workspaceRef,
  onSelect,
  onBringToFront,
  onUpdateRect,
  onDragSwap,
  onTitlebarDoubleClick,
  onCollapse,
  onToggleFocus,
  onOpenHandoff,
  onResumeTab,
  onCompactAndResumeTab,
  onStartFreshTab,
  onSummarizeTab,
  isSummarizing = false,
  onInjectDirector,
  onMergeWorker,
  onCleanupWorker,
  isCompacting = false,
  onTriggerRemote,
  onRequestClose,
  onRename,
  onChangeModel,
  agyModelCatalog,
  onActivity,
  onUserInput,
  onExit
}: TerminalCardProps): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(session.title)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [draftBaseModel, setDraftBaseModel] = useState('')
  const [draftEffort, setDraftEffort] = useState<EffortLevel>('medium')
  const modelPickerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setDraftTitle(session.title)
  }, [session.title])

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editing])

  useEffect(() => {
    if (!modelPickerOpen) return
    const handleOutside = (e: MouseEvent): void => {
      if (modelPickerRef.current && !modelPickerRef.current.contains(e.target as Node)) {
        setModelPickerOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setModelPickerOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [modelPickerOpen])

  const commitRename = (): void => {
    const trimmed = draftTitle.trim()
    if (trimmed) {
      onRename(session.id, trimmed)
    } else {
      setDraftTitle(session.title)
    }
    setEditing(false)
  }

  const profileMeta = PROFILE_META[session.profile]
  const badgeText =
    session.profile === 'custom' && session.customCommand
      ? session.customCommand.split(/\s+/)[0]
      : profileMeta.label
  const modelInfo = formatModelAndEffort(session.modelName)
  const modelCatalog = getCatalogForProfile(session.profile, agyModelCatalog)
  const canPickModel = modelCatalog.length > 0 && Boolean(onChangeModel)
  const selectedDraftCatalog =
    modelCatalog.find((m) => m.baseId === draftBaseModel) ?? modelCatalog[0]
  const previewModelId = selectedDraftCatalog
    ? buildModelId(session.profile, selectedDraftCatalog.baseId, draftEffort, agyModelCatalog)
    : ''

  const openModelPicker = (): void => {
    const parsed = parseModelSelection(session.profile, session.modelName, agyModelCatalog)
    setDraftBaseModel(parsed.baseId)
    setDraftEffort(parsed.effort)
    setModelPickerOpen((prev) => !prev)
  }

  const applyModelSelection = (baseId: string, effort: EffortLevel): void => {
    if (!onChangeModel) return
    const finalId = buildModelId(session.profile, baseId, effort, agyModelCatalog)
    onChangeModel(session.id, finalId)
    setModelPickerOpen(false)
  }

  const borderColor =
    session.agentStatus === 'needs_input'
      ? 'var(--mc-warn)'
      : session.agentStatus === 'error'
        ? 'var(--mc-danger)'
        : session.unreadAlert && session.agentStatus === 'done'
          ? 'var(--mc-accent-2)'
          : isSelected
            ? 'var(--mc-accent)'
            : 'var(--mc-border-strong)'

  const canRemote =
    Boolean(session.remoteUrl) || session.profile === 'agy' || session.profile === 'agy-remote'

  const floatingActive = isFreeMode && !isFocusedMode
  const rect: WindowRect = session.rect ?? {
    x: 16,
    y: 16,
    width: 640,
    height: 420,
    zIndex: 1
  }

  const startFreeDrag = (e: React.MouseEvent): void => {
    if (!floatingActive || editing) return
    if ((e.target as HTMLElement).closest('button, input')) return
    e.preventDefault()
    onSelect(session.id)
    onBringToFront(session.id)

    const startX = e.clientX
    const startY = e.clientY
    const origin = { ...rect }

    const onMove = (ev: MouseEvent): void => {
      const bounds = workspaceRef.current?.getBoundingClientRect()
      const maxW = bounds ? Math.max(200, bounds.width - 120) : 1600
      const maxH = bounds ? Math.max(120, bounds.height - 60) : 1000
      const nextX = Math.max(0, Math.min(maxW, origin.x + (ev.clientX - startX)))
      const nextY = Math.max(0, Math.min(maxH, origin.y + (ev.clientY - startY)))
      onUpdateRect(session.id, { ...origin, x: nextX, y: nextY })
    }

    const onUp = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const bounds = workspaceRef.current?.getBoundingClientRect()
      const rawX = Math.max(0, origin.x + (ev.clientX - startX))
      const rawY = Math.max(0, origin.y + (ev.clientY - startY))

      if (bounds) {
        // Snap-to-edge docking (left half, right half, or top full)
        if (rawX <= 18) {
          onUpdateRect(session.id, {
            ...origin,
            x: 8,
            y: 8,
            width: Math.max(320, Math.floor(bounds.width / 2) - 12),
            height: Math.max(220, Math.floor(bounds.height) - 16)
          })
          return
        }
        if (rawX + origin.width >= bounds.width - 18) {
          const halfW = Math.max(320, Math.floor(bounds.width / 2) - 12)
          onUpdateRect(session.id, {
            ...origin,
            x: Math.max(8, Math.floor(bounds.width) - halfW - 8),
            y: 8,
            width: halfW,
            height: Math.max(220, Math.floor(bounds.height) - 16)
          })
          return
        }
      }

      onUpdateRect(session.id, {
        ...origin,
        x: Math.max(0, snap(rawX)),
        y: Math.max(0, snap(rawY))
      })
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const startFreeResize = (e: React.MouseEvent, axes: 'se' | 'e' | 's'): void => {
    if (!floatingActive) return
    e.preventDefault()
    e.stopPropagation()
    onSelect(session.id)
    onBringToFront(session.id)

    const startX = e.clientX
    const startY = e.clientY
    const origin = { ...rect }

    const onMove = (ev: MouseEvent): void => {
      const nextW =
        axes === 's' ? origin.width : Math.max(320, origin.width + (ev.clientX - startX))
      const nextH =
        axes === 'e' ? origin.height : Math.max(200, origin.height + (ev.clientY - startY))
      onUpdateRect(session.id, { ...origin, width: nextW, height: nextH })
    }

    const onUp = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const nextW =
        axes === 's' ? origin.width : Math.max(320, snap(origin.width + (ev.clientX - startX)))
      const nextH =
        axes === 'e' ? origin.height : Math.max(200, snap(origin.height + (ev.clientY - startY)))
      onUpdateRect(session.id, { ...origin, width: nextW, height: nextH })
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div
      onDragOver={(e) => {
        if (!floatingActive) e.preventDefault()
      }}
      onDrop={(e) => {
        if (floatingActive) return
        e.preventDefault()
        const sourceId = e.dataTransfer.getData('text/mc-session-id')
        if (sourceId && sourceId !== session.id) {
          onDragSwap(sourceId, session.id)
        }
      }}
      className={[
        isVisible ? 'flex' : 'hidden',
        floatingActive ? 'absolute' : 'relative h-full min-h-[240px]',
        !floatingActive && spanFullWidth ? 'col-span-2' : '',
        'mc-pixel-card flex-col overflow-hidden border-2 p-[2px] transition-colors'
      ].join(' ')}
      style={{
        borderColor,
        backgroundColor: 'transparent',
        ...(floatingActive
          ? {
              left: `${rect.x}px`,
              top: `${rect.y}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              zIndex: rect.zIndex
            }
          : {})
      }}
      onMouseDown={() => {
        onSelect(session.id)
        if (floatingActive) onBringToFront(session.id)
      }}
    >
      {/* Classic Win95 / Retro Console Title Bar */}
      <div
        draggable={!floatingActive && !editing}
        onDragStart={(e) => {
          if (floatingActive) return
          e.dataTransfer.setData('text/mc-session-id', session.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onMouseDown={startFreeDrag}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button, input')) return
          onTitlebarDoubleClick(session.id)
        }}
        title="Dwuklik w pasek tytułowy wypełnia wolną przestrzeń"
        className={[
          'flex h-8 shrink-0 items-center justify-between gap-2 border-b-2 px-2.5 select-none',
          floatingActive ? 'cursor-move' : 'cursor-grab active:cursor-grabbing'
        ].join(' ')}
        style={{
          backgroundColor: isSelected ? 'var(--mc-title-active-bg)' : 'var(--mc-title-idle-bg)',
          borderColor: 'var(--mc-border)',
          color: isSelected ? 'var(--mc-title-active-fg)' : 'var(--mc-title-idle-fg)'
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center border"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)'
            }}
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
          </span>

          {editing ? (
            <input
              ref={inputRef}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename()
                if (e.key === 'Escape') {
                  setDraftTitle(session.title)
                  setEditing(false)
                }
              }}
              style={{
                borderColor: 'var(--mc-accent)',
                backgroundColor: 'var(--mc-bg)',
                color: 'var(--mc-text)'
              }}
              className="w-40 border px-1.5 py-0.5 text-xs font-medium outline-none"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={() => setEditing(true)}
              title="Dwuklik, aby zmienić nazwę"
              className="truncate text-left text-xs font-bold tracking-wide hover:opacity-80"
            >
              {session.title}
            </button>
          )}

          <span
            style={getEngineBadgeStyle(session.profile)}
            className="inline-flex h-5 shrink-0 items-center justify-center border px-1.5 font-mono text-[10px] font-bold leading-none uppercase"
          >
            {badgeText}
          </span>

          <ContextBadge percent={session.contextPercent} size="sm" />

          {(modelInfo || canPickModel) && (
            <div ref={modelPickerRef} className="relative shrink-0">
              {canPickModel ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    openModelPicker()
                  }}
                  title={
                    session.modelName
                      ? `Model: ${session.modelName} (kliknij, aby zmienić)`
                      : 'Wybierz model i effort dla tej sesji'
                  }
                  className="mc-pixel-btn inline-flex h-5 shrink-0 items-center gap-1 border px-1.5 font-mono text-[10px] leading-none transition-opacity hover:opacity-95"
                  style={{
                    borderColor: modelPickerOpen ? 'var(--mc-accent)' : 'var(--mc-border-strong)',
                    backgroundColor: 'var(--mc-surface)',
                    color: 'var(--mc-text)'
                  }}
                >
                  <span>{modelInfo ? modelInfo.label : 'auto'}</span>
                  {modelInfo?.effort && (
                    <span className="font-bold uppercase" style={{ color: 'var(--mc-accent)' }}>
                      · {modelInfo.effort}
                    </span>
                  )}
                  <ChevronDown className="h-2.5 w-2.5 opacity-70" />
                </button>
              ) : (
                <span
                  title={`Model: ${session.modelName}`}
                  className="inline-flex h-5 shrink-0 items-center gap-1 border px-1.5 font-mono text-[10px] leading-none"
                  style={{
                    borderColor: 'var(--mc-border-strong)',
                    backgroundColor: 'var(--mc-surface)',
                    color: 'var(--mc-text)'
                  }}
                >
                  <span>{modelInfo?.label}</span>
                  {modelInfo?.effort && (
                    <span className="font-bold uppercase" style={{ color: 'var(--mc-accent)' }}>
                      · {modelInfo.effort}
                    </span>
                  )}
                </span>
              )}

              {modelPickerOpen && canPickModel && (
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="mc-pixel-card absolute top-full left-0 z-50 mt-1.5 w-64 border-2 p-2 shadow-xl"
                  style={{
                    backgroundColor: 'var(--mc-surface-solid)',
                    borderColor: 'var(--mc-border-strong)',
                    color: 'var(--mc-text)'
                  }}
                >
                  <div
                    className="mb-1.5 flex items-center justify-between border-b pb-1 text-[10px] font-bold uppercase tracking-wider"
                    style={{ borderColor: 'var(--mc-border)', color: 'var(--mc-text-muted)' }}
                  >
                    <span>Model ({badgeText})</span>
                  </div>

                  <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                    {modelCatalog.map((item) => {
                      const isPicked = selectedDraftCatalog?.baseId === item.baseId
                      return (
                        <button
                          key={item.baseId}
                          type="button"
                          onClick={() => {
                            setDraftBaseModel(item.baseId)
                            if (item.efforts.length > 0 && !item.efforts.includes(draftEffort)) {
                              setDraftEffort(item.defaultEffort ?? item.efforts[0])
                            }
                          }}
                          onDoubleClick={() => applyModelSelection(item.baseId, draftEffort)}
                          className="flex items-center justify-between gap-2 border px-2 py-1 text-left text-[11px] transition-colors"
                          style={{
                            borderColor: isPicked ? 'var(--mc-accent)' : 'var(--mc-border)',
                            backgroundColor: isPicked
                              ? 'var(--mc-tab-active-bg)'
                              : 'var(--mc-chrome)',
                            color: 'var(--mc-text)'
                          }}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-bold">{item.label}</div>
                            {item.hint && (
                              <div
                                className="truncate text-[9px]"
                                style={{ color: 'var(--mc-text-muted)' }}
                              >
                                {item.hint}
                              </div>
                            )}
                          </div>
                          {isPicked && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0"
                              style={{ color: 'var(--mc-accent)' }}
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {selectedDraftCatalog && selectedDraftCatalog.efforts.length > 0 && (
                    <div
                      className="mt-2 border-t pt-2"
                      style={{ borderColor: 'var(--mc-border)' }}
                    >
                      <div className="mb-1 flex items-center justify-between text-[10px] font-bold">
                        <span style={{ color: 'var(--mc-text-muted)' }}>Effort (rozumowanie):</span>
                        <span className="uppercase" style={{ color: 'var(--mc-accent)' }}>
                          {EFFORT_LABELS[
                            selectedDraftCatalog.efforts.includes(draftEffort)
                              ? draftEffort
                              : (selectedDraftCatalog.defaultEffort ??
                                selectedDraftCatalog.efforts[0])
                          ]}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={selectedDraftCatalog.efforts.length - 1}
                        step={1}
                        value={Math.max(
                          0,
                          selectedDraftCatalog.efforts.indexOf(
                            selectedDraftCatalog.efforts.includes(draftEffort)
                              ? draftEffort
                              : (selectedDraftCatalog.defaultEffort ??
                                  selectedDraftCatalog.efforts[0])
                          )
                        )}
                        onChange={(e) => {
                          const idx = Number(e.target.value)
                          const next = selectedDraftCatalog.efforts[idx]
                          if (next) setDraftEffort(next)
                        }}
                        className="w-full accent-[var(--mc-accent)]"
                      />
                      <div
                        className="mt-0.5 flex justify-between font-mono text-[9px]"
                        style={{ color: 'var(--mc-text-muted)' }}
                      >
                        {selectedDraftCatalog.efforts.map((eff) => (
                          <button
                            key={eff}
                            type="button"
                            onClick={() => setDraftEffort(eff)}
                            className="hover:underline"
                            style={{
                              color:
                                draftEffort === eff ? 'var(--mc-accent)' : 'var(--mc-text-muted)',
                              fontWeight: draftEffort === eff ? 700 : 400
                            }}
                          >
                            {EFFORT_LABELS[eff]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div
                    className="mt-2 flex items-center justify-between gap-2 border-t pt-2"
                    style={{ borderColor: 'var(--mc-border)' }}
                  >
                    <span
                      className="truncate font-mono text-[9px]"
                      style={{ color: 'var(--mc-text-muted)' }}
                      title={previewModelId}
                    >
                      {previewModelId}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        applyModelSelection(
                          selectedDraftCatalog?.baseId ?? draftBaseModel,
                          draftEffort
                        )
                      }
                      className="mc-pixel-btn shrink-0 border px-2.5 py-1 text-[10px] font-bold"
                      style={{
                        borderColor: 'var(--mc-accent)',
                        backgroundColor: 'var(--mc-accent)',
                        color: 'var(--mc-accent-fg)'
                      }}
                    >
                      Zastosuj
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {session.backgroundTaskCount && session.backgroundTaskCount > 0 && !session.exited && (
            <span
              title={`Proces w tle (${session.backgroundTaskCount}): ${session.backgroundTaskLabel || 'aktywny proces'}`}
              className="shrink-0 border px-1.5 py-0.5 text-[10px] font-bold leading-none"
              style={{
                borderColor: 'var(--mc-ok)',
                color: 'var(--mc-ok)',
                backgroundColor: 'color-mix(in srgb, var(--mc-ok) 14%, transparent)'
              }}
            >
              {session.backgroundTaskCount > 1 ? `BG ${session.backgroundTaskCount}` : 'BG'}
            </span>
          )}
          {session.agentStatus === 'needs_input' && (
            <span
              title={session.statusMessage}
              className="shrink-0 rounded bg-[#e0af68]/20 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#e0af68]"
            >
              Czeka na decyzję
            </span>
          )}
          {session.unreadAlert && session.agentStatus === 'done' && (
            <span
              title={session.statusMessage}
              className="shrink-0 rounded bg-[#7dcfff]/20 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#7dcfff]"
            >
              Gotowe
            </span>
          )}
          {session.agentStatus === 'error' && (
            <span
              title={session.statusMessage}
              className="shrink-0 rounded bg-[#f7768e]/20 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#f7768e]"
            >
              Błąd
            </span>
          )}
          {session.isWorker && session.branchName && (
            <span
              title={`Izolowany git worktree (${session.branchName})`}
              className="hidden shrink-0 items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold md:inline-flex"
              style={{
                borderColor: 'var(--mc-accent-2)',
                color: 'var(--mc-accent-2)',
                backgroundColor: 'var(--mc-surface)'
              }}
            >
              <GitBranch className="h-2.5 w-2.5" />
              <span>{session.branchName}</span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {session.isWorker ? (
            <>
              {onMergeWorker && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onMergeWorker(session.id)
                  }}
                  title="Scal gałąź workera do głównego repozytorium i posprzątaj worktree"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-ok)',
                    color: 'var(--mc-ok)'
                  }}
                  className="mc-pixel-btn inline-flex h-6 items-center gap-1 border px-2 text-[10px] font-bold leading-none transition-opacity hover:opacity-90"
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  <span>Merge</span>
                </button>
              )}
              {onCleanupWorker && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onCleanupWorker(session.id)
                  }}
                  title="Usuń worktree i zamknij kartę workera"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-danger)',
                    color: 'var(--mc-danger)'
                  }}
                  className="mc-pixel-btn inline-flex h-6 w-6 items-center justify-center border transition-opacity hover:opacity-90"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          ) : (
            onInjectDirector &&
            (session.profile === 'agy' ||
              session.profile === 'agy-remote' ||
              session.profile === 'claude') && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onInjectDirector(session.id)
                }}
                title="Wstrzyknij tryb Mission Director (delegowanie zadań przez mc-director)"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-accent-2)',
                  color: 'var(--mc-accent-2)'
                }}
                className="mc-pixel-btn inline-flex h-6 items-center gap-1 border px-2 text-[10px] font-bold leading-none transition-opacity hover:opacity-90"
              >
                <Network className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Director</span>
              </button>
            )
          )}

          {session.exited && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onResumeTab(session.id)
                }}
                title="Wznów zakończoną sesję w tym terminalu"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-ok)',
                  color: 'var(--mc-ok)'
                }}
                className="mc-pixel-btn inline-flex h-6 items-center gap-1 border px-2 text-[10px] font-bold leading-none transition-opacity hover:opacity-90"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Wznów</span>
              </button>

              <button
                type="button"
                disabled={isCompacting}
                onClick={(e) => {
                  e.stopPropagation()
                  onCompactAndResumeTab(session.id)
                }}
                title="Skompresuj kontekst (Ollama) i kontynuuj w świeżej sesji"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-accent-2)',
                  color: 'var(--mc-accent-2)'
                }}
                className="mc-pixel-btn inline-flex h-6 items-center gap-1 border px-2 text-[10px] font-bold leading-none transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Sparkles className={['h-3.5 w-3.5', isCompacting ? 'animate-spin' : ''].join(' ')} />
                <span>{isCompacting ? '...' : 'Compact + Wznów'}</span>
              </button>
            </>
          )}

          {canRemote && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onTriggerRemote(session.id)
              }}
              title={
                session.remoteUrl
                  ? `Pokaż kod QR / link Remote (${session.remoteUrl})`
                  : 'Włącz Remote Control w tej sesji agy i pokaż kod QR'
              }
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: session.remoteUrl ? 'var(--mc-accent-2)' : 'var(--mc-border-strong)',
                color: session.remoteUrl ? 'var(--mc-accent-2)' : 'var(--mc-text)'
              }}
              className="mc-pixel-btn inline-flex h-6 w-6 items-center justify-center border transition-opacity hover:opacity-90"
            >
              <QrCode className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenHandoff(session.id)
            }}
            title="Session Handoff (Ollama → Obsidian)"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
            className="mc-pixel-btn inline-flex h-6 w-6 items-center justify-center border transition-opacity hover:opacity-90"
          >
            <FileText className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onCollapse(session.id)
            }}
            title="Zwiń do paska (⌘⇧M)"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
            className="mc-pixel-btn inline-flex h-6 w-6 items-center justify-center border transition-opacity hover:opacity-90"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleFocus(session.id)
            }}
            title={isFocusedMode ? 'Wróć do siatki (⌘⇧F)' : 'Powiększ na pełny ekran (⌘⇧F)'}
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
            className="mc-pixel-btn inline-flex h-6 w-6 items-center justify-center border transition-opacity hover:opacity-90"
          >
            {isFocusedMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onRequestClose(session.id)
            }}
            title="Zamknij terminal (⌘W)"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-danger)'
            }}
            className="mc-pixel-btn inline-flex h-6 w-6 items-center justify-center border transition-opacity hover:opacity-90"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Live Xterm Surface or Dormant Session Resume Panel */}
      <div
        className={[
          'mc-pixel-inset relative min-h-0 flex-1 overflow-hidden',
          crtMode === 'strong'
            ? 'mc-crt-bezel-strong'
            : crtMode === 'light'
              ? 'mc-crt-bezel'
              : ''
        ].join(' ')}
      >
        <div
          className={[
            'relative h-full w-full overflow-hidden',
            crtMode === 'strong'
              ? 'mc-crt-tube-strong'
              : crtMode === 'light'
                ? 'mc-crt-tube'
                : ''
          ].join(' ')}
        >
        {session.dormant ? (
          <div
            className="flex h-full w-full flex-col items-center justify-center p-6 text-center select-none"
            style={{
              backgroundColor: terminalSurfaceCss,
              boxShadow: terminalGlowCss,
              color: 'var(--mc-text)'
            }}
          >
            <div
              className="mc-pixel-card flex w-full max-w-lg flex-col items-center gap-4 border-2 p-6"
              style={{
                backgroundColor: 'var(--mc-surface-solid)',
                borderColor: 'var(--mc-border-strong)'
              }}
            >
              <div className="flex items-center gap-2">
                <Terminal className="h-5 w-5" style={{ color: 'var(--mc-accent)' }} />
                <span className="text-sm font-bold uppercase tracking-wider">
                  Sesja gotowa do wznowienia
                </span>
              </div>

              <div className="flex flex-col items-center gap-1">
                <div className="text-base font-bold">{session.title}</div>
                <div
                  className="max-w-full truncate font-mono text-[11px]"
                  style={{ color: 'var(--mc-text-muted)' }}
                  title={session.cwd}
                >
                  {session.cwd}
                </div>
                <span
                  className={[
                    'mt-1 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none',
                    profileMeta.badgeClass
                  ].join(' ')}
                >
                  {badgeText}
                </span>
              </div>

              {isSummarizing ? (
                <div
                  className="flex w-full items-center justify-center gap-2 border px-3 py-3 text-xs"
                  style={{
                    borderColor: 'var(--mc-border)',
                    backgroundColor: 'var(--mc-surface)',
                    color: 'var(--mc-text-muted)'
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--mc-accent)' }} />
                  <span>Przygotowuję krótkie podsumowanie sesji…</span>
                </div>
              ) : session.resumeSummary ? (
                <div
                  className="flex w-full flex-col gap-2 border p-3 text-left"
                  style={{
                    borderColor: 'var(--mc-border)',
                    backgroundColor: 'var(--mc-surface)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--mc-accent)' }}
                    >
                      Ostatnio w tej sesji
                    </span>
                    <div className="flex items-center gap-1.5">
                      {session.resumeSummary.model && (
                        <span
                          className="rounded border px-1.5 py-0.5 font-mono text-[9px] leading-none opacity-80"
                          style={{
                            borderColor: 'var(--mc-border)',
                            color: 'var(--mc-text-muted)'
                          }}
                          title={session.resumeSummary.model}
                        >
                          {session.resumeSummary.model.startsWith('ollama:')
                            ? 'Ollama'
                            : 'AGY'}
                        </span>
                      )}
                      {onSummarizeTab && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onSummarizeTab(session.id)
                          }}
                          title="Odśwież podsumowanie"
                          className="opacity-70 transition-opacity hover:opacity-100"
                          style={{ color: 'var(--mc-text-muted)' }}
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed select-text" style={{ color: 'var(--mc-text)' }}>
                    {session.resumeSummary.summary}
                  </p>
                  {session.resumeSummary.nextStep && (
                    <p
                      className="border-t pt-2 text-[11px] leading-relaxed select-text"
                      style={{
                        borderColor: 'var(--mc-border)',
                        color: 'var(--mc-accent-2)'
                      }}
                    >
                      → {session.resumeSummary.nextStep}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--mc-text-muted)' }}>
                    Karta została zachowana z poprzedniego uruchomienia. Proces terminala nie jest
                    jeszcze uruchomiony — wybierz sposób wznowienia:
                  </p>
                  {onSummarizeTab && (session.transcriptPath || session.savedBufferTail) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onSummarizeTab(session.id)
                      }}
                      className="inline-flex items-center gap-1 border px-2.5 py-1 text-[11px] opacity-85 transition-opacity hover:opacity-100"
                      style={{
                        borderColor: 'var(--mc-border)',
                        backgroundColor: 'var(--mc-surface)',
                        color: 'var(--mc-accent)'
                      }}
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Wygeneruj podsumowanie</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex w-full flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onResumeTab(session.id)
                  }}
                  className="mc-pixel-btn flex flex-1 items-center justify-center gap-1.5 border-2 px-3 py-2 text-xs font-bold uppercase tracking-wide transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--mc-accent)',
                    borderColor: 'var(--mc-border-strong)',
                    color: '#0b0e14'
                  }}
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Wznów sesję</span>
                </button>

                <button
                  type="button"
                  disabled={isCompacting}
                  onClick={(e) => {
                    e.stopPropagation()
                    onCompactAndResumeTab(session.id)
                  }}
                  className="mc-pixel-btn flex flex-1 items-center justify-center gap-1.5 border-2 px-3 py-2 text-xs font-bold uppercase tracking-wide transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-accent-2)',
                    color: 'var(--mc-accent-2)'
                  }}
                >
                  <Sparkles className={['h-3.5 w-3.5', isCompacting ? 'animate-spin' : ''].join(' ')} />
                  <span>Compact + Wznów</span>
                </button>
              </div>

              <div className="flex w-full items-center justify-between gap-2 border-t pt-3 text-[11px]" style={{ borderColor: 'var(--mc-border)' }}>
                {onStartFreshTab && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onStartFreshTab(session.id)
                    }}
                    className="inline-flex items-center gap-1 opacity-80 transition-opacity hover:opacity-100"
                    style={{ color: 'var(--mc-text)' }}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Nowa czysta sesja</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onRequestClose(session.id)
                  }}
                  className="ml-auto inline-flex items-center gap-1 opacity-80 transition-opacity hover:opacity-100"
                  style={{ color: 'var(--mc-danger)' }}
                >
                  <X className="h-3 w-3" />
                  <span>Zamknij kartę</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <XtermView
            id={session.id}
            cwd={session.cwd}
            profile={session.profile}
            customCommand={session.customCommand}
            resumeConversationId={session.resumeConversationId}
            continueLatest={session.continueLatest}
            autoCompact={session.autoCompact}
            modelName={session.modelName}
            ptyGeneration={session.ptyGeneration}
            xtermTheme={xtermTheme}
            terminalSurfaceCss={terminalSurfaceCss}
            terminalGlowCss={terminalGlowCss}
            fontFamily={fontFamily}
            fontSize={fontSize}
            isVisible={isVisible}
            isActiveCard={isSelected}
            layoutVersion={layoutVersion}
            onActivity={onActivity}
            onUserInput={onUserInput}
            onExit={onExit}
            onFocusCard={onSelect}
          />
        )}
        </div>

        {floatingActive && (
          <>
            {/* Right edge resize */}
            <div
              onMouseDown={(e) => startFreeResize(e, 'e')}
              className="absolute right-0 top-0 bottom-3 z-20 w-1.5 cursor-ew-resize"
            />
            {/* Bottom edge resize */}
            <div
              onMouseDown={(e) => startFreeResize(e, 's')}
              className="absolute right-3 bottom-0 left-0 z-20 h-1.5 cursor-ns-resize"
            />
            {/* Classic Win95 diagonal resize grip */}
            <div
              onMouseDown={(e) => startFreeResize(e, 'se')}
              title="Przeciągnij, aby zmienić rozmiar okna"
              className="absolute right-0 bottom-0 z-30 h-4 w-4 cursor-nwse-resize"
              style={{
                background:
                  'repeating-linear-gradient(135deg, transparent 0px, transparent 2px, var(--mc-border-strong) 2px, var(--mc-border-strong) 4px)'
              }}
            />
          </>
        )}
      </div>
    </div>
  )
}
