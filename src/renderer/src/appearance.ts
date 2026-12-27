import type { AppLanguage } from '@shared/i18n'

export type AppThemeId = 'apollo-dark' | 'lunar-light' | 'tokyo-night'
export type TerminalPaletteId = 'auto' | 'matrix' | 'fallout' | 'tokyo-night'
export type BackgroundChoice = 'theme-default' | 'builtin-apollo' | 'builtin-lunar' | 'none' | string
export type StripOrientation = 'horizontal' | 'vertical'
export type CrtMode = 'off' | 'light' | 'strong'
export type UiFontId =
  | 'jetbrains'
  | 'chakra-petch'
  | 'pixelify'
  | 'silkscreen'
  | 'share-tech'
  | 'vt323'
  | 'press-start'
  | 'system'
export type TerminalFontId =
  | 'jetbrains'
  | 'space-mono'
  | 'anonymous-pro'
  | 'fira-code'
  | 'ibm-plex'
  | 'share-tech'
  | 'vt323'
  | 'monaco'
  | 'courier'

export interface AppearanceSettings {
  language: AppLanguage
  appTheme: AppThemeId
  terminalPalette: TerminalPaletteId
  background: BackgroundChoice
  terminalOpacity: number // 45..100
  crtMode: CrtMode
  soundEnabled: boolean
  stripOrientation: StripOrientation
  uiFont: UiFontId
  terminalFont: TerminalFontId
}

export type AppearancePresetId = 'system' | 'nasa-night' | 'nasa-light'

export interface AppearancePreset {
  id: AppearancePresetId
  name: string
  subtitle: string
  swatches: [string, string, string]
  patch: Pick<
    AppearanceSettings,
    | 'appTheme'
    | 'terminalPalette'
    | 'background'
    | 'terminalOpacity'
    | 'crtMode'
    | 'uiFont'
    | 'terminalFont'
  >
}

export const APPEARANCE_PRESETS: AppearancePreset[] = [
  {
    id: 'system',
    name: 'System',
    subtitle: 'Tokyo Night • systemowa • bez CRT • 100%',
    swatches: ['#1a1b26', '#7aa2f7', '#9ece6a'],
    patch: {
      appTheme: 'tokyo-night',
      terminalPalette: 'tokyo-night',
      background: 'none',
      terminalOpacity: 100,
      crtMode: 'off',
      uiFont: 'system',
      terminalFont: 'jetbrains'
    }
  },
  {
    id: 'nasa-night',
    name: 'NASA Night',
    subtitle: 'Retro • CRT • Matrix • krycie 50%',
    swatches: ['#1a2029', '#4ade80', '#38e8d0'],
    patch: {
      appTheme: 'apollo-dark',
      terminalPalette: 'matrix',
      background: 'builtin-apollo',
      terminalOpacity: 50,
      crtMode: 'light',
      uiFont: 'chakra-petch',
      terminalFont: 'space-mono'
    }
  },
  {
    id: 'nasa-light',
    name: 'NASA Light',
    subtitle: 'Retro • CRT • Fallout • krycie 70%',
    swatches: ['#d4d4cc', '#ffb627', '#d9480f'],
    patch: {
      appTheme: 'lunar-light',
      terminalPalette: 'fallout',
      background: 'builtin-lunar',
      terminalOpacity: 70,
      crtMode: 'light',
      uiFont: 'share-tech',
      terminalFont: 'space-mono'
    }
  }
]

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  language: 'en',
  appTheme: 'apollo-dark',
  terminalPalette: 'auto',
  background: 'theme-default',
  terminalOpacity: 78,
  crtMode: 'light',
  soundEnabled: true,
  stripOrientation: 'horizontal',
  uiFont: 'jetbrains',
  terminalFont: 'jetbrains'
}

export const UI_FONT_MAP: Record<UiFontId, { label: string; desc: string; css: string }> = {
  jetbrains: {
    label: 'JetBrainsMono Nerd',
    desc: 'Czytelna techniczna (domyślna)',
    css: '"JetBrainsMono Nerd Font Mono", "JetBrains Mono", Menlo, monospace'
  },
  'chakra-petch': {
    label: 'Chakra Petch',
    desc: 'Techniczna retro NASA / sci-fi (PL)',
    css: '"Chakra Petch", "JetBrainsMono Nerd Font Mono", sans-serif'
  },
  pixelify: {
    label: 'Pixelify Sans',
    desc: 'Czytelny pixel art 16-bit (PL)',
    css: '"Pixelify Sans", "JetBrainsMono Nerd Font Mono", monospace'
  },
  silkscreen: {
    label: 'Silkscreen',
    desc: 'Ostry 8-bit retro UI',
    css: '"Silkscreen", "JetBrainsMono Nerd Font Mono", monospace'
  },
  'share-tech': {
    label: 'Share Tech Mono',
    desc: 'Retro-tech NASA / lata 80.',
    css: '"Share Tech Mono", "JetBrainsMono Nerd Font Mono", Menlo, monospace'
  },
  vt323: {
    label: 'VT323 CRT',
    desc: 'Klasyczny komputer CRT',
    css: '"VT323", "JetBrainsMono Nerd Font Mono", Menlo, monospace'
  },
  'press-start': {
    label: 'Press Start 2P',
    desc: '8-bit pixel art z gier',
    css: '"Press Start 2P", "JetBrainsMono Nerd Font Mono", monospace'
  },
  system: {
    label: 'System Sans',
    desc: 'Klasyczny macOS',
    css: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif'
  }
}

export const TERMINAL_FONT_MAP: Record<
  TerminalFontId,
  { label: string; desc: string; css: string; size: number }
> = {
  jetbrains: {
    label: 'JetBrainsMono Nerd',
    desc: 'Pełne ikony git/agy (domyślna)',
    css: '"JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "JetBrains Mono", Menlo, monospace',
    size: 14
  },
  'space-mono': {
    label: 'Space Mono',
    desc: 'Retro komputer NASA / Apollo (PL)',
    css: '"Space Mono", "JetBrainsMono Nerd Font Mono", Menlo, monospace',
    size: 14
  },
  'anonymous-pro': {
    label: 'Anonymous Pro',
    desc: 'Klasyczny terminal programistyczny (PL)',
    css: '"Anonymous Pro", "JetBrainsMono Nerd Font Mono", Menlo, monospace',
    size: 15
  },
  'fira-code': {
    label: 'Fira Code',
    desc: 'Techniczna retro-modern (PL)',
    css: '"Fira Code", "JetBrainsMono Nerd Font Mono", Menlo, monospace',
    size: 14
  },
  'ibm-plex': {
    label: 'IBM Plex Mono',
    desc: 'Techniczna w stylu starych stacji IBM',
    css: '"IBM Plex Mono", "JetBrainsMono Nerd Font Mono", Menlo, monospace',
    size: 14
  },
  'share-tech': {
    label: 'Share Tech Mono',
    desc: 'Retro-tech NASA / konsola',
    css: '"Share Tech Mono", "JetBrainsMono Nerd Font Mono", Menlo, monospace',
    size: 15
  },
  vt323: {
    label: 'VT323 CRT',
    desc: 'Pikselowy terminal CRT',
    css: '"VT323", "JetBrainsMono Nerd Font Mono", Menlo, monospace',
    size: 18
  },
  monaco: {
    label: 'Monaco (Apple 90s)',
    desc: 'Klasyczny Macintosh retro',
    css: 'Monaco, "JetBrainsMono Nerd Font Mono", monospace',
    size: 13
  },
  courier: {
    label: 'Courier New (DOS)',
    desc: 'Klasyczny maszynopis / DOS',
    css: '"Courier New", Courier, monospace',
    size: 14
  }
}

const APPEARANCE_STORAGE_KEY = 'mission-control:appearance'

export function loadAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY)
    if (!raw) return DEFAULT_APPEARANCE
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings> & { scanlines?: boolean }
    const migratedCrtMode: CrtMode =
      parsed.crtMode === 'off' || parsed.crtMode === 'light' || parsed.crtMode === 'strong'
        ? parsed.crtMode
        : typeof parsed.scanlines === 'boolean'
          ? parsed.scanlines
            ? 'light'
            : 'off'
          : DEFAULT_APPEARANCE.crtMode
    return {
      language:
        parsed.language === 'pl' || parsed.language === 'en'
          ? parsed.language
          : DEFAULT_APPEARANCE.language,
      appTheme:
        parsed.appTheme === 'apollo-dark' ||
        parsed.appTheme === 'lunar-light' ||
        parsed.appTheme === 'tokyo-night'
          ? parsed.appTheme
          : DEFAULT_APPEARANCE.appTheme,
      terminalPalette:
        parsed.terminalPalette === 'auto' ||
        parsed.terminalPalette === 'matrix' ||
        parsed.terminalPalette === 'fallout' ||
        parsed.terminalPalette === 'tokyo-night'
          ? parsed.terminalPalette
          : DEFAULT_APPEARANCE.terminalPalette,
      background:
        typeof parsed.background === 'string' && parsed.background.length > 0
          ? parsed.background
          : DEFAULT_APPEARANCE.background,
      terminalOpacity:
        typeof parsed.terminalOpacity === 'number'
          ? Math.min(100, Math.max(45, Math.round(parsed.terminalOpacity)))
          : DEFAULT_APPEARANCE.terminalOpacity,
      crtMode: migratedCrtMode,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_APPEARANCE.soundEnabled,
      stripOrientation:
        parsed.stripOrientation === 'vertical' || parsed.stripOrientation === 'horizontal'
          ? parsed.stripOrientation
          : DEFAULT_APPEARANCE.stripOrientation,
      uiFont:
        parsed.uiFont && parsed.uiFont in UI_FONT_MAP
          ? (parsed.uiFont as UiFontId)
          : DEFAULT_APPEARANCE.uiFont,
      terminalFont:
        parsed.terminalFont && parsed.terminalFont in TERMINAL_FONT_MAP
          ? (parsed.terminalFont as TerminalFontId)
          : DEFAULT_APPEARANCE.terminalFont
    }
  } catch {
    return DEFAULT_APPEARANCE
  }
}

export function saveAppearance(settings: AppearanceSettings): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota errors
  }
}
