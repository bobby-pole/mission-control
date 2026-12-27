import { execFile } from 'child_process'
import { promisify } from 'util'
import * as os from 'os'
import * as pty from 'node-pty'
import type {
  CreatePtyRequest,
  LaunchProfile,
  PtyDataEvent,
  PtyExitEvent,
  PtyRemoteUrlEvent
} from '../shared/types'

const execFileAsync = promisify(execFile)

const MAX_BUFFER_CHARS = 80_000
const REMOTE_URL_REGEX =
  /https:\/\/(?:[a-z0-9-]+\.)?antigravity\.google(?:\.com)?(?:\/[^\s"'<>)\]\u2500-\u257f]*)?/gi

interface AutoCompactState {
  commandSentAt: number
  tuiDetected: boolean
  quietTimer: ReturnType<typeof setTimeout> | null
  fallbackTimer: ReturnType<typeof setTimeout> | null
  enterTimer: ReturnType<typeof setTimeout> | null
  settleTimer: ReturnType<typeof setTimeout> | null
  attempts: number
  done: boolean
}

interface ManagedPty {
  id: string
  profile: LaunchProfile
  process: pty.IPty
  buffer: string
  lastRemoteUrl?: string
  autoCompact?: AutoCompactState
}

const TUI_READY_PATTERNS = [
  /❯/,
  /Type your message/i,
  /Ask anything/i,
  /\?\s+for shortcuts/i,
  /Antigravity/i,
  /Claude Code/i,
  /(?:gemini|claude|gpt|o[134])-[a-z0-9.-]+/i,
  /[╭╰][─]{4,}/
]

function detectTuiOutput(rawChunk: string, cleanChunk: string): boolean {
  if (rawChunk.includes('\x1b[?1049h') || rawChunk.includes('\x1b[?1047h')) {
    return true
  }
  return TUI_READY_PATTERNS.some((re) => re.test(cleanChunk))
}

function clearAutoCompactTimers(ac?: AutoCompactState): void {
  if (!ac) return
  if (ac.quietTimer) {
    clearTimeout(ac.quietTimer)
    ac.quietTimer = null
  }
  if (ac.fallbackTimer) {
    clearTimeout(ac.fallbackTimer)
    ac.fallbackTimer = null
  }
  if (ac.enterTimer) {
    clearTimeout(ac.enterTimer)
    ac.enterTimer = null
  }
  if (ac.settleTimer) {
    clearTimeout(ac.settleTimer)
    ac.settleTimer = null
  }
}

// Strip ANSI escape sequences and control chars for clean LLM context
function stripAnsi(input: string): string {
  return input
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B\][^\x07\x1B]*(?:\x07|\x1B\\)/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B[@-Z\\-_]/g, '')
    .replace(/\r/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
}

function getProfileCommand(
  profile: LaunchProfile,
  customCommand?: string,
  resumeConversationId?: string,
  continueLatest?: boolean,
  modelName?: string
): string | null {
  const safeId = resumeConversationId?.replace(/[^a-zA-Z0-9_-]/g, '')
  const rawModel = modelName?.trim()
  const safeModel =
    rawModel && rawModel.toLowerCase() !== 'auto'
      ? rawModel.replace(/[^a-zA-Z0-9._:[\]-]/g, '')
      : ''

  switch (profile) {
    case 'agy': {
      const modelFlag = safeModel ? ` --model ${safeModel}` : ''
      if (safeId) return `agy${modelFlag} --conversation ${safeId}`
      if (continueLatest) return `agy${modelFlag} --continue`
      return `agy${modelFlag}`
    }
    case 'agy-remote': {
      const modelFlag = safeModel ? ` --model ${safeModel}` : ''
      if (safeId) return `agy --remote-control${modelFlag} --conversation ${safeId}`
      if (continueLatest) return `agy --remote-control${modelFlag} --continue`
      return `agy --remote-control${modelFlag}`
    }
    case 'claude': {
      const modelFlag = safeModel ? ` --model ${safeModel}` : ''
      if (safeId) return `claude${modelFlag} --resume ${safeId}`
      if (continueLatest) return `claude${modelFlag} --continue`
      return `claude${modelFlag}`
    }
    case 'codex': {
      const modelFlag = safeModel ? ` -m ${safeModel}` : ''
      if (continueLatest) return `codex${modelFlag} resume --last`
      return `codex${modelFlag}`
    }
    case 'custom':
      return customCommand?.trim() || null
    case 'zsh':
    default:
      return null
  }
}

function buildShellEnv(sessionId: string, eventPort: number): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') {
      env[key] = value
    }
  }

  const home = os.homedir()
  const extraPaths =
    process.platform === 'darwin'
      ? [`${home}/.local/bin`, '/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin']
      : [`${home}/.local/bin`, '/usr/local/bin', '/usr/local/sbin']
  const currentPath = env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin'
  const pathParts = currentPath.split(':')
  for (const p of extraPaths.reverse()) {
    if (!pathParts.includes(p)) {
      pathParts.unshift(p)
    }
  }

  env.PATH = pathParts.join(':')
  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  env.LANG = env.LANG || 'en_US.UTF-8'
  env.MISSION_CONTROL_SESSION_ID = sessionId
  if (eventPort > 0) {
    env.MISSION_CONTROL_PORT = String(eventPort)
  }
  return env
}

export class PtyManager {
  private sessions = new Map<string, ManagedPty>()

  constructor(
    private readonly onData: (event: PtyDataEvent) => void,
    private readonly onExit: (event: PtyExitEvent) => void,
    private readonly onRemoteUrl: (event: PtyRemoteUrlEvent) => void,
    private readonly getEventPort: () => number
  ) {}

  create(req: CreatePtyRequest): { pid: number } {
    if (this.sessions.has(req.id)) {
      this.kill(req.id)
    }

    const fallbackShell = process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash'
    const shell = process.env.SHELL || fallbackShell
    const cols = Math.max(20, req.cols || 100)
    const rows = Math.max(5, req.rows || 30)

    const ptyProcess = pty.spawn(shell, ['-l'], {
      name: 'xterm-256color',
      cols,
      rows,
      cwd: req.cwd || os.homedir(),
      env: buildShellEnv(req.id, this.getEventPort())
    })

    const supportsAutoCompact =
      Boolean(req.autoCompact) &&
      (req.profile === 'agy' || req.profile === 'agy-remote' || req.profile === 'claude')

    const managed: ManagedPty = {
      id: req.id,
      profile: req.profile,
      process: ptyProcess,
      buffer: '',
      autoCompact: supportsAutoCompact
        ? {
            commandSentAt: 0,
            tuiDetected: false,
            quietTimer: null,
            fallbackTimer: null,
            enterTimer: null,
            settleTimer: null,
            attempts: 0,
            done: false
          }
        : undefined
    }
    this.sessions.set(req.id, managed)

    const sendAutoCompact = (): void => {
      const ac = managed.autoCompact
      if (!ac || ac.done) return
      if (this.sessions.get(req.id)?.process !== ptyProcess) return

      if (ac.quietTimer) {
        clearTimeout(ac.quietTimer)
        ac.quietTimer = null
      }
      if (ac.fallbackTimer) {
        clearTimeout(ac.fallbackTimer)
        ac.fallbackTimer = null
      }
      if (ac.enterTimer) {
        clearTimeout(ac.enterTimer)
        ac.enterTimer = null
      }
      if (ac.settleTimer) {
        clearTimeout(ac.settleTimer)
        ac.settleTimer = null
      }

      ac.attempts += 1
      // Send command text first, then Enter separately so slash-command menus/TUI parsers register it cleanly
      ptyProcess.write('/compact')
      ac.enterTimer = setTimeout(() => {
        ac.enterTimer = null
        if (ac.done || this.sessions.get(req.id)?.process !== ptyProcess) return
        ptyProcess.write('\r')
        if (ac.attempts >= 2) {
          ac.done = true
        } else {
          // If no "unknown command" error appears within 4s, consider compaction successfully triggered
          ac.settleTimer = setTimeout(() => {
            ac.settleTimer = null
            ac.done = true
          }, 4000)
        }
      }, 250)
    }

    ptyProcess.onData((data) => {
      if (this.sessions.get(req.id)?.process === ptyProcess) {
        managed.buffer += data
        if (managed.buffer.length > MAX_BUFFER_CHARS) {
          managed.buffer = managed.buffer.slice(-MAX_BUFFER_CHARS)
        }

        const ac = managed.autoCompact
        if (ac && !ac.done && ac.commandSentAt > 0) {
          const cleanChunk = stripAnsi(data)

          // If the CLI wasn't done registering slash commands on attempt 1, retry once after a short wait
          if (ac.attempts === 1 && /unknown command[^\n]*compact/i.test(cleanChunk)) {
            if (ac.settleTimer) {
              clearTimeout(ac.settleTimer)
              ac.settleTimer = null
            }
            if (!ac.quietTimer) {
              ac.quietTimer = setTimeout(() => {
                ac.quietTimer = null
                sendAutoCompact()
              }, 2600)
            }
          } else if (ac.attempts === 0) {
            if (!ac.tuiDetected && detectTuiOutput(data, cleanChunk)) {
              ac.tuiDetected = true
            }
            const hasVisibleText = cleanChunk.trim().length > 0
            if (ac.tuiDetected && (hasVisibleText || !ac.quietTimer)) {
              if (ac.quietTimer) {
                clearTimeout(ac.quietTimer)
              }
              const elapsed = Date.now() - ac.commandSentAt
              const delayMs = Math.max(1800, 3200 - elapsed)
              ac.quietTimer = setTimeout(() => {
                ac.quietTimer = null
                sendAutoCompact()
              }, delayMs)
            }
          }
        }

        // Detect Antigravity remote-control links printed by `agy --remote-control` (after stripping ANSI codes)
        const tail = stripAnsi(managed.buffer.slice(-4000))
        const matches = tail.match(REMOTE_URL_REGEX)
        if (matches && matches.length > 0) {
          const cleaned = matches
            .map((m) => m.replace(/[.,;!?]+$/, ''))
            .filter((m) => !m.includes('/docs/') && !m.includes('/terms') && !m.includes('/pricing'))
          // Prefer a deep session URL (with path/query) over bare root domain
          const best =
            [...cleaned].reverse().find((m) => /antigravity\.google(?:\.com)?\/.+/i.test(m)) ??
            cleaned[cleaned.length - 1]
          if (best && best !== managed.lastRemoteUrl) {
            // Do not downgrade from a deep session URL back to bare root domain
            const isDowngrade =
              Boolean(managed.lastRemoteUrl && /\/.+/.test(managed.lastRemoteUrl.replace(/^https:\/\//, ''))) &&
              !/\/.+/.test(best.replace(/^https:\/\//, ''))
            if (!isDowngrade) {
              managed.lastRemoteUrl = best
              this.onRemoteUrl({ id: req.id, url: best })
            }
          }
        }

        this.onData({ id: req.id, data })
      }
    })

    ptyProcess.onExit(({ exitCode, signal }) => {
      if (this.sessions.get(req.id)?.process === ptyProcess) {
        clearAutoCompactTimers(managed.autoCompact)
        this.sessions.delete(req.id)
        this.onExit({ id: req.id, exitCode, signal })
      }
    })

    const cmd = getProfileCommand(
      req.profile,
      req.customCommand,
      req.resumeConversationId,
      req.continueLatest,
      req.modelName
    )
    if (cmd) {
      setTimeout(() => {
        if (this.sessions.get(req.id)?.process === ptyProcess) {
          ptyProcess.write(`${cmd}\r`)
          if (managed.autoCompact && !managed.autoCompact.done) {
            managed.autoCompact.commandSentAt = Date.now()
            managed.autoCompact.fallbackTimer = setTimeout(() => {
              if (managed.autoCompact) {
                managed.autoCompact.fallbackTimer = null
                if (managed.autoCompact.attempts === 0 && !managed.autoCompact.done) {
                  sendAutoCompact()
                }
              }
            }, 9500)
          }
        }
      }, 250)
    }

    return { pid: ptyProcess.pid }
  }

  write(id: string, data: string): void {
    const session = this.sessions.get(id)
    if (!session) {
      console.warn(`[ptyManager] write ignored: no active session for id=${id}`)
      return
    }
    // Cancel pending auto-compact if the user manually types into the terminal
    if (session.autoCompact && !session.autoCompact.done && data !== '\x1b[I' && data !== '\x1b[O') {
      session.autoCompact.done = true
      clearAutoCompactTimers(session.autoCompact)
    }
    session.process.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    const session = this.sessions.get(id)
    if (!session) return
    const safeCols = Math.max(20, Math.floor(cols))
    const safeRows = Math.max(5, Math.floor(rows))
    try {
      session.process.resize(safeCols, safeRows)
    } catch {
      // Ignore transient resize errors while process exits
    }
  }

  kill(id: string): void {
    const session = this.sessions.get(id)
    if (!session) return
    clearAutoCompactTimers(session.autoCompact)
    this.sessions.delete(id)
    try {
      session.process.kill()
    } catch {
      // Ignore if already exited
    }
  }

  async getActiveChildInfo(
    id: string
  ): Promise<{ active: boolean; count: number; label?: string }> {
    const session = this.sessions.get(id)
    if (!session) return { active: false, count: 0 }
    try {
      const { stdout } = await execFileAsync('ps', ['-axo', 'pid=,ppid=,args='])
      const rows = stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const m = line.match(/^(\d+)\s+(\d+)\s+(.*)$/)
          return m ? { pid: Number(m[1]), ppid: Number(m[2]), args: m[3] } : null
        })
        .filter((r): r is { pid: number; ppid: number; args: string } => r !== null)

      const formatLabel = (args: string): string => {
        const cleaned = args
          .replace(/\\012/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
        const shellMatch = cleaned.match(/^(?:\/(?:usr\/)?bin\/)?(?:zsh|bash|sh)\s+-\w*c\s+(.+)$/)
        const body = shellMatch ? shellMatch[1].trim() : cleaned
        return body.length > 90 ? `${body.slice(0, 87)}...` : body
      }

      if (session.profile === 'zsh' || session.profile === 'custom') {
        const children = rows.filter((r) => r.ppid === session.process.pid)
        if (children.length === 0) return { active: false, count: 0 }
        return {
          active: true,
          count: children.length,
          label: formatLabel(children[0].args)
        }
      }

      // For AI CLIs (agy / claude / codex), look for shell/script grandchildren under the CLI process,
      // ignoring persistent background helpers (MCP servers, uv, Playwright, language servers).
      const shellChildren = rows.filter((r) => r.ppid === session.process.pid)
      if (shellChildren.length === 0) return { active: false, count: 0 }
      const cliPids = new Set(shellChildren.map((c) => c.pid))

      const activeChildren = rows.filter((r) => {
        if (!cliPids.has(r.ppid)) return false
        const lower = r.args.toLowerCase()
        if (
          lower.includes('mcp') ||
          lower.includes('uv ') ||
          lower.endsWith('/uv') ||
          lower.includes('npm exec') ||
          lower.includes('playwright') ||
          lower.includes('language_server') ||
          lower.includes('caffeinate')
        ) {
          return false
        }
        return true
      })

      if (activeChildren.length === 0) return { active: false, count: 0 }
      return {
        active: true,
        count: activeChildren.length,
        label: formatLabel(activeChildren[0].args)
      }
    } catch {
      return { active: false, count: 0 }
    }
  }

  async hasActiveChild(id: string): Promise<boolean> {
    const info = await this.getActiveChildInfo(id)
    return info.active
  }

  getCleanBuffer(id: string, maxLines = 400): string {
    const session = this.sessions.get(id)
    if (!session || !session.buffer) return ''
    const cleaned = stripAnsi(session.buffer)
    const lines = cleaned
      .split('\n')
      .map((line) => line.trimEnd())
      .filter((line) => line.trim().length > 0)
    return lines.slice(-maxLines).join('\n')
  }

  killAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.kill(id)
    }
  }
}
