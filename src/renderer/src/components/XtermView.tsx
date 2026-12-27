import { useEffect, useRef } from 'react'
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import type { LaunchProfile } from '@shared/types'
import { TERMINAL_FONT_FAMILY, TERMINAL_FONT_SIZE } from '../theme'

interface XtermViewProps {
  id: string
  cwd: string
  profile: LaunchProfile
  customCommand?: string
  resumeConversationId?: string
  continueLatest?: boolean
  autoCompact?: boolean
  modelName?: string
  ptyGeneration?: number
  xtermTheme: ITheme
  terminalSurfaceCss: string
  terminalGlowCss: string
  fontFamily: string
  fontSize: number
  isVisible: boolean
  isActiveCard: boolean
  layoutVersion: number
  onActivity: (id: string) => void
  onUserInput?: (id: string, submitted: boolean) => void
  onExit: (id: string, exitCode: number) => void
  onFocusCard: (id: string) => void
}

export function XtermView({
  id,
  cwd,
  profile,
  customCommand,
  resumeConversationId,
  continueLatest,
  autoCompact,
  modelName,
  ptyGeneration = 0,
  xtermTheme,
  terminalSurfaceCss,
  terminalGlowCss,
  fontFamily,
  fontSize,
  isVisible,
  isActiveCard,
  layoutVersion,
  onActivity,
  onUserInput,
  onExit,
  onFocusCard
}: XtermViewProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const lastSizeRef = useRef<{ cols: number; rows: number }>({ cols: 0, rows: 0 })
  const userScrolledUpRef = useRef(false)
  const isWritingRef = useRef(false)
  const lastResizeAtRef = useRef(0)
  const onActivityRef = useRef(onActivity)
  const onUserInputRef = useRef(onUserInput)
  const onExitRef = useRef(onExit)
  const onFocusRef = useRef(onFocusCard)
  const isVisibleRef = useRef(isVisible)
  const isActiveCardRef = useRef(isActiveCard)

  onActivityRef.current = onActivity
  onUserInputRef.current = onUserInput
  onExitRef.current = onExit
  onFocusRef.current = onFocusCard
  isVisibleRef.current = isVisible
  isActiveCardRef.current = isActiveCard

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const term = new Terminal({
      theme: xtermTheme,
      allowTransparency: true,
      fontFamily: fontFamily || TERMINAL_FONT_FAMILY,
      fontSize: fontSize || TERMINAL_FONT_SIZE,
      lineHeight: 1.25,
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 10000,
      allowProposedApi: true,
      macOptionIsMeta: false,
      linkHandler: {
        activate(_event, uri) {
          void window.missionControl.openExternal(uri)
        }
      }
    })

    const fitAddon = new FitAddon()
    const webLinksAddon = new WebLinksAddon((_event, uri) => {
      void window.missionControl.openExternal(uri)
    })

    term.loadAddon(fitAddon)
    term.loadAddon(webLinksAddon)
    term.open(container)

    // Make file:// URLs, absolute paths, and ~/ paths clickable (opens folder/file in Finder)
    const fileLinkDisposable = term.registerLinkProvider({
      provideLinks(bufferLineNumber, callback) {
        const line = term.buffer.active.getLine(bufferLineNumber - 1)
        if (!line) {
          callback(undefined)
          return
        }
        const text = line.translateToString(true)
        const links: Array<{
          range: { start: { x: number; y: number }; end: { x: number; y: number } }
          text: string
          activate: () => void
        }> = []
        const re =
          /(?:file:\/\/[^\s"'<>)\]]+|(?:~\/|\/(?:Users|home|Applications|tmp|var|opt|Library|Volumes|mnt|media|srv|etc)\/)[^\s"'<>)\],]+)/g
        let m: RegExpExecArray | null
        while ((m = re.exec(text)) !== null) {
          const prevChar = m.index > 0 ? text[m.index - 1] : ''
          // Avoid matching path segments inside http(s):// URLs
          if (!m[0].startsWith('file://') && /[A-Za-z0-9:/._-]/.test(prevChar) && prevChar !== '(' && prevChar !== '[') {
            continue
          }
          const matched = m[0].replace(/[.,;!?]+$/, '')
          const startX = m.index + 1
          const endX = m.index + matched.length
          links.push({
            range: {
              start: { x: startX, y: bufferLineNumber },
              end: { x: endX, y: bufferLineNumber }
            },
            text: matched,
            activate: () => {
              void window.missionControl.openExternal(matched)
            }
          })
        }
        callback(links.length > 0 ? links : undefined)
      }
    })

    // Dedup guard in case both keydown and native Edit menu fire for the same paste
    let lastPasteAt = 0
    const pasteText = (text: string): void => {
      if (!text) return
      const now = Date.now()
      if (now - lastPasteAt < 150) return
      lastPasteAt = now
      const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
      if (term.modes.bracketedPasteMode) {
        window.missionControl.writePty(id, `\x1b[200~${normalized}\x1b[201~`)
      } else {
        // Avoid accidental immediate submit when pasting text with a trailing newline
        const safeText = normalized.replace(/\n+$/, '').replace(/\n/g, '\r')
        window.missionControl.writePty(id, safeText)
      }
      term.focus()
    }

    // Auto-copy selection to clipboard on mouse release (Claude Code / iTerm2 style)
    let selectingWithMouse = false
    let lastAutoCopied = ''
    const handleContainerMouseDown = (): void => {
      selectingWithMouse = true
    }
    const handleWindowMouseUp = (): void => {
      if (!selectingWithMouse) return
      selectingWithMouse = false
      requestAnimationFrame(() => {
        if (!term.hasSelection()) return
        const selected = term.getSelection()
        if (selected && selected !== lastAutoCopied) {
          lastAutoCopied = selected
          void window.missionControl.writeClipboardText(selected)
        }
      })
    }
    container.addEventListener('mousedown', handleContainerMouseDown)
    window.addEventListener('mouseup', handleWindowMouseUp)

    // macOS Cmd+V paste, Cmd+C copy (when selected), Cmd+K clear
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true

      if (event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        const key = event.key.toLowerCase()

        if (key === 'v') {
          event.preventDefault()
          void window.missionControl.readClipboardText().then((text) => pasteText(text))
          return false
        }

        if (key === 'c' && term.hasSelection()) {
          event.preventDefault()
          void window.missionControl.writeClipboardText(term.getSelection())
          term.clearSelection()
          return false
        }

        if (key === 'k') {
          event.preventDefault()
          term.clear()
          return false
        }
      }

      return true
    })

    // Handle native Edit -> Paste (Cmd+V) and Edit -> Copy (Cmd+C)
    const isRegularInputFocused = (): boolean => {
      const el = document.activeElement
      if (!el) return false
      if (el.classList.contains('xterm-helper-textarea')) return false
      return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable
    }

    const unsubPaste = window.missionControl.onMenuPaste((text) => {
      if (!isVisibleRef.current || !isActiveCardRef.current) return
      if (isRegularInputFocused()) return
      pasteText(text)
    })

    const unsubCopy = window.missionControl.onMenuCopy(() => {
      if (!isVisibleRef.current || !isActiveCardRef.current) return
      if (isRegularInputFocused()) return
      if (term.hasSelection()) {
        void window.missionControl.writeClipboardText(term.getSelection())
        term.clearSelection()
      }
    })

    termRef.current = term
    fitRef.current = fitAddon
    userScrolledUpRef.current = false

    const safeFit = (): void => {
      if (!container.offsetWidth || !container.offsetHeight) return
      try {
        const proposed = fitAddon.proposeDimensions()
        if (!proposed || proposed.cols < 20 || proposed.rows < 5) return
        if (
          proposed.cols === term.cols &&
          proposed.rows === term.rows &&
          lastSizeRef.current.cols === proposed.cols &&
          lastSizeRef.current.rows === proposed.rows
        ) {
          return
        }
        const shouldStick = !userScrolledUpRef.current
        fitAddon.fit()
        lastSizeRef.current = { cols: term.cols, rows: term.rows }
        lastResizeAtRef.current = Date.now()
        window.missionControl.resizePty(id, term.cols, term.rows)
        if (shouldStick) {
          term.scrollToBottom()
        }
      } catch {
        // Ignore transient layout measurements
      }
    }

    try {
      fitAddon.fit()
      lastSizeRef.current = { cols: term.cols, rows: term.rows }
    } catch {
      // Container might be hidden initially
    }

    const initialCols = Math.max(40, term.cols || 100)
    const initialRows = Math.max(10, term.rows || 30)

    void window.missionControl.createPty({
      id,
      cwd,
      cols: initialCols,
      rows: initialRows,
      profile,
      customCommand,
      resumeConversationId,
      continueLatest,
      autoCompact,
      modelName
    })

    // Track intentional user scroll up/down (wheel / scrollbar), ignoring programmatic viewport jumps during writes
    const handleWheel = (): void => {
      requestAnimationFrame(() => {
        const buf = term.buffer.active
        userScrolledUpRef.current = buf.viewportY < buf.baseY - 2
      })
    }
    container.addEventListener('wheel', handleWheel, { passive: true })

    const scrollDisposable = term.onScroll(() => {
      if (isWritingRef.current) return
      const buf = term.buffer.active
      // Re-pin if user scrolled back to bottom
      if (buf.viewportY >= buf.baseY - 1) {
        userScrolledUpRef.current = false
      }
    })

    const dataDisposable = term.onData((data) => {
      window.missionControl.writePty(id, data)
      // Ignore terminal focus-in / focus-out reports so switching windows isn't treated as typing
      if (data !== '\x1b[I' && data !== '\x1b[O') {
        userScrolledUpRef.current = false
        onUserInputRef.current?.(id, data.includes('\r') || data.includes('\n'))
      }
    })

    const unsubData = window.missionControl.onPtyData((event) => {
      if (event.id === id) {
        const shouldStick = !userScrolledUpRef.current
        isWritingRef.current = true
        term.write(event.data, () => {
          isWritingRef.current = false
          if (shouldStick) {
            const buf = term.buffer.active
            if (buf.viewportY < buf.baseY) {
              term.scrollToBottom()
            }
          }
        })
        if (Date.now() - lastResizeAtRef.current < 350) {
          // Skip activity signal triggered solely by TUI resize redraw
          return
        }
        onActivityRef.current(id)
      }
    })

    const unsubExit = window.missionControl.onPtyExit((event) => {
      if (event.id === id) {
        term.writeln(`\r\n\x1b[90m[Process exited with code ${event.exitCode}]\x1b[0m`)
        onExitRef.current(id, event.exitCode)
      }
    })

    const resizeObserver = new ResizeObserver(() => {
      safeFit()
    })
    resizeObserver.observe(container)

    return () => {
      container.removeEventListener('mousedown', handleContainerMouseDown)
      window.removeEventListener('mouseup', handleWindowMouseUp)
      container.removeEventListener('wheel', handleWheel)
      scrollDisposable.dispose()
      resizeObserver.disconnect()
      dataDisposable.dispose()
      unsubData()
      unsubExit()
      unsubPaste()
      unsubCopy()
      fileLinkDisposable.dispose()
      term.dispose()
      termRef.current = null
      fitRef.current = null
      lastSizeRef.current = { cols: 0, rows: 0 }
    }
    // Mount/remount PTY per terminal session id or explicit restart generation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ptyGeneration])

  // Live-update xterm palette & font without recreating PTY
  useEffect(() => {
    const term = termRef.current
    const fitAddon = fitRef.current
    if (!term) return
    const fontChanged =
      term.options.fontFamily !== (fontFamily || TERMINAL_FONT_FAMILY) ||
      term.options.fontSize !== (fontSize || TERMINAL_FONT_SIZE)
    term.options.theme = xtermTheme
    term.options.fontFamily = fontFamily || TERMINAL_FONT_FAMILY
    term.options.fontSize = fontSize || TERMINAL_FONT_SIZE
    if (fontChanged && fitAddon) {
      try {
        const proposed = fitAddon.proposeDimensions()
        if (proposed && (proposed.cols !== term.cols || proposed.rows !== term.rows)) {
          const shouldStick = !userScrolledUpRef.current
          fitAddon.fit()
          lastSizeRef.current = { cols: term.cols, rows: term.rows }
          lastResizeAtRef.current = Date.now()
          window.missionControl.resizePty(id, term.cols, term.rows)
          if (shouldStick) term.scrollToBottom()
        }
      } catch {
        // Ignore if hidden
      }
    }
    term.refresh(0, Math.max(0, term.rows - 1))
  }, [id, xtermTheme, fontFamily, fontSize])

  useEffect(() => {
    if (!isVisible) return
    const frame = requestAnimationFrame(() => {
      const container = containerRef.current
      const term = termRef.current
      const fitAddon = fitRef.current
      if (!container || !term || !fitAddon) return
      if (!container.offsetWidth || !container.offsetHeight) return
      try {
        const proposed = fitAddon.proposeDimensions()
        if (
          proposed &&
          proposed.cols >= 20 &&
          proposed.rows >= 5 &&
          (proposed.cols !== term.cols ||
            proposed.rows !== term.rows ||
            lastSizeRef.current.cols !== proposed.cols ||
            lastSizeRef.current.rows !== proposed.rows)
        ) {
          const shouldStick = !userScrolledUpRef.current
          fitAddon.fit()
          lastSizeRef.current = { cols: term.cols, rows: term.rows }
          lastResizeAtRef.current = Date.now()
          window.missionControl.resizePty(id, term.cols, term.rows)
          if (shouldStick) term.scrollToBottom()
        }
      } catch {
        // Ignore transient fit errors
      }
      const activeEl = document.activeElement
      const isEditingUiInput =
        activeEl &&
        !activeEl.classList.contains('xterm-helper-textarea') &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable)
      if (isActiveCard && !isEditingUiInput) {
        term.focus()
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [id, isVisible, isActiveCard, layoutVersion])

  const handleContextMenu = async (e: React.MouseEvent): Promise<void> => {
    e.preventDefault()
    onFocusRef.current(id)
    const term = termRef.current
    if (!term) return
    const action = await window.missionControl.showTerminalContextMenu(id, term.hasSelection())
    if (action === 'copy' && term.hasSelection()) {
      await window.missionControl.writeClipboardText(term.getSelection())
      term.clearSelection()
    } else if (action === 'clear') {
      term.clear()
    }
    term.focus()
  }

  return (
    <div
      ref={containerRef}
      onMouseDown={() => {
        onFocusRef.current(id)
        termRef.current?.focus()
      }}
      onContextMenu={(e) => void handleContextMenu(e)}
      style={{
        backgroundColor: terminalSurfaceCss,
        boxShadow: terminalGlowCss
      }}
      className="h-full w-full overflow-hidden backdrop-blur-[2px] transition-colors duration-200"
    />
  )
}
