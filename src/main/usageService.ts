import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { promisify } from 'util'
import type { AgyModelEntry, QuotaBucket, UsageQuotaSnapshot } from '../shared/types'

const execFileAsync = promisify(execFile)

function resolveAgyBinary(): string {
  const localBin = path.join(os.homedir(), '.local', 'bin', 'agy')
  if (fs.existsSync(localBin)) return localBin
  return 'agy'
}

function stripAnsi(input: string): string {
  return input
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\r/g, '\n')
}

function parseQuotaOutput(raw: string): UsageQuotaSnapshot {
  const clean = stripAnsi(raw)
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean)

  const gemini: QuotaBucket = { fiveHourPct: null, weeklyPct: null }
  const claudeGpt: QuotaBucket = { fiveHourPct: null, weeklyPct: null }

  for (const line of lines) {
    const isGemini = /^gemini\s+models/i.test(line)
    const isClaudeGpt = /^claude\s+and\s+gpt/i.test(line)
    if (!isGemini && !isClaudeGpt) continue

    const bucket = isGemini ? gemini : claudeGpt
    const pctMatch = line.match(/(\d{1,3})%/)
    const pct = pctMatch ? Number(pctMatch[1]) : null
    const resetMatch = line.match(/\d{1,3}%\s+(.+)$/)
    const reset = resetMatch?.[1]?.trim() || undefined

    if (/five\s+hour\s+limit/i.test(line)) {
      bucket.fiveHourPct = pct
      bucket.fiveHourReset = reset
    } else if (/weekly\s+limit/i.test(line)) {
      bucket.weeklyPct = pct
      bucket.weeklyReset = reset
    }
  }

  return {
    gemini,
    claudeGpt,
    fetchedAt: Date.now()
  }
}

export async function fetchUsageQuota(): Promise<UsageQuotaSnapshot> {
  try {
    const { stdout, stderr } = await execFileAsync(resolveAgyBinary(), ['usage'], {
      timeout: 15_000
    })
    return parseQuotaOutput(`${stdout}\n${stderr}`)
  } catch (err) {
    return {
      gemini: { fiveHourPct: null, weeklyPct: null },
      claudeGpt: { fiveHourPct: null, weeklyPct: null },
      fetchedAt: Date.now(),
      error: err instanceof Error ? err.message : 'Nie udało się pobrać limitów agy usage'
    }
  }
}

export function readDefaultAgyModel(): string | null {
  try {
    const settingsPath = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json')
    if (!fs.existsSync(settingsPath)) return null
    const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as { model?: string }
    return typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : null
  } catch {
    return null
  }
}

export function extractLatestModelFromTranscript(filePath: string): string | null {
  if (!filePath || !fs.existsSync(filePath)) return null
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const lines = raw.split('\n')
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 40); i--) {
      const line = lines[i]?.trim()
      if (!line || !line.includes('"model"')) continue
      try {
        const obj = JSON.parse(line) as { model?: string; message?: { model?: string } }
        const model = obj.model || obj.message?.model
        if (typeof model === 'string' && model.trim() && model !== 'auto') {
          return model.trim()
        }
      } catch {
        // Skip malformed line
      }
    }
    return null
  } catch {
    return null
  }
}

let cachedAgyModels: { items: AgyModelEntry[]; fetchedAt: number } | null = null
const AGY_MODELS_CACHE_TTL_MS = 5 * 60 * 1000

export function parseAgyModelsOutput(raw: string): AgyModelEntry[] {
  const clean = stripAnsi(raw)
  const entries: AgyModelEntry[] = []
  const seen = new Set<string>()
  for (const line of clean.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || /fetching available models/i.test(trimmed)) continue
    const m = trimmed.match(/^([a-z0-9][a-z0-9._:-]+)\s{2,}(.+)$/i)
    if (!m) continue
    const id = m[1].trim()
    const label = m[2].trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    entries.push({ id, label })
  }
  return entries
}

export async function fetchAgyModels(forceRefresh = false): Promise<AgyModelEntry[]> {
  if (
    !forceRefresh &&
    cachedAgyModels &&
    cachedAgyModels.items.length > 0 &&
    Date.now() - cachedAgyModels.fetchedAt < AGY_MODELS_CACHE_TTL_MS
  ) {
    return cachedAgyModels.items
  }
  try {
    const { stdout, stderr } = await execFileAsync(resolveAgyBinary(), ['models'], {
      timeout: 15_000
    })
    const parsed = parseAgyModelsOutput(`${stdout}\n${stderr}`)
    if (parsed.length > 0) {
      cachedAgyModels = { items: parsed, fetchedAt: Date.now() }
      return parsed
    }
  } catch {
    // Fall back to last cached models if CLI call fails
  }
  return cachedAgyModels?.items ?? []
}
