import { spawn } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import type {
  SessionResumeSummary,
  SummarizeSessionRequest,
  SummarizeSessionResult
} from '../shared/types'
import { getLanguage, getOllamaHost, getSummaryConfig } from './configService'
import { fetchAgyModels } from './usageService'

const MAX_CONTEXT_CHARS = 4500

function getExtendedEnv(): NodeJS.ProcessEnv {
  const home = os.homedir()
  const extraPaths = [
    path.join(home, '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin'
  ]
  const current = process.env.PATH || ''
  return {
    ...process.env,
    PATH: [...extraPaths, current].filter(Boolean).join(':')
  }
}

function extractTextContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object' && 'text' in item) {
          const t = (item as { text?: unknown }).text
          return typeof t === 'string' ? t : ''
        }
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

function extractTranscriptSnippet(transcriptPath: string): string {
  try {
    if (!fs.existsSync(transcriptPath)) return ''
    const stat = fs.statSync(transcriptPath)
    const readSize = Math.min(stat.size, 256 * 1024)
    const fd = fs.openSync(transcriptPath, 'r')
    let raw = ''
    try {
      const buf = Buffer.alloc(readSize)
      fs.readSync(fd, buf, 0, readSize, Math.max(0, stat.size - readSize))
      raw = buf.toString('utf8')
    } finally {
      fs.closeSync(fd)
    }

    const lines = raw.split('\n').filter((l) => l.trim().length > 0)
    const entries: string[] = []
    for (const line of lines) {
      let obj: Record<string, unknown>
      try {
        obj = JSON.parse(line) as Record<string, unknown>
      } catch {
        continue
      }

      const agyType = typeof obj.type === 'string' ? obj.type.toUpperCase() : ''
      if (agyType === 'USER_INPUT') {
        const txt = extractTextContent(obj.content ?? obj.text).trim()
        if (txt) entries.push(`Użytkownik: ${txt.slice(0, 600)}`)
        continue
      }
      if (agyType === 'PLANNER_RESPONSE') {
        const txt = extractTextContent(obj.content ?? obj.text).trim()
        if (txt) entries.push(`Agent: ${txt.slice(0, 600)}`)
        continue
      }

      const role = typeof obj.role === 'string' ? obj.role.toLowerCase() : ''
      const msg = obj.message as Record<string, unknown> | undefined
      const msgRole = typeof msg?.role === 'string' ? msg.role.toLowerCase() : role
      if (msgRole === 'user' || msgRole === 'assistant') {
        const txt = extractTextContent(msg?.content ?? obj.content).trim()
        if (txt) {
          entries.push(`${msgRole === 'user' ? 'Użytkownik' : 'Agent'}: ${txt.slice(0, 600)}`)
        }
      }
    }

    if (entries.length === 0) return ''
    return entries.slice(-10).join('\n\n').slice(-MAX_CONTEXT_CHARS)
  } catch {
    return ''
  }
}

function buildPrompt(
  req: SummarizeSessionRequest,
  context: string,
  fromTranscript: boolean
): string {
  const lang = getLanguage()
  if (lang === 'en') {
    const sourceLabel = fromTranscript
      ? `agent conversation transcript (${req.profile})`
      : `terminal output tail (${req.profile})`
    return [
      'You are an assistant creating a very short terminal session summary to display when the app is reopened.',
      `Working directory: ${req.cwd}`,
      `Tab title: ${req.title}`,
      `Source: ${sourceLabel}`,
      '',
      'Reply in English with exactly two sections (no markdown, no # headings, no bullet lists):',
      'SUMMARY: <3-4 short, concrete sentences about what the user worked on and where they stopped>',
      'NEXT STEP: <1 short sentence with a concrete suggestion on how to continue>',
      '',
      '--- CONTEXT ---',
      context
    ].join('\n')
  }

  const sourceLabel = fromTranscript
    ? `transkrypt rozmowy z agentem (${req.profile})`
    : `końcówka wyjścia terminala (${req.profile})`

  return [
    'Jesteś asystentem tworzącym bardzo krótkie podsumowanie sesji terminala do wyświetlenia po ponownym otwarciu aplikacji.',
    `Katalog roboczy: ${req.cwd}`,
    `Tytuł karty: ${req.title}`,
    `Źródło danych: ${sourceLabel}`,
    '',
    'Napisz po polsku dokładnie dwie sekcje (bez markdownu, bez nagłówków #, bez list punktowanych):',
    'PODSUMOWANIE: <3-4 krótkie, konkretne zdania nad czym pracował użytkownik i na jakim etapie skończył>',
    'NASTĘPNY KROK: <1 krótkie zdanie z konkretną sugestią jak kontynuować>',
    '',
    '--- KONTEKST ---',
    context
  ].join('\n')
}

function parseSummaryResponse(raw: string): { summary: string; nextStep?: string } {
  const cleaned = raw.trim()
  const sumMatch = cleaned.match(
    /(?:PODSUMOWANIE|SUMMARY):\s*([\s\S]*?)(?:\n\s*(?:NAST[ĘE]PNY\s+KROK|NEXT\s+STEP):|$)/i
  )
  const nextMatch = cleaned.match(/(?:NAST[ĘE]PNY\s+KROK|NEXT\s+STEP):\s*([\s\S]*)$/i)

  const summary = (sumMatch ? sumMatch[1] : cleaned).replace(/\s+/g, ' ').trim()
  const nextStep = nextMatch ? nextMatch[1].replace(/\s+/g, ' ').trim() : undefined

  return {
    summary: summary.slice(0, 800),
    nextStep: nextStep ? nextStep.slice(0, 260) : undefined
  }
}

async function pickLocalOllamaModel(): Promise<string | null> {
  try {
    const res = await fetch(`${getOllamaHost()}/api/tags`, {
      signal: AbortSignal.timeout(700)
    })
    if (!res.ok) return null
    const data = (await res.json()) as { models?: Array<{ name?: string; size?: number }> }
    const models = (data.models || []).filter((m) => typeof m.name === 'string' && m.name.trim())
    if (models.length === 0) return null
    // Prefer the smallest model for fast, non-blocking summaries on app close
    models.sort((a, b) => (a.size ?? Number.MAX_SAFE_INTEGER) - (b.size ?? Number.MAX_SAFE_INTEGER))
    return models[0].name!.trim()
  } catch {
    return null
  }
}

async function runLocalOllama(
  model: string,
  prompt: string,
  timeoutMs: number
): Promise<string> {
  const res = await fetch(`${getOllamaHost()}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      options: { temperature: 0.2, num_predict: 260 }
    }),
    signal: AbortSignal.timeout(Math.max(1500, timeoutMs))
  })
  if (!res.ok) {
    throw new Error(`Ollama HTTP ${res.status}`)
  }
  const data = (await res.json()) as { response?: string }
  const text = (data.response || '').trim()
  if (!text) throw new Error('Pusta odpowiedź z Ollama')
  return text
}

async function pickCheapAgyModel(): Promise<string> {
  try {
    const entries = await fetchAgyModels(false)
    const candidates = entries.filter(
      (e) => !/orchestrator/i.test(e.id) && /-low$/i.test(e.id)
    )
    const preferred =
      candidates.find((e) => /hydrogen/i.test(e.id)) ||
      candidates.find((e) => /helium/i.test(e.id)) ||
      candidates[0]
    if (preferred) return preferred.id
  } catch {
    // Use fallback id below
  }
  return 'gemini-helium-low'
}

function runCloudAgy(
  modelId: string,
  prompt: string,
  cwd: string,
  timeoutMs: number
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(
      'agy',
      ['--model', modelId, '--disable-slash-commands', '--print', prompt],
      {
        cwd: cwd && fs.existsSync(cwd) ? cwd : os.homedir(),
        env: getExtendedEnv(),
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )

    let stdout = ''
    let stderr = ''
    let settled = false

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        child.kill('SIGTERM')
      } catch {
        // Ignore
      }
      reject(new Error(`Timeout agy (${modelId})`))
    }, Math.max(2000, timeoutMs))

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })

    child.on('error', (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(err)
    })

    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const trimmed = stdout.trim()
      if (code === 0 && trimmed) {
        resolve(trimmed)
      } else {
        reject(new Error(stderr.trim() || `agy exited with code ${code}`))
      }
    })
  })
}

export async function summarizeSession(
  req: SummarizeSessionRequest,
  getLiveBuffer?: (sessionId: string) => string
): Promise<SummarizeSessionResult> {
  const summaryCfg = getSummaryConfig()
  const timeoutMs = Math.max(3000, Math.min(30_000, req.timeoutMs ?? summaryCfg.timeoutMs))
  const startedAt = Date.now()

  const liveBuffer = req.sessionId && getLiveBuffer ? getLiveBuffer(req.sessionId) : ''
  const rawBuffer = (req.bufferText || liveBuffer || '').trim()
  const savedBufferTail = rawBuffer
    ? rawBuffer.split('\n').slice(-180).join('\n').slice(-MAX_CONTEXT_CHARS)
    : undefined

  const transcriptSnippet = req.transcriptPath ? extractTranscriptSnippet(req.transcriptPath) : ''
  const fromTranscript = transcriptSnippet.length >= 40
  const context = fromTranscript ? transcriptSnippet : (savedBufferTail || '').slice(-MAX_CONTEXT_CHARS)

  if (context.trim().length < 20) {
    return {
      ok: false,
      bufferText: savedBufferTail,
      error: 'Brak wystarczającej treści do podsumowania'
    }
  }

  const prompt = buildPrompt(req, context, fromTranscript)

  // 1. Try local Ollama first only if enabled and responding quickly
  const ollamaModel = summaryCfg.preferLocalOllama ? await pickLocalOllamaModel() : null
  if (ollamaModel) {
    const remaining = timeoutMs - (Date.now() - startedAt)
    if (remaining >= 2000) {
      try {
        const reply = await runLocalOllama(ollamaModel, prompt, Math.min(remaining, 7500))
        const parsed = parseSummaryResponse(reply)
        if (parsed.summary) {
          const summary: SessionResumeSummary = {
            summary: parsed.summary,
            nextStep: parsed.nextStep,
            source: 'llm',
            model: `ollama:${ollamaModel}`,
            updatedAt: Date.now()
          }
          return { ok: true, summary, bufferText: savedBufferTail }
        }
      } catch {
        // Fall through to cheap cloud model if time remains
      }
    }
  }

  // 2. Fallback to cheap cloud agy model
  const remainingAfterOllama = timeoutMs - (Date.now() - startedAt)
  if (remainingAfterOllama < 2500) {
    return {
      ok: false,
      bufferText: savedBufferTail,
      error: 'Przekroczono limit czasu podsumowania'
    }
  }

  try {
    const cloudModel = await pickCheapAgyModel()
    const reply = await runCloudAgy(cloudModel, prompt, req.cwd, remainingAfterOllama)
    const parsed = parseSummaryResponse(reply)
    if (!parsed.summary) {
      return { ok: false, bufferText: savedBufferTail, error: 'Pusta odpowiedź modelu' }
    }
    const summary: SessionResumeSummary = {
      summary: parsed.summary,
      nextStep: parsed.nextStep,
      source: 'llm',
      model: cloudModel,
      updatedAt: Date.now()
    }
    return { ok: true, summary, bufferText: savedBufferTail }
  } catch (err) {
    return {
      ok: false,
      bufferText: savedBufferTail,
      error: err instanceof Error ? err.message : 'Nie udało się wygenerować podsumowania'
    }
  }
}
