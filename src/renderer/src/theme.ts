import type { ITheme } from '@xterm/xterm'
import type { LaunchProfile } from '@shared/types'
import type { AppThemeId, TerminalPaletteId } from './appearance'

export const TERMINAL_FONT_FAMILY =
  '"JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "JetBrains Mono", "SF Mono", Menlo, monospace'

export const TERMINAL_FONT_SIZE = 14

interface ResolvedTerminalPalette {
  xtermTheme: ITheme
  bgRgb: [number, number, number]
  crtGlowCss: string
}

export const TOKYO_NIGHT_THEME: ITheme = {
  background: '#1a1b26',
  foreground: '#c0caf5',
  cursor: '#c0caf5',
  cursorAccent: '#1a1b26',
  selectionBackground: '#33467c',
  selectionForeground: '#c0caf5',
  black: '#15161e',
  red: '#f7768e',
  green: '#9ece6a',
  yellow: '#e0af68',
  blue: '#7aa2f7',
  magenta: '#bb9af7',
  cyan: '#7dcfff',
  white: '#a9b1d6',
  brightBlack: '#414868',
  brightRed: '#f7768e',
  brightGreen: '#9ece6a',
  brightYellow: '#e0af68',
  brightBlue: '#7aa2f7',
  brightMagenta: '#bb9af7',
  brightCyan: '#7dcfff',
  brightWhite: '#c0caf5'
}

const APOLLO_DARK_XTERM: ITheme = {
  background: '#10141f',
  foreground: '#d8e6ff',
  cursor: '#ffb000',
  cursorAccent: '#10141f',
  selectionBackground: '#263a5e',
  selectionForeground: '#ffffff',
  black: '#0c1018',
  red: '#ff5c77',
  green: '#5af78e',
  yellow: '#ffb000',
  blue: '#5aa9ff',
  magenta: '#c594ff',
  cyan: '#38f2d4',
  white: '#c6d4ec',
  brightBlack: '#4a5772',
  brightRed: '#ff7a90',
  brightGreen: '#7efaa8',
  brightYellow: '#ffd166',
  brightBlue: '#7cc0ff',
  brightMagenta: '#d8b4ff',
  brightCyan: '#6ff7e2',
  brightWhite: '#f0f6ff'
}

const LUNAR_LIGHT_XTERM: ITheme = {
  background: '#eae8e0',
  foreground: '#1e222b',
  cursor: '#d9480f',
  cursorAccent: '#eae8e0',
  selectionBackground: '#c7d3e3',
  selectionForeground: '#11141a',
  black: '#1e222b',
  red: '#c92a2a',
  green: '#23703e',
  yellow: '#b55d00',
  blue: '#1c5d99',
  magenta: '#7b3fa0',
  cyan: '#0b7285',
  white: '#5c6370',
  brightBlack: '#6b7280',
  brightRed: '#e03131',
  brightGreen: '#2f855a',
  brightYellow: '#d97706',
  brightBlue: '#2563eb',
  brightMagenta: '#9333ea',
  brightCyan: '#0891b2',
  brightWhite: '#11141a'
}

const MATRIX_XTERM: ITheme = {
  background: '#061009',
  foreground: '#72f59f',
  cursor: '#a7ffcb',
  cursorAccent: '#061009',
  selectionBackground: '#1d5e35',
  selectionForeground: '#ffffff',
  black: '#040a06',
  red: '#ff6b7a',
  green: '#34d369',
  yellow: '#facc15',
  blue: '#38bdf8',
  magenta: '#c084fc',
  cyan: '#22d3ee',
  white: '#d4fce3',
  brightBlack: '#4d7c5d',
  brightRed: '#ff8fa0',
  brightGreen: '#6eff9f',
  brightYellow: '#fde047',
  brightBlue: '#7dd3fc',
  brightMagenta: '#d8b4fe',
  brightCyan: '#67e8f9',
  brightWhite: '#f4fff8'
}

const FALLOUT_AMBER_XTERM: ITheme = {
  background: '#140e06',
  foreground: '#ffb627',
  cursor: '#ffd466',
  cursorAccent: '#140e06',
  selectionBackground: '#4d3210',
  selectionForeground: '#fff3d1',
  black: '#0d0904',
  red: '#ff5e3a',
  green: '#c9c24b',
  yellow: '#ffb627',
  blue: '#e89643',
  magenta: '#f08a5d',
  cyan: '#ffd466',
  white: '#e8c488',
  brightBlack: '#6e522c',
  brightRed: '#ff7d5e',
  brightGreen: '#ded86a',
  brightYellow: '#ffd166',
  brightBlue: '#f5b066',
  brightMagenta: '#f7aa86',
  brightCyan: '#ffe599',
  brightWhite: '#fff4d6'
}

export function resolveTerminalPalette(
  appTheme: AppThemeId,
  paletteId: TerminalPaletteId,
  opacityPercent: number
): { xtermTheme: ITheme; surfaceCss: string; crtGlowCss: string } {
  const effective: ResolvedTerminalPalette = (() => {
    if (paletteId === 'matrix') {
      return {
        xtermTheme: MATRIX_XTERM,
        bgRgb: [8, 28, 14],
        crtGlowCss: 'inset 0 0 42px rgba(57, 231, 107, 0.18), inset 0 0 4px rgba(92, 255, 138, 0.25)'
      }
    }
    if (paletteId === 'fallout') {
      return {
        xtermTheme: FALLOUT_AMBER_XTERM,
        bgRgb: [36, 22, 7],
        crtGlowCss: 'inset 0 0 42px rgba(255, 176, 0, 0.2), inset 0 0 4px rgba(255, 200, 60, 0.25)'
      }
    }
    if (paletteId === 'tokyo-night') {
      return {
        xtermTheme: TOKYO_NIGHT_THEME,
        bgRgb: [26, 27, 38],
        crtGlowCss: 'none'
      }
    }
    // Auto — match active app theme
    if (appTheme === 'lunar-light') {
      return {
        xtermTheme: LUNAR_LIGHT_XTERM,
        bgRgb: [236, 234, 226],
        crtGlowCss: 'inset 2px 2px 0 rgba(107, 107, 100, 0.65), inset -2px -2px 0 rgba(255, 255, 255, 0.8)'
      }
    }
    if (appTheme === 'tokyo-night') {
      return {
        xtermTheme: TOKYO_NIGHT_THEME,
        bgRgb: [26, 27, 38],
        crtGlowCss: 'none'
      }
    }
    return {
      xtermTheme: APOLLO_DARK_XTERM,
      bgRgb: [12, 18, 32],
      crtGlowCss: 'inset 0 0 36px rgba(56, 242, 212, 0.1)'
    }
  })()

  const alpha = Math.min(1, Math.max(0.45, opacityPercent / 100))
  const [r, g, b] = effective.bgRgb
  const surfaceCss = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`

  // Always render xterm canvas with transparent background so our live tinted surfaceCss & CRT glow show immediately
  const xtermTheme: ITheme = {
    ...effective.xtermTheme,
    background: 'rgba(0, 0, 0, 0)'
  }

  return { xtermTheme, surfaceCss, crtGlowCss: effective.crtGlowCss }
}

export const PROFILE_META: Record<
  LaunchProfile,
  { label: string; badgeClass: string; defaultCmd?: string }
> = {
  agy: {
    label: 'agy',
    badgeClass: 'bg-[#7aa2f7]/15 text-[#7aa2f7] border-[#7aa2f7]/35'
  },
  'agy-remote': {
    label: 'agy-remote',
    badgeClass: 'bg-[#38f2d4]/15 text-[#38f2d4] border-[#38f2d4]/40'
  },
  claude: {
    label: 'claude',
    badgeClass: 'bg-[#ffb000]/15 text-[#e09100] border-[#ffb000]/40'
  },
  codex: {
    label: 'codex',
    badgeClass: 'bg-[#5af78e]/15 text-[#2ca858] border-[#5af78e]/40'
  },
  zsh: {
    label: 'zsh',
    badgeClass: 'bg-[#565f89]/20 text-[var(--mc-text-muted)] border-[#565f89]/40'
  },
  custom: {
    label: 'cmd',
    badgeClass: 'bg-[#bb9af7]/15 text-[#a076e8] border-[#bb9af7]/40'
  }
}
