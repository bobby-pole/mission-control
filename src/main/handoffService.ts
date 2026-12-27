import { execFile, spawn } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { promisify } from 'util'
import type {
  AgyModelEntry,
  HandoffGenerateRequest,
  HandoffGenerateResult,
  HandoffHistoryItem,
  HandoffProgressEvent,
  HandoffRefineRequest,
  HandoffRefineResult,
  HandoffSaveRequest,
  HandoffSaveResult,
  OllamaModelInfo
} from '../shared/types'
import { getObsidianVaultDir, getOllamaHost, getProjectsDir } from './configService'
import { getLanguage } from './configService'
import { fetchAgyModels } from './usageService'

const execFileAsync = promisify(execFile)
const OLLAMA_BASE_URL = getOllamaHost()
const CLOUD_PREFIX = 'cloud:'

const CLOUD_MODELS_FALLBACK: OllamaModelInfo[] = [
  {
    name: `${CLOUD_PREFIX}gemini-4-hydrogen-low`,
    label: 'Gemini Hydrogen (Low) · szybki i lekki',
    provider: 'cloud',
    parameterSize: 'Chmura'
  },
  {
    name: `${CLOUD_PREFIX}gemini-helium-low`,
    label: 'Gemini Helium (Low)',
    provider: 'cloud',
    parameterSize: 'Chmura'
  },
  {
    name: `${CLOUD_PREFIX}gemini-4-carbon-low`,
    label: 'Gemini Carbon (Low) · dokładniejszy',
    provider: 'cloud',
    parameterSize: 'Chmura'
  },
  {
    name: `${CLOUD_PREFIX}gemini-4-neon-low`,
    label: 'Gemini Neon (Low)',
    provider: 'cloud',
    parameterSize: 'Chmura'
  },
  {
    name: `${CLOUD_PREFIX}claude-sonnet-5-5-low`,
    label: 'Claude Sonnet 5.5 (Low) · szczegółowy',
    provider: 'cloud',
    parameterSize: 'Chmura'
  }
]

function buildCloudModelsFromAgy(entries: AgyModelEntry[]): OllamaModelInfo[] {
  if (!entries || entries.length === 0) return CLOUD_MODELS_FALLBACK

  // Group variants by base model id and prefer the fast/light "low" tier for handoff summaries
  const byBase = new Map<string, AgyModelEntry[]>()
  for (const entry of entries) {
    if (entry.id.includes('orchestrator')) continue
    const base = entry.id.replace(/-(none|low|medium|high|xhigh|max)$/i, '')
    const list = byBase.get(base)
    if (list) list.push(entry)
    else byBase.set(base, [entry])
  }

  const tierPriority = (id: string): number => {
    if (/-low$/i.test(id)) return 0
    if (/-medium$/i.test(id)) return 1
    if (/-high$/i.test(id)) return 2
    if (/-xhigh$/i.test(id)) return 3
    return 4
  }

  const familyScore = (id: string): number => {
    if (/hydrogen/i.test(id)) return 0
    if (/helium/i.test(id)) return 1
    if (/carbon/i.test(id)) return 2
    if (/neon/i.test(id)) return 3
    if (/claude-sonnet/i.test(id)) return 4
    if (/claude-opus/i.test(id)) return 5
    return 6
  }

  const picked: OllamaModelInfo[] = []
  for (const group of byBase.values()) {
    group.sort((a, b) => tierPriority(a.id) - tierPriority(b.id))
    const best = group[0]
    picked.push({
      name: `${CLOUD_PREFIX}${best.id}`,
      label: best.label,
      provider: 'cloud',
      parameterSize: 'Chmura'
    })
  }

  picked.sort((a, b) => familyScore(a.name) - familyScore(b.name))
  return picked.length > 0 ? picked : CLOUD_MODELS_FALLBACK
}

function isCloudModel(model: string): boolean {
  return model.startsWith(CLOUD_PREFIX)
}

function getExtendedEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string') env[k] = v
  }
  const home = os.homedir()
  const extraPaths = [`${home}/.local/bin`, '/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin']
  const currentPath = env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin'
  const parts = currentPath.split(':')
  for (const p of extraPaths.reverse()) {
    if (!parts.includes(p)) parts.unshift(p)
  }
  env.PATH = parts.join(':')
  return env
}

function getVaultRoot(): string {
  return getObsidianVaultDir() || path.join(os.homedir(), 'Documents', 'notes')
}

function getProjectsRoot(): string {
  return getProjectsDir()
}

export function resolveSessionTarget(cwd: string): {
  targetDir: string
  projectName: string | null
} {
  const vaultRoot = getVaultRoot()
  const projectsRoot = path.resolve(getProjectsRoot())
  const resolvedCwd = path.resolve(cwd || os.homedir())

  if (resolvedCwd.startsWith(projectsRoot + path.sep)) {
    const rel = path.relative(projectsRoot, resolvedCwd)
    const projectName = rel.split(path.sep)[0]
    if (projectName && !projectName.startsWith('.')) {
      return {
        targetDir: path.join(vaultRoot, '01-Projects', projectName, 'Sessions'),
        projectName
      }
    }
  }

  return {
    targetDir: path.join(vaultRoot, '00-Inbox', 'Sessions'),
    projectName: null
  }
}

async function getGitContext(cwd: string): Promise<string> {
  try {
    const [{ stdout: branch }, { stdout: status }, { stdout: logOut }] = await Promise.all([
      execFileAsync('git', ['branch', '--show-current'], { cwd, timeout: 2000 }),
      execFileAsync('git', ['status', '--short'], { cwd, timeout: 2000 }),
      execFileAsync('git', ['log', '-n', '5', '--oneline'], { cwd, timeout: 2000 }).catch(() => ({
        stdout: ''
      }))
    ])
    const lines: string[] = []
    if (branch.trim()) lines.push(`Branch: ${branch.trim()}`)
    const commits = logOut
      .trim()
      .split('\n')
      .filter(Boolean)
    if (commits.length > 0) {
      lines.push(`Ostatnie commity:\n${commits.join('\n')}`)
    }
    const statusLines = status
      .trim()
      .split('\n')
      .filter(Boolean)
      .slice(0, 30)
    if (statusLines.length > 0) {
      lines.push(`Zmienione pliki:\n${statusLines.join('\n')}`)
    } else {
      lines.push('Working tree: clean')
    }
    return lines.join('\n')
  } catch {
    return 'Brak repozytorium Git'
  }
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    const parts: string[] = []
    for (const item of content) {
      if (typeof item === 'string') {
        parts.push(item)
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>
        if (typeof rec.text === 'string' && rec.type !== 'thinking') {
          parts.push(rec.text)
        }
      }
    }
    return parts.join('\n').trim()
  }
  return ''
}

function cleanUserRequestWrapper(text: string): string {
  const match = text.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i)
  const inner = match ? match[1] : text
  return inner
    .replace(/<voice_instructions>[\s\S]*?<\/voice_instructions>/gi, '')
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .trim()
}

function resolveTranscriptPath(transcriptPath?: string, resumeConversationId?: string): string {
  if (transcriptPath && fs.existsSync(transcriptPath)) {
    return transcriptPath
  }
  if (resumeConversationId) {
    const candidate = path.join(
      os.homedir(),
      '.gemini',
      'antigravity-cli',
      'brain',
      resumeConversationId,
      '.system_generated',
      'logs',
      'transcript.jsonl'
    )
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return ''
}

function parseTranscriptJsonl(filePath: string, maxChars: number): string {
  if (!filePath || !fs.existsSync(filePath)) return ''
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const lines = raw.split('\n').filter(Boolean)
    const turns: string[] = []

    for (const line of lines) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>

        const agyType = typeof obj.type === 'string' ? obj.type.toUpperCase() : ''
        if (agyType === 'USER_INPUT') {
          const text = cleanUserRequestWrapper(extractTextFromContent(obj.content))
          if (text) {
            turns.push(`[USER]: ${text.slice(0, 2400)}`)
          }
          continue
        }
        if (agyType === 'PLANNER_RESPONSE') {
          const text = extractTextFromContent(obj.content)
          if (text) {
            turns.push(`[AGENT]: ${text.slice(0, 3200)}`)
          }
          continue
        }
        if (agyType === 'GENERIC') {
          continue
        }

        if (obj.message && typeof obj.message === 'object') {
          const msg = obj.message as Record<string, unknown>
          const role = typeof msg.role === 'string' ? msg.role : String(obj.type || '')
          const text = extractTextFromContent(msg.content)
          if (text && (role === 'user' || role === 'assistant')) {
            const label = role === 'user' ? 'USER' : 'AGENT'
            turns.push(`[${label}]: ${text.slice(0, 2600)}`)
            continue
          }
        }

        const roleRaw = String(obj.role || obj.source || '').toLowerCase()
        const candidateText =
          extractTextFromContent(obj.content) ||
          (typeof obj.text === 'string' ? obj.text.trim() : '')

        if (candidateText) {
          if (roleRaw.includes('user') || roleRaw.includes('human')) {
            turns.push(`[USER]: ${cleanUserRequestWrapper(candidateText).slice(0, 2400)}`)
          } else if (roleRaw.includes('assistant') || roleRaw.includes('model') || roleRaw.includes('agent')) {
            turns.push(`[AGENT]: ${candidateText.slice(0, 3200)}`)
          }
        }
      } catch {
        // Ignore malformed JSONL line
      }
    }

    const combined = turns.join('\n\n')
    if (combined.length <= maxChars) return combined

    // Preserve beginning (initial goal/decisions) + latest state
    const headLen = Math.floor(maxChars * 0.25)
    const tailLen = maxChars - headLen - 120
    const head = combined.slice(0, headLen)
    const tail = combined.slice(-tailLen)
    return `${head}\n\n[... środkowa część rozmowy pominięta dla zmieszczenia w oknie kontekstu ...]\n\n${tail}`
  } catch {
    return ''
  }
}

interface OllamaTagsResponse {
  models?: Array<{
    name: string
    size?: number
    details?: {
      parameter_size?: string
    }
    capabilities?: string[]
  }>
}

export async function listOllamaModels(): Promise<{
  models: OllamaModelInfo[]
  defaultModel: string | null
  error?: string
}> {
  const [agyEntries, ollamaResult] = await Promise.all([
    fetchAgyModels().catch(() => [] as AgyModelEntry[]),
    (async () => {
      try {
        const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
          signal: AbortSignal.timeout(3000)
        })
        if (!res.ok) {
          return {
            models: [] as OllamaModelInfo[],
            error: `Lokalna Ollama niedostępna (HTTP ${res.status}) — możesz użyć modeli chmurowych.`
          }
        }
        const data = (await res.json()) as OllamaTagsResponse
        const rawModels = data.models || []

        const parsed: OllamaModelInfo[] = rawModels
          .filter((m) => {
            const lower = m.name.toLowerCase()
            if (lower.includes('embed') || lower.includes('bge-m3')) return false
            if (Array.isArray(m.capabilities) && m.capabilities.length > 0) {
              return m.capabilities.includes('completion')
            }
            return true
          })
          .map((m) => ({
            name: m.name,
            label: `${m.name}${m.details?.parameter_size ? ` (${m.details.parameter_size})` : ''}`,
            provider: 'local' as const,
            parameterSize: m.details?.parameter_size,
            sizeBytes: m.size
          }))

        parsed.sort((a, b) => {
          const score = (name: string): number => {
            const l = name.toLowerCase()
            if (l.includes('bielik-11b')) return 0
            if (l.includes('bielik')) return 1
            if (l.includes('qwen3.5:9b') || l.includes('qwen3:8b') || l.includes('14b')) return 2
            if (l.includes('qwen')) return 3
            if (l.includes(':cloud')) return 6
            return 4
          }
          return score(a.name) - score(b.name)
        })
        return { models: parsed, error: undefined }
      } catch {
        return {
          models: [] as OllamaModelInfo[],
          error: 'Lokalna Ollama jest wyłączona — działają szybkie modele chmurowe (agy).'
        }
      }
    })()
  ])

  const cloudModels = buildCloudModelsFromAgy(agyEntries)
  const allModels: OllamaModelInfo[] = [...cloudModels, ...ollamaResult.models]
  return {
    models: allModels,
    defaultModel: cloudModels[0].name,
    error: ollamaResult.error
  }
}

function buildFrontmatter(opts: {
  title: string
  projectName: string | null
  model: string
  dateIso: string
}): string {
  const projectLine = opts.projectName ? `project: "[[${opts.projectName}]]"` : 'project: general'
  const cleanModel = opts.model.replace(/^cloud:/, '')
  return [
    '---',
    'type: session-handoff',
    projectLine,
    `session_title: "${opts.title.replace(/"/g, '\\"')}"`,
    `date: ${opts.dateIso}`,
    `model: "${cleanModel}"`,
    'tags: [handoff, mission-control]',
    '---',
    ''
  ].join('\n')
}

function splitFrontmatter(markdown: string): { frontmatter: string; body: string } {
  const match = markdown.match(/^(---\n[\s\S]*?\n---\n+)/)
  if (match) {
    return {
      frontmatter: match[1],
      body: markdown.slice(match[1].length)
    }
  }
  return { frontmatter: '', body: markdown }
}

async function runCloudModel(
  cloudModelId: string,
  prompt: string,
  cwd: string,
  sessionId: string,
  phase: 'generating' | 'refining',
  onProgress?: (event: HandoffProgressEvent) => void
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(
      'agy',
      ['--model', cloudModelId, '--disable-slash-commands', '--print', prompt],
      {
        cwd: cwd && fs.existsSync(cwd) ? cwd : os.homedir(),
        env: getExtendedEnv(),
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )

    let stdout = ''
    let stderr = ''
    let settled = false
    const startedAt = Date.now()

    // Heartbeat timer while cloud model is thinking before first byte arrives
    const pulse = setInterval(() => {
      if (settled) return
      const sec = Math.floor((Date.now() - startedAt) / 1000)
      const pct = stdout.length > 0
        ? Math.min(95, 35 + Math.round((stdout.length / 2600) * 60))
        : Math.min(35, 12 + sec * 4)
      onProgress?.({
        sessionId,
        phase,
        charsGenerated: stdout.length,
        percent: pct,
        message:
          stdout.length > 0
            ? `Odbieranie z chmury (${stdout.length.toLocaleString('pl-PL')} zn.)…`
            : `Analiza w chmurze (${cloudModelId}, ${sec}s)…`,
        partialText: stdout || undefined
      })
    }, 600)

    const timeout = setTimeout(() => {
      if (settled) return
      settled = true
      clearInterval(pulse)
      child.kill('SIGTERM')
      reject(new Error(`Timeout modelu chmurowego (${cloudModelId}) po 90s`))
    }, 90_000)

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
      const pct = Math.min(95, 35 + Math.round((stdout.length / 2600) * 60))
      onProgress?.({
        sessionId,
        phase,
        charsGenerated: stdout.length,
        percent: pct,
        message: `Odbieranie z chmury (${stdout.length.toLocaleString('pl-PL')} zn.)…`,
        partialText: stdout
      })
    })

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })

    child.on('error', (err) => {
      if (settled) return
      settled = true
      clearInterval(pulse)
      clearTimeout(timeout)
      reject(new Error(`Nie udało się uruchomić agy CLI: ${err.message}`))
    })

    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearInterval(pulse)
      clearTimeout(timeout)
      if (code !== 0) {
        reject(
          new Error(
            `Błąd modelu chmurowego (${cloudModelId}, kod ${code}): ${(stderr || stdout).trim().slice(0, 260)}`
          )
        )
        return
      }
      resolve(stdout.trim())
    })
  })
}

async function runOllamaStreaming(
  model: string,
  prompt: string,
  sessionId: string,
  phase: 'generating' | 'refining',
  onProgress?: (event: HandoffProgressEvent) => void
): Promise<string> {
  const isThinkingModel = /qwen3/i.test(model)
  const payload: Record<string, unknown> = {
    model,
    prompt,
    stream: true,
    keep_alive: '60s',
    options: {
      temperature: 0.25,
      num_ctx: 24576,
      num_predict: 2400
    }
  }
  if (isThinkingModel) {
    payload.think = false
  }

  const startedAt = Date.now()
  onProgress?.({
    sessionId,
    phase,
    charsGenerated: 0,
    percent: 12,
    message: `Ładowanie modelu ${model} i analiza kontekstu…`
  })

  const res = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(240_000)
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Ollama error (${res.status}): ${errText.slice(0, 220)}`)
  }

  if (!res.body) {
    const data = (await res.json()) as { response?: string }
    return (data.response || '').trim()
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let leftover = ''
  let fullText = ''
  let lastEmit = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    leftover += decoder.decode(value, { stream: true })
    const lines = leftover.split('\n')
    leftover = lines.pop() ?? ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        const parsed = JSON.parse(trimmed) as { response?: string; done?: boolean }
        if (parsed.response) {
          fullText += parsed.response
          const now = Date.now()
          if (now - lastEmit >= 160) {
            lastEmit = now
            const sec = Math.floor((now - startedAt) / 1000)
            const pct = Math.min(95, 20 + Math.round((fullText.length / 2600) * 75))
            onProgress?.({
              sessionId,
              phase,
              charsGenerated: fullText.length,
              percent: pct,
              message: `${model}: ${fullText.length.toLocaleString('pl-PL')} zn. (${sec}s)…`,
              partialText: fullText
            })
          }
        }
      } catch {
        // Ignore partial NDJSON line
      }
    }
  }

  return fullText.trim()
}

async function callSelectedModel(
  model: string,
  prompt: string,
  cwd: string,
  sessionId: string,
  phase: 'generating' | 'refining',
  onProgress?: (event: HandoffProgressEvent) => void
): Promise<string> {
  if (isCloudModel(model)) {
    const cloudId = model.slice(CLOUD_PREFIX.length)
    return runCloudModel(cloudId, prompt, cwd, sessionId, phase, onProgress)
  }
  return runOllamaStreaming(model, prompt, sessionId, phase, onProgress)
}

export async function generateHandoff(
  req: HandoffGenerateRequest,
  getTerminalBuffer: (sessionId: string) => string,
  onProgress?: (event: HandoffProgressEvent) => void
): Promise<HandoffGenerateResult> {
  onProgress?.({
    sessionId: req.sessionId,
    phase: 'reading',
    charsGenerated: 0,
    percent: 6,
    message: 'Wczytywanie transkryptu sesji i stanu Git…'
  })

  const { targetDir, projectName } = resolveSessionTarget(req.cwd)
  const gitContext = await getGitContext(req.cwd)

  const maxChars = isCloudModel(req.model) ? 42_000 : 24_000
  const resolvedTranscript = resolveTranscriptPath(req.transcriptPath, req.resumeConversationId)
  const transcriptText = resolvedTranscript ? parseTranscriptJsonl(resolvedTranscript, maxChars) : ''
  const sourceType: 'transcript' | 'buffer' = transcriptText.length >= 80 ? 'transcript' : 'buffer'
  const rawContext =
    sourceType === 'transcript'
      ? transcriptText
      : getTerminalBuffer(req.sessionId).slice(-Math.min(maxChars, 22_000))

  const now = new Date()
  const dateIso = now.toISOString().slice(0, 16).replace('T', ' ')

  const lang = getLanguage()
  const isEn = lang === 'en'
  const prompt = isEn
    ? [
        'You are a senior software engineer creating a DETAILED, concrete Session Handoff note in English.',
        'The note must let the developer resume work days later with zero lost context — DO NOT summarize into 4 vague sentences! Keep exact file paths, component names, commands, flags, numbers, bugs, and rationale.',
        '',
        'Output ONLY Markdown with exactly these 5 headings (no YAML frontmatter, no preamble before the first heading):',
        '',
        '## Session Goal & Context',
        '- (briefly: what was worked on and what problem was being solved)',
        '',
        '## Decisions & Rationale',
        '- (concrete architectural, UX/UI, tooling, or product decisions with a short "why")',
        '',
        '## Completed Changes & Current State',
        '- (exact changes: files/modules, fixed bugs, working features, and what remains unfinished)',
        '',
        '## Ideas, Notes & Open Questions',
        '- (extra ideas, improvements, risks, or open decisions; if none, write "- No open questions")',
        '',
        '## Next Concrete Step',
        '- (1–3 precise, actionable steps to start the next session immediately)',
        '',
        'Rules:',
        '- Base the note PRIMARILY on the [USER] / [AGENT] conversation.',
        '- Treat Git status and recent commits as supporting context only — do not invent tasks solely from filenames.',
        '- Be specific (filenames in `backticks`, exact values, error messages).',
        '- Do not fabricate facts outside the provided context.',
        '',
        `Project: ${projectName || req.title}`,
        `Directory: ${req.cwd}`,
        `Git Status:\n${gitContext}`,
        '',
        `Source (${sourceType === 'transcript' ? 'conversation transcript' : 'terminal buffer'}):`,
        rawContext || '(No recorded terminal activity — rely on Git status and session title.)'
      ].join('\n')
    : [
        'Jesteś starszym inżynierem oprogramowania tworzącym SZCZEGÓŁOWĄ, konkretną notatkę przekazania sesji (Session Handoff) do Obsidiana po polsku.',
        'Notatka ma pozwolić bez utraty kontekstu wrócić do pracy za kilka dni — NIE skracaj jej do 4 ogólnikowych zdań! Zachowuj konkretne nazwy plików, komponentów, komend, flag, liczb, bugów i uzasadnień decyzji.',
        '',
        'Wygeneruj WYŁĄCZNIE treść Markdown z dokładnie tymi 5 nagłówkami (bez YAML frontmatter i bez tekstu przed pierwszym nagłówkiem):',
        '',
        '## Cel i kontekst sesji',
        '- (krótko: nad czym pracowano i jaki problem rozwiązywano)',
        '',
        '## Podjęte decyzje i ustalenia',
        '- (konkretne ustalenia architektoniczne, UX/UI, narzędziowe lub produktowe wraz z krótkim „dlaczego”)',
        '',
        '## Zrealizowane zmiany i stan obecny',
        '- (lista konkretnych zmian: pliki/moduły, rozwiązane błędy, działające funkcje oraz to, co jeszcze jest nieukończone)',
        '',
        '## Pomysły, uwagi i otwarte pytania',
        '- (dodatkowe pomysły, usprawnienia, ryzyka lub kwestie wymagające decyzji; jeśli brak, napisz "- Brak otwartych kwestii")',
        '',
        '## Następny konkretny krok',
        '- (1–3 precyzyjne, wykonalne kroki od których zacząć kolejną sesję)',
        '',
        'Zasady:',
        '- Bazuj PRZEDE WSZYSTKIM na treści rozmowy między [USER] a [AGENT].',
        '- Stan Git i ostatnie commity traktuj jako kontekst pomocniczy — nie wymyślaj zadań na podstawie samych nazw plików.',
        '- Używaj konkretów (nazwy plików w `backtickach`, konkretne wartości, komunikaty błędów).',
        '- Nie zmyślaj faktów spoza kontekstu.',
        '',
        `Projekt: ${projectName || req.title}`,
        `Katalog: ${req.cwd}`,
        `Stan Git:\n${gitContext}`,
        '',
        `Źródło (${sourceType === 'transcript' ? 'transkrypt rozmowy' : 'bufor terminala'}):`,
        rawContext || '(Brak zapisanej aktywności w terminalu — oprzyj się na stanie Git i tytule sesji.)'
      ].join('\n')

  try {
    const body = await callSelectedModel(
      req.model,
      prompt,
      req.cwd,
      req.sessionId,
      'generating',
      onProgress
    )

    const frontmatter = buildFrontmatter({
      title: req.title,
      projectName,
      model: req.model,
      dateIso
    })

    const heading = `# Handoff: ${projectName || req.title} (${dateIso})\n\n`
    onProgress?.({
      sessionId: req.sessionId,
      phase: 'done',
      charsGenerated: body.length,
      percent: 100,
      message: 'Notatka Handoff gotowa'
    })

    return {
      markdown: `${frontmatter}${heading}${body}\n`,
      sourceType,
      contextChars: rawContext.length,
      model: req.model,
      targetDir,
      projectName
    }
  } catch (err) {
    onProgress?.({
      sessionId: req.sessionId,
      phase: 'error',
      charsGenerated: 0,
      percent: 0,
      message: err instanceof Error ? err.message : 'Błąd generowania notatki'
    })
    throw err
  }
}

export async function refineHandoff(
  req: HandoffRefineRequest,
  getTerminalBuffer: (sessionId: string) => string,
  onProgress?: (event: HandoffProgressEvent) => void
): Promise<HandoffRefineResult> {
  onProgress?.({
    sessionId: req.sessionId,
    phase: 'refining',
    charsGenerated: 0,
    percent: 10,
    message: 'Doprecyzowywanie notatki…'
  })

  const maxChars = isCloudModel(req.model) ? 32_000 : 16_000
  const resolvedTranscript = resolveTranscriptPath(req.transcriptPath, req.resumeConversationId)
  const transcriptText = resolvedTranscript ? parseTranscriptJsonl(resolvedTranscript, maxChars) : ''
  const rawContext =
    transcriptText.length >= 80
      ? transcriptText
      : getTerminalBuffer(req.sessionId).slice(-Math.min(maxChars, 14_000))

  const { frontmatter, body } = splitFrontmatter(req.currentMarkdown)

  const lang = getLanguage()
  const isEn = lang === 'en'
  const recentChat = req.messages
    .slice(-8)
    .map((m) =>
      `${m.role === 'user' ? (isEn ? 'USER' : 'UŻYTKOWNIK') : isEn ? 'ASSISTANT' : 'ASYSTENT'}: ${m.content}`
    )
    .join('\n')

  const prompt = isEn
    ? [
        'You are an engineering assistant helping the user refine a Session Handoff note in English.',
        'You have access to:',
        '1. The current Markdown note,',
        '2. The original session context (transcript/buffer) to recover missing details,',
        '3. Prior chat messages and the new user instruction/question.',
        '',
        'Rules:',
        '- If the user asks to add, expand, shorten, or fix the note, UPDATE the entire note body (no YAML frontmatter — start from `# Handoff...`) keeping all important existing details.',
        '- If the user only asks a clarifying question about what happened in the session (no edit requested), reply concisely and omit the updated markdown block.',
        '- Always reply in EXACTLY this format:',
        '',
        '<<<REPLY>>>',
        '(short, concrete reply in English — what you changed or the answer)',
        '<<<END_REPLY>>>',
        '<<<UPDATED_MARKDOWN>>>',
        '(optional: full updated Markdown note without YAML frontmatter, if modified)',
        '<<<END_MARKDOWN>>>',
        '',
        '=== CURRENT NOTE (without frontmatter) ===',
        body.trim() || '(Note is still empty)',
        '',
        '=== ORIGINAL SESSION CONTEXT ===',
        rawContext || '(No transcript)',
        '',
        recentChat ? `=== NOTE CHAT HISTORY ===\n${recentChat}\n` : '',
        `=== NEW USER INSTRUCTION ===\n${req.instruction}`
      ].join('\n')
    : [
        'Jesteś asystentem inżynierskim pomagającym użytkownikowi dopracować notatkę Session Handoff po polsku.',
        'Masz dostęp do:',
        '1. Aktualnej treści notatki Markdown,',
        '2. Oryginalnego kontekstu sesji (transkryptu/bufora), z którego możesz wyciągać brakujące szczegóły,',
        '3. Dotychczasowej dyskusji z użytkownikiem oraz jego nowego polecenia/pytania.',
        '',
        'Zasady odpowiedzi:',
        '- Jeśli użytkownik prosi o dopisanie, rozbudowanie, skrócenie lub poprawę notatki, ZAKTUALIZUJ całą treść notatki (bez YAML frontmatter — tylko od nagłówka `# Handoff...` w dół) zachowując wszystkie dotychczasowe ważne ustalenia.',
        '- Jeśli użytkownik tylko zadaje pytanie doprecyzowujące o to, co było w sesji (bez prośby o edycję notatki), odpowiedz zwięźle i NIE dołączaj bloku aktualizacji.',
        '- Zawsze odpowiedz w DOKŁADNIE tym formacie:',
        '',
        '<<<REPLY>>>',
        '(krótka, konkretna odpowiedź dla użytkownika po polsku — co zmieniłeś lub odpowiedź na pytanie)',
        '<<<END_REPLY>>>',
        '<<<UPDATED_MARKDOWN>>>',
        '(opcjonalnie: pełna zaktualizowana treść notatki Markdown bez YAML frontmatter, jeśli notatka została zmieniona)',
        '<<<END_MARKDOWN>>>',
        '',
        '=== AKTUALNA NOTATKA (bez frontmatter) ===',
        body.trim() || '(Notatka jest jeszcze pusta)',
        '',
        '=== KONTEKST ORYGINALNEJ SESJI ===',
        rawContext || '(Brak transkryptu)',
        '',
        recentChat ? `=== HISTORIA CZATU Z NOTATKĄ ===\n${recentChat}\n` : '',
        `=== NOWE POLECENIE UŻYTKOWNIKA ===\n${req.instruction}`
      ].join('\n')

  try {
    const rawResponse = await callSelectedModel(
      req.model,
      prompt,
      req.cwd,
      req.sessionId,
      'refining',
      onProgress
    )

    const replyMatch = rawResponse.match(/<<<REPLY>>>([\s\S]*?)<<<END_REPLY>>>/i)
    const mdMatch = rawResponse.match(/<<<UPDATED_MARKDOWN>>>([\s\S]*?)<<<END_MARKDOWN>>>/i)

    let reply = replyMatch ? replyMatch[1].trim() : ''
    let updatedBody = mdMatch ? mdMatch[1].trim() : ''

    // Fallback for smaller local models that ignore delimiters and output raw Markdown directly
    if (!replyMatch && !mdMatch) {
      if (rawResponse.includes('## ')) {
        updatedBody = rawResponse.replace(/^```(?:markdown)?\n?/i, '').replace(/\n?```$/, '').trim()
        reply = 'Zaktualizowałem treść notatki zgodnie z Twoją uwagą.'
      } else {
        reply = rawResponse.trim() || 'Gotowe.'
      }
    }

    const didUpdateNote = updatedBody.length > 20
    const cleanUpdatedBody = updatedBody
      .replace(/^---\n[\s\S]*?\n---\n+/, '')
      .replace(/^```(?:markdown)?\n?/i, '')
      .replace(/\n?```$/, '')
      .trim()

    const updatedMarkdown = didUpdateNote
      ? `${frontmatter}${cleanUpdatedBody}\n`
      : req.currentMarkdown

    onProgress?.({
      sessionId: req.sessionId,
      phase: 'done',
      charsGenerated: rawResponse.length,
      percent: 100,
      message: didUpdateNote ? 'Notatka zaktualizowana' : 'Odpowiedź gotowa'
    })

    return {
      reply: reply || (didUpdateNote ? 'Zaktualizowałem notatkę.' : 'Gotowe.'),
      updatedMarkdown,
      didUpdateNote
    }
  } catch (err) {
    onProgress?.({
      sessionId: req.sessionId,
      phase: 'error',
      charsGenerated: 0,
      percent: 0,
      message: err instanceof Error ? err.message : 'Błąd doprecyzowania notatki'
    })
    throw err
  }
}

export function saveHandoff(req: HandoffSaveRequest): HandoffSaveResult {
  const { targetDir } = resolveSessionTarget(req.cwd)
  fs.mkdirSync(targetDir, { recursive: true })

  const now = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`

  const latestPath = path.join(targetDir, 'LATEST-HANDOFF.md')
  const archivePath = path.join(targetDir, `${stamp}-session.md`)

  fs.writeFileSync(latestPath, req.markdown, 'utf8')
  fs.writeFileSync(archivePath, req.markdown, 'utf8')

  return { latestPath, archivePath }
}

export function listHandoffs(cwd: string): HandoffHistoryItem[] {
  const { targetDir } = resolveSessionTarget(cwd)
  if (!fs.existsSync(targetDir)) return []

  try {
    const entries = fs.readdirSync(targetDir, { withFileTypes: true })
    const items: HandoffHistoryItem[] = []

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue
      if (entry.name === 'LATEST-HANDOFF.md') continue
      const fullPath = path.join(targetDir, entry.name)
      const stat = fs.statSync(fullPath)
      const content = fs.readFileSync(fullPath, 'utf8')
      items.push({
        filename: entry.name,
        path: fullPath,
        updatedAt: stat.mtimeMs,
        content,
        isLatest: false
      })
    }

    if (items.length === 0) {
      const latestPath = path.join(targetDir, 'LATEST-HANDOFF.md')
      if (fs.existsSync(latestPath)) {
        const stat = fs.statSync(latestPath)
        items.push({
          filename: 'LATEST-HANDOFF.md',
          path: latestPath,
          updatedAt: stat.mtimeMs,
          content: fs.readFileSync(latestPath, 'utf8'),
          isLatest: true
        })
      }
      return items
    }

    items.sort((a, b) => b.updatedAt - a.updatedAt)
    items[0].isLatest = true
    return items
  } catch {
    return []
  }
}

export function deleteHandoff(filePath: string, cwd: string): HandoffHistoryItem[] {
  const { targetDir } = resolveSessionTarget(cwd)
  const resolvedDir = path.resolve(targetDir)
  const resolvedFile = path.resolve(filePath)

  // Only allow deleting .md files directly inside the project's Sessions directory
  if (
    path.dirname(resolvedFile) !== resolvedDir ||
    !resolvedFile.endsWith('.md') ||
    !fs.existsSync(resolvedFile)
  ) {
    return listHandoffs(cwd)
  }

  fs.unlinkSync(resolvedFile)

  const remaining = listHandoffs(cwd)
  const latestPath = path.join(resolvedDir, 'LATEST-HANDOFF.md')
  if (remaining.length > 0 && path.basename(resolvedFile) !== 'LATEST-HANDOFF.md') {
    try {
      fs.writeFileSync(latestPath, remaining[0].content, 'utf8')
    } catch {
      // ignore sync errors
    }
  } else if (remaining.length === 0 && fs.existsSync(latestPath)) {
    try {
      fs.unlinkSync(latestPath)
    } catch {
      // ignore cleanup errors
    }
  }

  return remaining
}
