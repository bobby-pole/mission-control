import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { promisify } from 'util'
import type { HistoricalSession } from '../shared/types'

const execFileAsync = promisify(execFile)

function getAugmentedEnv(): NodeJS.ProcessEnv {
  const home = os.homedir()
  const extraPaths = [`${home}/.local/bin`, '/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin']
  const currentPath = process.env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin'
  const parts = currentPath.split(':')
  for (const p of extraPaths.reverse()) {
    if (!parts.includes(p)) parts.unshift(p)
  }
  return { ...process.env, PATH: parts.join(':') }
}

function cleanTitleText(raw: string): string {
  const noTags = raw
    .replace(/<voice_instructions>[\s\S]*?<\/voice_instructions>/gi, '')
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_REQUEST>\s*/gi, '')
    .replace(/\s*<\/USER_REQUEST>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!noTags) return 'Sesja bez tytułu'
  return noTags.length > 72 ? `${noTags.slice(0, 71)}…` : noTags
}

function resolveContextWindow(source: 'agy' | 'claude', model?: string): number {
  const m = (model || '').toLowerCase()
  if (m.includes('1m') || m.includes('[1m]')) return 1_000_000
  if (m.includes('claude')) return 200_000
  if (m.includes('gpt') || m.includes('codex') || m.includes('o3') || m.includes('o4')) return 272_000
  if (source === 'claude') return 200_000
  return 1_000_000
}

export function extractTranscriptMetrics(
  transcriptPath: string,
  source: 'agy' | 'claude' = 'agy'
): { contextPercent?: number; modelName?: string } {
  let contextPercent: number | undefined
  let modelName: string | undefined
  try {
    const stat = fs.statSync(transcriptPath)
    if (stat.size <= 0) return {}
    const readLen = Math.min(stat.size, 64 * 1024)
    const offset = Math.max(0, stat.size - readLen)
    const fd = fs.openSync(transcriptPath, 'r')
    const buf = Buffer.alloc(readLen)
    const bytesRead = fs.readSync(fd, buf, 0, readLen, offset)
    fs.closeSync(fd)
    const chunk = buf.slice(0, bytesRead).toString('utf8')
    const lines = chunk.split('\n')

    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim()
      if (!line || !line.startsWith('{')) continue
      try {
        const obj = JSON.parse(line) as Record<string, unknown>

        // Check model name first (agy top-level or claude message.model)
        if (!modelName) {
          const topModel = typeof obj.model === 'string' ? obj.model.trim() : ''
          const msgModel =
            obj.message && typeof obj.message === 'object' && typeof (obj.message as Record<string, unknown>).model === 'string'
              ? ((obj.message as Record<string, unknown>).model as string).trim()
              : ''
          const candidate = topModel || msgModel
          if (candidate && candidate.toLowerCase() !== 'auto' && candidate !== '<synthetic>') {
            modelName = candidate
          }
        }

        if (contextPercent === undefined) {
          // agy format: top-level input_tokens + cache_read_tokens + model
          const agyIn = typeof obj.input_tokens === 'number' ? obj.input_tokens : 0
          const agyCache = typeof obj.cache_read_tokens === 'number' ? obj.cache_read_tokens : 0
          if (agyIn + agyCache > 0) {
            const model = typeof obj.model === 'string' ? obj.model : modelName
            const maxTokens = resolveContextWindow(source, model)
            contextPercent = Math.min(
              100,
              Math.max(0, Math.round(((agyIn + agyCache) / maxTokens) * 100))
            )
          } else if (obj.message && typeof obj.message === 'object') {
            // claude format: obj.message.usage.{input_tokens, cache_creation_input_tokens, cache_read_input_tokens}
            const msg = obj.message as Record<string, unknown>
            const usage = msg.usage as Record<string, unknown> | undefined
            if (usage && typeof usage === 'object') {
              const uIn = typeof usage.input_tokens === 'number' ? usage.input_tokens : 0
              const uCacheCreate =
                typeof usage.cache_creation_input_tokens === 'number'
                  ? usage.cache_creation_input_tokens
                  : 0
              const uCacheRead =
                typeof usage.cache_read_input_tokens === 'number' ? usage.cache_read_input_tokens : 0
              const total = uIn + uCacheCreate + uCacheRead
              if (total > 0) {
                const model = typeof msg.model === 'string' ? msg.model : modelName
                const maxTokens = resolveContextWindow('claude', model)
                contextPercent = Math.min(100, Math.max(0, Math.round((total / maxTokens) * 100)))
              }
            }
          }
        }

        if (contextPercent !== undefined && modelName) break
      } catch {
        // ignore partial line at chunk boundary
      }
    }
  } catch {
    // ignore read errors
  }
  return { contextPercent, modelName }
}

export function extractContextPercentFromTranscript(
  transcriptPath: string,
  source: 'agy' | 'claude' = 'agy'
): number | undefined {
  return extractTranscriptMetrics(transcriptPath, source).contextPercent
}

function detectProjectFromAgyTranscript(
  transcriptPath: string,
  projectsRoot: string
): { cwd: string; projectName: string } | null {
  try {
    const fd = fs.openSync(transcriptPath, 'r')
    const buf = Buffer.alloc(32 * 1024)
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0)
    fs.closeSync(fd)
    const chunk = buf.slice(0, bytesRead).toString('utf8')
    const escapedRoot = projectsRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`${escapedRoot}/([A-Za-z0-9._-]+)`)
    const m = chunk.match(re)
    if (m?.[1]) {
      const candidate = path.join(projectsRoot, m[1])
      if (fs.existsSync(candidate)) {
        return { cwd: candidate, projectName: m[1] }
      }
    }
  } catch {
    // ignore read errors
  }
  return null
}

const INTERNAL_SESSION_PROMPT_PATTERNS: RegExp[] = [
  /^jesteś asystentem tworzącym bardzo krótkie podsumowanie/i,
  /^jesteś starszym inżynierem oprogramowania tworzącym/i,
  /^jesteś asystentem inżynierskim (?:tworzącym zwięzłą notatkę|pomagającym użytkownikowi dopracować)/i,
  /^you are an assistant creating a very short terminal session summary/i,
  /^you are a senior software engineer creating a detailed/i,
  /^you are an engineering assistant helping the user refine a session handoff/i
]

function isInternalHelperText(text: string): boolean {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return false
  return INTERNAL_SESSION_PROMPT_PATTERNS.some((re) => re.test(normalized))
}

function isInternalAgyTranscript(transcriptPath: string): boolean {
  try {
    const fd = fs.openSync(transcriptPath, 'r')
    const buf = Buffer.alloc(4096)
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0)
    fs.closeSync(fd)
    const chunk = buf.slice(0, bytesRead).toString('utf8')
    const firstLine = chunk.split('\n').find((l) => l.trim().startsWith('{'))
    if (!firstLine) return false
    const obj = JSON.parse(firstLine) as { type?: string; content?: unknown; text?: unknown }
    const raw =
      typeof obj.content === 'string'
        ? obj.content
        : typeof obj.text === 'string'
          ? obj.text
          : ''
    const cleaned = raw.replace(/<USER_REQUEST>\s*/gi, '').trim()
    return isInternalHelperText(cleaned)
  } catch {
    return false
  }
}

async function listAgyConversations(projectsRoot: string): Promise<HistoricalSession[]> {
  try {
    const { stdout } = await execFileAsync('agy', ['conversations', 'list', '--limit', '0'], {
      env: getAugmentedEnv(),
      timeout: 6000,
      maxBuffer: 4 * 1024 * 1024
    })
    const home = os.homedir()
    const results: HistoricalSession[] = []
    const lines = stdout.split('\n')
    // Row format:
    // <uuid>  <size>  <YYYY-MM-DD HH:MM>  <status>  <TITLE...>
    const rowRe =
      /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s+([0-9.]+\s+[KMG]?B)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+(active|idle)\s+(.+)$/i

    for (const line of lines) {
      const m = line.trim().match(rowRe)
      if (!m) continue
      const [, id, sizeLabel, dateStr, statusStr, rawTitle] = m
      const parsedDate = Date.parse(dateStr.replace(' ', 'T'))
      const modifiedAt = Number.isNaN(parsedDate) ? 0 : parsedDate
      const trimmedTitle = rawTitle.trim() || `agy ${id.slice(0, 8)}`
      if (isInternalHelperText(trimmedTitle)) continue
      const transcriptCandidate = path.join(
        home,
        '.gemini',
        'antigravity-cli',
        'brain',
        id,
        '.system_generated',
        'logs',
        'transcript.jsonl'
      )
      const transcriptPath = fs.existsSync(transcriptCandidate) ? transcriptCandidate : undefined
      if (transcriptPath && isInternalAgyTranscript(transcriptPath)) continue
      results.push({
        id,
        source: 'agy',
        title: trimmedTitle,
        modifiedAt,
        sizeLabel: sizeLabel.trim(),
        status: statusStr.toLowerCase() === 'active' ? 'active' : 'idle',
        transcriptPath
      })
    }

    results.sort((a, b) => b.modifiedAt - a.modifiedAt)
    const top = results.slice(0, 80)
    for (const item of top) {
      if (item.transcriptPath) {
        const proj = detectProjectFromAgyTranscript(item.transcriptPath, projectsRoot)
        if (proj) {
          item.cwd = proj.cwd
          item.projectName = proj.projectName
        }
        const metrics = extractTranscriptMetrics(item.transcriptPath, 'agy')
        item.contextPercent = metrics.contextPercent
        item.modelName = metrics.modelName
      }
    }
    return top
  } catch {
    return []
  }
}

function decodeClaudeProjectPath(encodedDir: string, projectsRoot: string): string {
  // Claude encodes "/Users/username/Documents/Projects/my-app" -> "-Users-username-Documents-Projects-my-app"
  const prefix = `${projectsRoot.replace(/\//g, '-')}-`
  if (encodedDir.startsWith(prefix)) {
    const projectName = encodedDir.slice(prefix.length)
    const direct = path.join(projectsRoot, projectName)
    if (fs.existsSync(direct)) return direct
  }
  const naive = encodedDir.replace(/^-/, '/').replace(/-/g, '/')
  if (fs.existsSync(naive)) return naive
  return projectsRoot
}

function extractFirstClaudeUserTitle(filePath: string): string {
  try {
    const fd = fs.openSync(filePath, 'r')
    const buf = Buffer.alloc(32 * 1024)
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0)
    fs.closeSync(fd)
    const chunk = buf.slice(0, bytesRead).toString('utf8')
    for (const line of chunk.split('\n')) {
      if (!line.trim()) continue
      try {
        const obj = JSON.parse(line) as Record<string, unknown>
        if (obj.type === 'user' && obj.message && typeof obj.message === 'object') {
          const msg = obj.message as Record<string, unknown>
          if (typeof msg.content === 'string') {
            const cleaned = cleanTitleText(msg.content)
            if (cleaned && cleaned !== 'Sesja bez tytułu') return cleaned
          } else if (Array.isArray(msg.content)) {
            for (const part of msg.content) {
              if (part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string') {
                const cleaned = cleanTitleText((part as Record<string, unknown>).text as string)
                if (cleaned && cleaned !== 'Sesja bez tytułu') return cleaned
              }
            }
          }
        }
      } catch {
        // ignore partial last line
      }
    }
  } catch {
    // ignore read errors
  }
  return 'Sesja Claude Code'
}

function listClaudeConversations(projectsRoot: string): HistoricalSession[] {
  const claudeRoot = path.join(os.homedir(), '.claude', 'projects')
  if (!fs.existsSync(claudeRoot)) return []

  const candidates: Array<{
    id: string
    filePath: string
    cwd: string
    projectName: string
    mtimeMs: number
    sizeBytes: number
  }> = []

  try {
    const dirs = fs.readdirSync(claudeRoot, { withFileTypes: true })
    for (const d of dirs) {
      if (!d.isDirectory()) continue
      const dirPath = path.join(claudeRoot, d.name)
      const cwd = decodeClaudeProjectPath(d.name, projectsRoot)
      const projectName = path.basename(cwd)
      const files = fs.readdirSync(dirPath, { withFileTypes: true })
      for (const f of files) {
        if (!f.isFile() || !f.name.endsWith('.jsonl')) continue
        const full = path.join(dirPath, f.name)
        try {
          const st = fs.statSync(full)
          if (st.size < 200) continue
          candidates.push({
            id: f.name.replace(/\.jsonl$/, ''),
            filePath: full,
            cwd,
            projectName,
            mtimeMs: st.mtimeMs,
            sizeBytes: st.size
          })
        } catch {
          // ignore
        }
      }
    }
  } catch {
    return []
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return candidates.slice(0, 35).map((c) => {
    const sizeLabel =
      c.sizeBytes >= 1024 * 1024
        ? `${(c.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(c.sizeBytes / 1024))} KB`
    const metrics = extractTranscriptMetrics(c.filePath, 'claude')
    return {
      id: c.id,
      source: 'claude',
      title: extractFirstClaudeUserTitle(c.filePath),
      modifiedAt: c.mtimeMs,
      sizeLabel,
      status: 'idle',
      cwd: c.cwd,
      projectName: c.projectName,
      transcriptPath: c.filePath,
      contextPercent: metrics.contextPercent,
      modelName: metrics.modelName
    }
  })
}

export async function listHistoricalSessions(projectsRoot: string): Promise<HistoricalSession[]> {
  const [agyList, claudeList] = await Promise.all([
    listAgyConversations(projectsRoot),
    Promise.resolve(listClaudeConversations(projectsRoot))
  ])
  const combined = [...agyList, ...claudeList]
  combined.sort((a, b) => b.modifiedAt - a.modifiedAt)
  return combined.slice(0, 100)
}
