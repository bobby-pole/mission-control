import { X } from 'lucide-react'
import type { StripOrientation } from '../appearance'
import { PROFILE_META } from '../theme'
import { StatusIcon } from './StatusIcon'
import type { TerminalSession } from './TerminalCard'

interface CollapsedStripProps {
  sessions: TerminalSession[]
  label: string
  orientation: StripOrientation
  onExpand: (id: string) => void
  onRequestClose: (id: string) => void
}

export function CollapsedStrip({
  sessions,
  label,
  orientation,
  onExpand,
  onRequestClose
}: CollapsedStripProps): React.JSX.Element | null {
  if (sessions.length === 0) return null

  const isVertical = orientation === 'vertical'

  return (
    <div
      className={[
        'flex shrink-0 gap-1.5 backdrop-blur-xs select-none',
        isVertical
          ? 'w-11 flex-col items-center overflow-y-auto border-r-2 px-1 py-2'
          : 'flex-row items-center overflow-x-auto border-b-2 px-3 py-1.5'
      ].join(' ')}
      style={{
        backgroundColor: 'var(--mc-chrome)',
        borderColor: 'var(--mc-border)',
        color: 'var(--mc-text)'
      }}
    >
      <span
        className="shrink-0 text-[9px] font-bold uppercase tracking-wider"
        style={{
          color: 'var(--mc-text-muted)',
          ...(isVertical
            ? { writingMode: 'vertical-rl', transform: 'rotate(180deg)', marginBottom: '4px' }
            : { marginRight: '4px' })
        }}
      >
        {label}
      </span>

      {sessions.map((session) => {
        const profileMeta = PROFILE_META[session.profile]
        const badgeText =
          session.profile === 'custom' && session.customCommand
            ? session.customCommand.split(/\s+/)[0]
            : profileMeta.label

        const pillBorderColor =
          session.agentStatus === 'needs_input'
            ? 'var(--mc-warn)'
            : session.agentStatus === 'error'
              ? 'var(--mc-danger)'
              : session.unreadAlert && session.agentStatus === 'done'
                ? 'var(--mc-accent-2)'
                : 'var(--mc-border-strong)'

        return (
          <div
            key={session.id}
            onClick={() => onExpand(session.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onExpand(session.id)
              }
            }}
            title={
              session.statusMessage
                ? `${session.title} — ${session.statusMessage}`
                : `Rozwiń ${session.title}`
            }
            style={{
              borderColor: pillBorderColor,
              backgroundColor: 'var(--mc-surface)'
            }}
            className={[
              'mc-pixel-btn group flex shrink-0 cursor-pointer items-center gap-1.5 border-2 text-xs transition-colors hover:opacity-90',
              isVertical ? 'w-8 flex-col justify-between px-1 py-2' : 'flex-row px-2.5 py-1'
            ].join(' ')}
          >
            <StatusIcon
              status={session.agentStatus}
              isActiveOutput={session.isActiveOutput}
              exited={session.exited}
              size="sm"
              workingTitle={
                session.backgroundTaskCount && session.backgroundTaskCount > 0
                  ? `W tle (${session.backgroundTaskCount}): ${session.backgroundTaskLabel || 'proces potomny'}`
                  : undefined
              }
            />

            <span
              className={[
                'truncate font-bold',
                isVertical ? 'max-h-[120px] text-[11px]' : 'max-w-[160px]'
              ].join(' ')}
              style={
                isVertical
                  ? { writingMode: 'vertical-rl', transform: 'rotate(180deg)' }
                  : undefined
              }
            >
              {session.title}
            </span>

            {!isVertical && (
              <span
                className={[
                  'border px-1 py-0.5 font-mono text-[10px] leading-none',
                  profileMeta.badgeClass
                ].join(' ')}
              >
                {badgeText}
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onRequestClose(session.id)
              }}
              title="Zamknij"
              className={[
                'p-0.5 opacity-0 transition-opacity hover:text-[#ff5c77] group-hover:opacity-100',
                isVertical ? 'mt-0.5' : 'ml-0.5'
              ].join(' ')}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
