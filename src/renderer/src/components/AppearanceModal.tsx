import {
  BookmarkPlus,
  Columns2,
  Globe,
  ImagePlus,
  LayoutGrid,
  Monitor,
  Rocket,
  Settings,
  Square,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import type { CustomBackgroundItem } from '@shared/types'
import { useI18n } from '../i18n'
import type { WorkspacePreset } from '../presets'
import type { FlightRoomPlacement } from './FlightControlRoom'
import type { WorkspaceLayoutMode } from './TopBar'
import {
  APPEARANCE_PRESETS,
  TERMINAL_FONT_MAP,
  UI_FONT_MAP,
  type AppearanceSettings,
  type AppThemeId,
  type TerminalFontId,
  type TerminalPaletteId,
  type UiFontId
} from '../appearance'
import bgApolloEarth from '../assets/bg-apollo-earth.jpg'
import bgLunarLight from '../assets/bg-lunar-light.jpg'
import { playQuindarBeep, playTelemetryPing, playUiClick } from '../soundEngine'

interface AppearanceModalProps {
  isOpen: boolean
  settings: AppearanceSettings
  customBackgrounds: CustomBackgroundItem[]
  layoutMode: WorkspaceLayoutMode
  flightRoomPlacement: FlightRoomPlacement
  terminalCount: number
  presets: WorkspacePreset[]
  onSetLayoutMode: (mode: WorkspaceLayoutMode) => void
  onChangeFlightRoom: (next: FlightRoomPlacement) => void
  onOpenSavePreset: () => void
  onApplyPreset: (preset: WorkspacePreset) => void
  onDeletePreset: (id: string) => void
  onChange: (next: AppearanceSettings) => void
  onAddBackground: () => Promise<void>
  onDeleteBackground: (id: string) => Promise<void>
  onClose: () => void
}

const APP_THEMES: Array<{
  id: AppThemeId
  name: string
  subtitle: string
  swatches: [string, string, string]
}> = [
  {
    id: 'apollo-dark',
    name: 'Apollo Deep Space',
    subtitle: 'Stalowy grafit • akcenty Matrix',
    swatches: ['#1a2029', '#4ade80', '#38e8d0']
  },
  {
    id: 'lunar-light',
    name: 'NASA Lunar Light',
    subtitle: 'Jasny szary • pixel retro',
    swatches: ['#e4e2da', '#d9480f', '#1c5d99']
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    subtitle: 'Klasyczny ciemny',
    swatches: ['#1a1b26', '#7aa2f7', '#9ece6a']
  }
]

const TERMINAL_PALETTES: Array<{
  id: TerminalPaletteId
  name: string
  desc: string
  swatches: [string, string, string]
}> = [
  {
    id: 'auto',
    name: 'Auto (motyw)',
    desc: 'Dopasowany do wybranego motywu',
    swatches: ['#141a28', '#38f2d4', '#ffb000']
  },
  {
    id: 'matrix',
    name: 'Matrix Phosphor',
    desc: 'Zielony CRT + kolorowanie kodu',
    swatches: ['#07110a', '#5cff8a', '#2ee6c5']
  },
  {
    id: 'fallout',
    name: 'Fallout Amber',
    desc: 'Bursztynowy CRT + kolorowanie kodu',
    swatches: ['#140e06', '#ffb627', '#ff5e3a']
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    desc: 'Klasyczna paleta kolorów',
    swatches: ['#1a1b26', '#7aa2f7', '#bb9af7']
  }
]

export function AppearanceModal({
  isOpen,
  settings,
  customBackgrounds,
  layoutMode,
  flightRoomPlacement,
  terminalCount,
  presets,
  onSetLayoutMode,
  onChangeFlightRoom,
  onOpenSavePreset,
  onApplyPreset,
  onDeletePreset,
  onChange,
  onAddBackground,
  onDeleteBackground,
  onClose
}: AppearanceModalProps): React.JSX.Element | null {
  const { t } = useI18n()
  if (!isOpen) return null

  const update = (patch: Partial<AppearanceSettings>): void => {
    onChange({ ...settings, ...patch })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="mc-pixel-card flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden border-2"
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
            borderColor: 'var(--mc-border)',
            backgroundColor: 'var(--mc-title-active-bg)',
            color: 'var(--mc-title-active-fg)'
          }}
        >
          <div className="flex items-center gap-2">
            <Settings className="h-3.5 w-3.5" />
            <h2 className="text-xs font-bold uppercase tracking-wider">
              {t('appearance.title')}
            </h2>
          </div>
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
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
          {/* Language switcher (EN / PL) */}
          <section
            className="mc-pixel-btn flex flex-wrap items-center justify-between gap-3 border-2 p-2.5"
            style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
          >
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4" style={{ color: 'var(--mc-accent)' }} />
              <div>
                <div className="text-xs font-bold">{t('appearance.language')}</div>
                <div className="text-[10px]" style={{ color: 'var(--mc-text-muted)' }}>
                  {t('appearance.languageDesc')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'en', label: 'EN · English' },
                  { id: 'pl', label: 'PL · Polski' }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ language: opt.id })}
                  className="mc-pixel-btn border px-2.5 py-1 text-[11px] font-bold"
                  style={{
                    borderColor:
                      settings.language === opt.id ? 'var(--mc-accent)' : 'var(--mc-border-strong)',
                    backgroundColor:
                      settings.language === opt.id ? 'var(--mc-accent)' : 'var(--mc-surface)',
                    color:
                      settings.language === opt.id ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* 0. Workspace Layout, Flight Control Room & Presets */}
          <section className="flex flex-col gap-3">
            <div
              className="text-[10px] font-bold uppercase tracking-widest"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              Obszar roboczy i Sala Kontroli
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Window Layout Mode */}
              <div
                className="mc-pixel-btn flex flex-col gap-2 border-2 p-2.5"
                style={{ borderColor: 'var(--mc-border)' }}
              >
                <span className="text-[11px] font-bold">Układ okien terminali</span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'ide', label: '1 okno', icon: Square },
                      { id: 'grid-2', label: '2 kol.', icon: Columns2 },
                      { id: 'grid-4', label: 'Siatka 4', icon: LayoutGrid }
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon
                    const active = layoutMode === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSetLayoutMode(opt.id)}
                        className="mc-pixel-btn flex items-center justify-center gap-1 border px-1.5 py-1.5 text-[10px] font-bold transition-colors"
                        style={{
                          borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border)',
                          backgroundColor: active ? 'var(--mc-accent)' : 'transparent',
                          color: active ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
                        }}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{opt.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Flight Control Room Visibility & Placement */}
              <div
                className="mc-pixel-btn flex flex-col gap-2 border-2 p-2.5"
                style={{ borderColor: 'var(--mc-border)' }}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-bold">
                  <Rocket className="h-3 w-3" style={{ color: 'var(--mc-accent)' }} />
                  <span>Widok sali kontroli (MOCR-2)</span>
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'hidden', label: 'Wył.' },
                      { id: 'floating', label: 'Okno' },
                      { id: 'dock', label: 'Dok' },
                      { id: 'grid', label: 'Siatka' }
                    ] as const
                  ).map((opt) => {
                    const active = flightRoomPlacement === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeFlightRoom(opt.id)}
                        className="mc-pixel-btn border px-1.5 py-1.5 text-[10px] font-bold transition-colors"
                        style={{
                          borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border)',
                          backgroundColor: active ? 'var(--mc-accent)' : 'transparent',
                          color: active ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
                        }}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Saved Layouts / Presets */}
            <div
              className="mc-pixel-btn flex flex-col gap-2 border-2 p-2.5"
              style={{ borderColor: 'var(--mc-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold">Zapisane układy sesji (Presety)</span>
                <button
                  type="button"
                  disabled={terminalCount === 0}
                  onClick={() => {
                    onClose()
                    onOpenSavePreset()
                  }}
                  title={
                    terminalCount === 0
                      ? 'Otwórz przynajmniej jeden terminal, aby zapisać układ'
                      : 'Zapisz obecny układ sesji jako preset'
                  }
                  className="mc-pixel-btn flex items-center gap-1 border px-2 py-1 text-[10px] font-bold transition-opacity hover:opacity-90 disabled:opacity-40"
                  style={{
                    borderColor: 'var(--mc-accent)',
                    color: 'var(--mc-accent)'
                  }}
                >
                  <BookmarkPlus className="h-3 w-3" />
                  <span>Zapisz obecny układ</span>
                </button>
              </div>

              {presets.length === 0 ? (
                <div className="text-[10px]" style={{ color: 'var(--mc-text-muted)' }}>
                  Brak zapisanych presetów. Otwórz kilka terminali i kliknij „Zapisz obecny układ”.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex items-center gap-1 border px-2 py-1 text-[10px]"
                      style={{
                        borderColor: 'var(--mc-border-strong)',
                        backgroundColor: 'var(--mc-bg)'
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onClose()
                          onApplyPreset(preset)
                        }}
                        className="font-bold hover:underline"
                        style={{ color: 'var(--mc-text)' }}
                      >
                        {preset.name} ({preset.sessions.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(preset.id)}
                        title="Usuń preset"
                        className="opacity-60 hover:text-[var(--mc-danger)] hover:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 0.5 Quick Appearance Presets (System / NASA Night / NASA Light) */}
          <section>
            <div
              className="mb-2 text-[10px] font-bold uppercase tracking-widest"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              Gotowe presety wyglądu
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {APPEARANCE_PRESETS.map((preset) => {
                const isExactMatch =
                  settings.appTheme === preset.patch.appTheme &&
                  settings.terminalPalette === preset.patch.terminalPalette &&
                  settings.crtMode === preset.patch.crtMode &&
                  settings.terminalOpacity === preset.patch.terminalOpacity &&
                  settings.uiFont === preset.patch.uiFont &&
                  settings.terminalFont === preset.patch.terminalFont
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => update(preset.patch)}
                    className="mc-pixel-btn flex flex-col items-start gap-1.5 border-2 p-2.5 text-left transition-all"
                    style={{
                      borderColor: isExactMatch ? 'var(--mc-accent)' : 'var(--mc-border-strong)',
                      backgroundColor: isExactMatch ? 'var(--mc-chrome)' : 'var(--mc-surface)'
                    }}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="text-xs font-bold">{preset.name}</span>
                      <div className="flex items-center gap-1">
                        {preset.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-3 w-3 border border-black/30"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--mc-text-muted)' }}>
                      {preset.subtitle}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 1. App Theme (Colors only) */}
          <section>
            <div
              className="mb-2 text-[10px] font-bold uppercase tracking-widest"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              Kolory aplikacji (niezależnie od presetu)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {APP_THEMES.map((theme) => {
                const active = settings.appTheme === theme.id
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => update({ appTheme: theme.id })}
                    className="mc-pixel-btn flex flex-col items-start gap-1.5 border-2 p-2.5 text-left transition-all"
                    style={{
                      borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border)',
                      backgroundColor: active ? 'var(--mc-chrome)' : 'transparent'
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      {theme.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3 w-3 border border-black/30"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="text-xs font-bold">{theme.name}</div>
                    <div className="text-[10px]" style={{ color: 'var(--mc-text-muted)' }}>
                      {theme.subtitle}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 2. Terminal Color Palette */}
          <section>
            <div
              className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>Styl i kolory terminali</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {TERMINAL_PALETTES.map((pal) => {
                const active = settings.terminalPalette === pal.id
                return (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => update({ terminalPalette: pal.id })}
                    className="mc-pixel-btn flex items-center justify-between gap-2 border-2 px-3 py-2 text-left transition-all"
                    style={{
                      borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border)',
                      backgroundColor: active ? 'var(--mc-chrome)' : 'transparent'
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{pal.name}</div>
                      <div
                        className="truncate text-[10px]"
                        style={{ color: 'var(--mc-text-muted)' }}
                      >
                        {pal.desc}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {pal.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3.5 w-3.5 border border-black/30"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 2.5 Fonts (App UI & Terminal separately) */}
          <section>
            <div
              className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              <Type className="h-3.5 w-3.5" />
              <span>Czcionki (osobno dla interfejsu i terminala)</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                className="mc-pixel-btn flex flex-col gap-1.5 border-2 p-2.5"
                style={{ borderColor: 'var(--mc-border)' }}
              >
                <label className="text-[11px] font-bold">Czcionka aplikacji (UI)</label>
                <select
                  value={settings.uiFont}
                  onChange={(e) => update({ uiFont: e.target.value as UiFontId })}
                  className="mc-pixel-inset border px-2 py-1.5 text-xs font-bold outline-none"
                  style={{
                    borderColor: 'var(--mc-border-strong)',
                    backgroundColor: 'var(--mc-bg)',
                    color: 'var(--mc-text)'
                  }}
                >
                  {(Object.keys(UI_FONT_MAP) as UiFontId[]).map((key) => (
                    <option key={key} value={key}>
                      {UI_FONT_MAP[key].label} — {UI_FONT_MAP[key].desc}
                    </option>
                  ))}
                </select>
              </div>

              <div
                className="mc-pixel-btn flex flex-col gap-1.5 border-2 p-2.5"
                style={{ borderColor: 'var(--mc-border)' }}
              >
                <label className="text-[11px] font-bold">Czcionka terminala</label>
                <select
                  value={settings.terminalFont}
                  onChange={(e) => update({ terminalFont: e.target.value as TerminalFontId })}
                  className="mc-pixel-inset border px-2 py-1.5 text-xs font-bold outline-none"
                  style={{
                    borderColor: 'var(--mc-border-strong)',
                    backgroundColor: 'var(--mc-bg)',
                    color: 'var(--mc-text)'
                  }}
                >
                  {(Object.keys(TERMINAL_FONT_MAP) as TerminalFontId[]).map((key) => (
                    <option key={key} value={key}>
                      {TERMINAL_FONT_MAP[key].label} — {TERMINAL_FONT_MAP[key].desc}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 3. Background Gallery */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span
                className="text-[10px] font-bold uppercase tracking-widest"
                style={{ color: 'var(--mc-text-muted)' }}
              >
                Galeria tła
              </span>
              <button
                type="button"
                onClick={() => void onAddBackground()}
                className="mc-pixel-btn flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-bold"
                style={{
                  borderColor: 'var(--mc-accent)',
                  color: 'var(--mc-accent)'
                }}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Dodaj grafikę</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {/* Theme Default */}
              <button
                type="button"
                onClick={() => update({ background: 'theme-default' })}
                className="mc-pixel-btn group relative flex h-20 flex-col justify-end overflow-hidden border-2 p-1.5 text-left"
                style={{
                  borderColor:
                    settings.background === 'theme-default'
                      ? 'var(--mc-accent)'
                      : 'var(--mc-border)'
                }}
              >
                <img
                  src={settings.appTheme === 'lunar-light' ? bgLunarLight : bgApolloEarth}
                  alt="Auto"
                  className="absolute inset-0 h-full w-full object-cover opacity-85"
                />
                <span className="relative z-10 bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  Auto (motyw)
                </span>
              </button>

              {/* Built-in Apollo Earth */}
              <button
                type="button"
                onClick={() => update({ background: 'builtin-apollo' })}
                className="mc-pixel-btn relative flex h-20 flex-col justify-end overflow-hidden border-2 p-1.5 text-left"
                style={{
                  borderColor:
                    settings.background === 'builtin-apollo'
                      ? 'var(--mc-accent)'
                      : 'var(--mc-border)'
                }}
              >
                <img
                  src={bgApolloEarth}
                  alt="Apollo Earth"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <span className="relative z-10 bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  Apollo Earth
                </span>
              </button>

              {/* Built-in Lunar Light */}
              <button
                type="button"
                onClick={() => update({ background: 'builtin-lunar' })}
                className="mc-pixel-btn relative flex h-20 flex-col justify-end overflow-hidden border-2 p-1.5 text-left"
                style={{
                  borderColor:
                    settings.background === 'builtin-lunar'
                      ? 'var(--mc-accent)'
                      : 'var(--mc-border)'
                }}
              >
                <img
                  src={bgLunarLight}
                  alt="Lunar Blueprint"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <span className="relative z-10 bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  Lunar Moon
                </span>
              </button>

              {/* None */}
              <button
                type="button"
                onClick={() => update({ background: 'none' })}
                className="mc-pixel-btn flex h-20 items-center justify-center border-2 text-[11px] font-bold"
                style={{
                  borderColor:
                    settings.background === 'none' ? 'var(--mc-accent)' : 'var(--mc-border)',
                  backgroundColor: 'var(--mc-bg)',
                  color: 'var(--mc-text-muted)'
                }}
              >
                Brak tła
              </button>

              {/* User Custom Backgrounds */}
              {customBackgrounds.map((bg) => {
                const active = settings.background === bg.id
                return (
                  <div
                    key={bg.id}
                    onClick={() => update({ background: bg.id })}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        update({ background: bg.id })
                      }
                    }}
                    className="mc-pixel-btn group relative flex h-20 cursor-pointer flex-col justify-end overflow-hidden border-2 p-1.5 text-left"
                    style={{
                      borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border)'
                    }}
                  >
                    <img
                      src={bg.dataUrl}
                      alt={bg.name}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void onDeleteBackground(bg.id)
                      }}
                      title="Usuń z galerii"
                      className="absolute right-1 top-1 z-20 bg-black/75 p-1 text-[#ff5c77] opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                    <span className="relative z-10 truncate bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {bg.name}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>

          {/* 4. Opacity, CRT & Retro NASA SFX */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Opacity + Scanlines */}
            <div
              className="mc-pixel-btn flex flex-col gap-3 border-2 p-3"
              style={{ borderColor: 'var(--mc-border)' }}
            >
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-bold">
                  <span>Krycie terminali</span>
                  <span style={{ color: 'var(--mc-accent)' }}>{settings.terminalOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={100}
                  step={5}
                  value={settings.terminalOpacity}
                  onChange={(e) => update({ terminalOpacity: Number(e.target.value) })}
                  className="w-full accent-[var(--mc-accent)]"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span>Tryb CRT (kineskop)</span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'off', label: 'Wył.' },
                      { id: 'light', label: 'Subtelny' },
                      { id: 'strong', label: 'Mocny' }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => update({ crtMode: opt.id })}
                      className="mc-pixel-btn border px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        borderColor:
                          settings.crtMode === opt.id ? 'var(--mc-accent)' : 'var(--mc-border)',
                        backgroundColor:
                          settings.crtMode === opt.id ? 'var(--mc-accent)' : 'transparent',
                        color:
                          settings.crtMode === opt.id ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span>Zwinięte okna</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => update({ stripOrientation: 'horizontal' })}
                    className="mc-pixel-btn border px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      borderColor:
                        settings.stripOrientation === 'horizontal'
                          ? 'var(--mc-accent)'
                          : 'var(--mc-border)',
                      backgroundColor:
                        settings.stripOrientation === 'horizontal'
                          ? 'var(--mc-accent)'
                          : 'transparent',
                      color:
                        settings.stripOrientation === 'horizontal'
                          ? 'var(--mc-accent-fg)'
                          : 'var(--mc-text)'
                    }}
                  >
                    Poziomo
                  </button>
                  <button
                    type="button"
                    onClick={() => update({ stripOrientation: 'vertical' })}
                    className="mc-pixel-btn border px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      borderColor:
                        settings.stripOrientation === 'vertical'
                          ? 'var(--mc-accent)'
                          : 'var(--mc-border)',
                      backgroundColor:
                        settings.stripOrientation === 'vertical'
                          ? 'var(--mc-accent)'
                          : 'transparent',
                      color:
                        settings.stripOrientation === 'vertical'
                          ? 'var(--mc-accent-fg)'
                          : 'var(--mc-text)'
                    }}
                  >
                    Pionowo
                  </button>
                </div>
              </div>
            </div>

            {/* Retro NASA Sound Effects */}
            <div
              className="mc-pixel-btn flex flex-col justify-between gap-2.5 border-2 p-3"
              style={{ borderColor: 'var(--mc-border)' }}
            >
              <label className="flex cursor-pointer items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5">
                  {settings.soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" style={{ color: 'var(--mc-accent)' }} />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" style={{ color: 'var(--mc-text-muted)' }} />
                  )}
                  <span>Dźwięki NASA SFX</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => update({ soundEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[var(--mc-accent)]"
                />
              </label>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => playQuindarBeep()}
                  className="mc-pixel-btn border px-2 py-1 text-[10px] font-bold hover:opacity-80"
                  style={{ borderColor: 'var(--mc-border-strong)' }}
                >
                  ▶ Quindar (Decyzja)
                </button>
                <button
                  type="button"
                  onClick={() => playTelemetryPing()}
                  className="mc-pixel-btn border px-2 py-1 text-[10px] font-bold hover:opacity-80"
                  style={{ borderColor: 'var(--mc-border-strong)' }}
                >
                  ▶ Telemetry (Gotowe)
                </button>
                <button
                  type="button"
                  onClick={() => playUiClick('open')}
                  className="mc-pixel-btn border px-2 py-1 text-[10px] font-bold hover:opacity-80"
                  style={{ borderColor: 'var(--mc-border-strong)' }}
                >
                  ▶ UI Click
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end border-t-2 px-4 py-2.5"
          style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="mc-pixel-btn px-4 py-1.5 text-xs font-bold uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--mc-accent)',
              color: 'var(--mc-accent-fg)'
            }}
          >
            Gotowe
          </button>
        </div>
      </div>
    </div>
  )
}
