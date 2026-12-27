import { useEffect, useState } from 'react'
import {
  Bell,
  Loader2,
  Maximize2,
  Radio,
  Search,
  Settings,
  Volume2,
  VolumeX
} from 'lucide-react'
import type { RemoteControlStatus, UsageQuotaSnapshot } from '@shared/types'
import appIconUrl from '../assets/app-icon.png'

export type GridColumns = 1 | 2
export type WorkspaceLayoutMode = 'ide' | 'grid-2' | 'grid-4'

interface TopBarProps {
  terminalCount: number
  alertCount: number
  hasNeedsInput: boolean
  isFocusedMode: boolean
  remoteStatus: RemoteControlStatus
  remoteBusy: boolean
  usageQuota: UsageQuotaSnapshot | null
  usageLoading: boolean
  soundEnabled: boolean
  onRefreshUsage: () => void
  onToggleSound: () => void
  onOpenAppearance: () => void
  onToggleRemote: () => void
  onOpenPalette: () => void
  onJumpToAlert: () => void
  onExitFocus: () => void
}

function formatUtcClock(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
}

function quotaColor(pct: number | null): string {
  if (pct === null) return 'var(--mc-text-muted)'
  if (pct <= 20) return 'var(--mc-danger)'
  if (pct <= 40) return 'var(--mc-warn)'
  return 'var(--mc-ok)'
}

function formatQuotaTooltip(q: UsageQuotaSnapshot | null): string {
  if (!q) return 'Ładowanie limitów agy usage… (kliknij, aby odświeżyć)'
  if (q.error) return `Błąd odczytu limitów: ${q.error} (kliknij, aby ponowić)`
  const lines: string[] = [
    `Gemini 5h: ${q.gemini.fiveHourPct ?? '?'}%${q.gemini.fiveHourReset ? ` (reset: ${q.gemini.fiveHourReset})` : ''}`,
    `Gemini 7d: ${q.gemini.weeklyPct ?? '?'}%${q.gemini.weeklyReset ? ` (reset: ${q.gemini.weeklyReset})` : ''}`,
    `Claude/GPT 5h: ${q.claudeGpt.fiveHourPct ?? '?'}%${q.claudeGpt.fiveHourReset ? ` (reset: ${q.claudeGpt.fiveHourReset})` : ''}`,
    `Claude/GPT 7d: ${q.claudeGpt.weeklyPct ?? '?'}%${q.claudeGpt.weeklyReset ? ` (reset: ${q.claudeGpt.weeklyReset})` : ''}`,
    'Kliknij, aby odświeżyć limity'
  ]
  return lines.join('\n')
}

export function TopBar({
  terminalCount,
  alertCount,
  hasNeedsInput,
  isFocusedMode,
  remoteStatus,
  remoteBusy,
  usageQuota,
  usageLoading,
  soundEnabled,
  onRefreshUsage,
  onToggleSound,
  onOpenAppearance,
  onToggleRemote,
  onOpenPalette,
  onJumpToAlert,
  onExitFocus
}: TopBarProps): React.JSX.Element {
  const [utcTime, setUtcTime] = useState<string>(() => formatUtcClock(new Date()))

  useEffect(() => {
    const timer = setInterval(() => {
      setUtcTime(formatUtcClock(new Date()))
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <header
      className="app-drag flex h-11 shrink-0 items-center justify-between border-b-2 pl-20 pr-3 backdrop-blur-xs select-none"
      style={{
        backgroundColor: 'var(--mc-chrome)',
        borderColor: 'var(--mc-border)',
        color: 'var(--mc-text)'
      }}
    >
      {/* Left: Brand, Telemetry Status & UTC Clock */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
          <img src={appIconUrl} alt="MC" className="h-5 w-5 shrink-0 rounded-[4px]" />
          <span>Mission Control</span>
        </div>

        <span
          className="hidden items-center gap-1.5 border px-1.5 py-0.5 text-[10px] font-bold tracking-wider sm:inline-flex"
          style={{
            borderColor: hasNeedsInput ? 'var(--mc-warn)' : 'var(--mc-border)',
            color: hasNeedsInput ? 'var(--mc-warn)' : 'var(--mc-ok)',
            backgroundColor: 'var(--mc-surface)'
          }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: hasNeedsInput ? 'var(--mc-warn)' : 'var(--mc-ok)' }}
          />
          {hasNeedsInput ? 'INPUT REQ' : 'SYS NOMINAL'}
        </span>

        {/* 5h & Weekly Quota Telemetry Gauge */}
        <button
          type="button"
          onClick={onRefreshUsage}
          disabled={usageLoading}
          title={formatQuotaTooltip(usageQuota)}
          className="app-no-drag mc-pixel-btn hidden items-center gap-2 border px-2 py-0.5 text-[10px] font-bold tracking-wider transition-opacity hover:opacity-90 md:inline-flex"
          style={{
            borderColor: 'var(--mc-border)',
            backgroundColor: 'var(--mc-surface)',
            color: 'var(--mc-text-muted)'
          }}
        >
          {usageLoading && !usageQuota ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <>
              <span>
                5H{' '}
                <span style={{ color: quotaColor(usageQuota?.gemini.fiveHourPct ?? null) }}>
                  {usageQuota?.gemini.fiveHourPct !== null &&
                  usageQuota?.gemini.fiveHourPct !== undefined
                    ? `${usageQuota.gemini.fiveHourPct}%`
                    : '--'}
                </span>
              </span>
              <span className="opacity-40">|</span>
              <span>
                7D{' '}
                <span style={{ color: quotaColor(usageQuota?.gemini.weeklyPct ?? null) }}>
                  {usageQuota?.gemini.weeklyPct !== null &&
                  usageQuota?.gemini.weeklyPct !== undefined
                    ? `${usageQuota.gemini.weeklyPct}%`
                    : '--'}
                </span>
              </span>
            </>
          )}
        </button>

        <span
          className="hidden text-[10px] font-bold tracking-wider lg:inline"
          style={{ color: 'var(--mc-text-muted)' }}
        >
          {utcTime}
        </span>

        {terminalCount > 0 && (
          <span
            className="border px-1.5 py-0.5 text-[10px] font-bold"
            style={{
              borderColor: 'var(--mc-border)',
              backgroundColor: 'var(--mc-surface)',
              color: 'var(--mc-text-muted)'
            }}
          >
            {terminalCount}
          </span>
        )}
      </div>

      {/* Right: Clean Telemetry & Utility Controls */}
      <div className="app-no-drag flex items-center gap-1.5">
        {isFocusedMode && (
          <button
            type="button"
            onClick={onExitFocus}
            title="Wyjdź z trybu Focus (⌘⇧F)"
            className="mc-pixel-btn flex items-center gap-1 border px-2 py-1 text-[11px] font-bold"
            style={{
              borderColor: 'var(--mc-accent-2)',
              backgroundColor: 'var(--mc-accent-2)',
              color: 'var(--mc-accent-fg)'
            }}
          >
            <Maximize2 className="h-3 w-3" />
            <span>Wyjdź z Focus</span>
          </button>
        )}

        {alertCount > 0 && (
          <button
            type="button"
            onClick={onJumpToAlert}
            title="Przejdź do terminala wymagającego uwagi (⌘⇧U)"
            className="mc-pixel-btn flex items-center gap-1.5 border-2 px-2 py-1 text-xs font-bold transition-colors"
            style={{
              borderColor: hasNeedsInput ? 'var(--mc-warn)' : 'var(--mc-accent-2)',
              backgroundColor: 'var(--mc-surface)',
              color: hasNeedsInput ? 'var(--mc-warn)' : 'var(--mc-accent-2)'
            }}
          >
            <Bell className="h-3.5 w-3.5" />
            <span>{alertCount}</span>
            <kbd className="text-[10px]">⌘⇧U</kbd>
          </button>
        )}

        {/* Command Palette trigger */}
        <button
          type="button"
          onClick={onOpenPalette}
          title="Command Palette (⌘P)"
          className="mc-pixel-btn flex items-center gap-1 border px-2 py-1 text-[11px] font-bold transition-colors hover:opacity-90"
          style={{
            borderColor: 'var(--mc-border)',
            backgroundColor: 'var(--mc-surface)',
            color: 'var(--mc-text-muted)'
          }}
        >
          <Search className="h-3 w-3" />
          <kbd className="text-[10px]">⌘P</kbd>
        </button>

        {/* Remote Control daemon toggle */}
        <button
          type="button"
          onClick={onToggleRemote}
          disabled={remoteBusy}
          title={
            remoteStatus.error
              ? `Błąd Remote Control: ${remoteStatus.error}`
              : remoteStatus.running
                ? `Remote Control: Online (${remoteStatus.instanceName || 'mac-studio'}) — kliknij, aby zatrzymać`
                : 'Remote Control: Offline — kliknij, aby uruchomić demona agy (mac-studio)'
          }
          className="mc-pixel-btn flex items-center gap-1.5 border px-2 py-1 text-[11px] font-bold transition-colors disabled:opacity-60"
          style={{
            borderColor: remoteStatus.running ? 'var(--mc-ok)' : 'var(--mc-border)',
            backgroundColor: 'var(--mc-surface)',
            color: remoteStatus.running ? 'var(--mc-ok)' : 'var(--mc-text-muted)'
          }}
        >
          {remoteBusy ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: remoteStatus.running ? 'var(--mc-ok)' : 'var(--mc-text-muted)'
              }}
            />
          )}
          <Radio className="h-3 w-3" />
          <span className="hidden lg:inline">Remote</span>
        </button>

        {/* Quick Mute/Unmute SFX */}
        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Wycisz dźwięki NASA SFX' : 'Włącz dźwięki NASA SFX'}
          className="mc-pixel-btn border p-1.5 transition-colors hover:opacity-90"
          style={{
            borderColor: 'var(--mc-border)',
            backgroundColor: 'var(--mc-surface)',
            color: soundEnabled ? 'var(--mc-accent-2)' : 'var(--mc-text-muted)'
          }}
        >
          {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
        </button>

        {/* Settings (Layout, MOCR-2 Room, Presets, Appearance, CRT, Fonts, Gallery, Sounds) */}
        <button
          type="button"
          onClick={onOpenAppearance}
          title="Ustawienia (układ okien, sala kontroli, presety, wygląd, CRT, czcionki, dźwięki)"
          className="mc-pixel-btn flex items-center gap-1 border p-1.5 text-[11px] font-bold transition-colors hover:opacity-90"
          style={{
            borderColor: 'var(--mc-border)',
            backgroundColor: 'var(--mc-surface)',
            color: 'var(--mc-text)'
          }}
        >
          <Settings className="h-3.5 w-3.5" style={{ color: 'var(--mc-accent)' }} />
        </button>
      </div>
    </header>
  )
}
