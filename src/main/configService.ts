import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import { normalizeLanguage, type AppLanguage } from '../shared/i18n'

export interface MissionControlConfig {
  language: AppLanguage
  projectsDir: string
  obsidianVaultDir: string
  ollamaHost: string
  aiClis: {
    agy: boolean
    claude: boolean
    codex: boolean
  }
  summary: {
    preferLocalOllama: boolean
    timeoutMs: number
  }
}

const DEFAULT_CONFIG: MissionControlConfig = {
  language: 'en',
  projectsDir: path.join(os.homedir(), 'Documents', 'Projects'),
  obsidianVaultDir: '',
  ollamaHost: 'http://127.0.0.1:11434',
  aiClis: {
    agy: true,
    claude: false,
    codex: false
  },
  summary: {
    preferLocalOllama: true,
    timeoutMs: 12_000
  }
}

export function expandHome(filePath: string): string {
  const trimmed = filePath.trim()
  if (!trimmed) return ''
  if (trimmed === '~') return os.homedir()
  if (trimmed.startsWith('~/')) return path.join(os.homedir(), trimmed.slice(2))
  return trimmed
}

function getConfigCandidates(): string[] {
  return [
    path.join(process.cwd(), 'mission-control.config.json'),
    path.join(os.homedir(), '.config', 'mission-control', 'config.json')
  ]
}

let cachedConfig: MissionControlConfig | null = null

export function loadConfig(forceReload = false): MissionControlConfig {
  if (cachedConfig && !forceReload) return cachedConfig

  let raw: Partial<MissionControlConfig> = {}
  for (const candidate of getConfigCandidates()) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as unknown
        if (parsed && typeof parsed === 'object') {
          raw = parsed as Partial<MissionControlConfig>
          break
        }
      }
    } catch {
      // Ignore invalid config files and fall back to next candidate/defaults
    }
  }

  const projectsDir =
    process.env.PROJECTS_DIR ||
    (typeof raw.projectsDir === 'string' && raw.projectsDir.trim()
      ? expandHome(raw.projectsDir)
      : DEFAULT_CONFIG.projectsDir)

  const obsidianVaultDir =
    process.env.OBSIDIAN_VAULT_DIR ||
    (typeof raw.obsidianVaultDir === 'string' && raw.obsidianVaultDir.trim()
      ? expandHome(raw.obsidianVaultDir)
      : DEFAULT_CONFIG.obsidianVaultDir)

  const ollamaHost =
    process.env.OLLAMA_HOST ||
    (typeof raw.ollamaHost === 'string' && raw.ollamaHost.trim()
      ? raw.ollamaHost.trim().replace(/\/+$/, '')
      : DEFAULT_CONFIG.ollamaHost)

  const aiClis = {
    agy: typeof raw.aiClis?.agy === 'boolean' ? raw.aiClis.agy : DEFAULT_CONFIG.aiClis.agy,
    claude:
      typeof raw.aiClis?.claude === 'boolean' ? raw.aiClis.claude : DEFAULT_CONFIG.aiClis.claude,
    codex: typeof raw.aiClis?.codex === 'boolean' ? raw.aiClis.codex : DEFAULT_CONFIG.aiClis.codex
  }

  const summary = {
    preferLocalOllama:
      typeof raw.summary?.preferLocalOllama === 'boolean'
        ? raw.summary.preferLocalOllama
        : DEFAULT_CONFIG.summary.preferLocalOllama,
    timeoutMs:
      typeof raw.summary?.timeoutMs === 'number' && Number.isFinite(raw.summary.timeoutMs)
        ? Math.max(3000, Math.min(30_000, raw.summary.timeoutMs))
        : DEFAULT_CONFIG.summary.timeoutMs
  }

  const language = normalizeLanguage(raw.language)

  cachedConfig = {
    language,
    projectsDir,
    obsidianVaultDir,
    ollamaHost,
    aiClis,
    summary
  }
  return cachedConfig
}

export function getLanguage(): AppLanguage {
  return loadConfig().language
}

export function setLanguage(lang: AppLanguage): AppLanguage {
  const normalized = normalizeLanguage(lang)
  const current = loadConfig()
  cachedConfig = { ...current, language: normalized }

  const globalDir = path.join(os.homedir(), '.config', 'mission-control')
  const globalPath = path.join(globalDir, 'config.json')
  try {
    let diskObj: Record<string, unknown> = {}
    if (fs.existsSync(globalPath)) {
      diskObj = (JSON.parse(fs.readFileSync(globalPath, 'utf8')) as Record<string, unknown>) || {}
    } else {
      diskObj = { ...cachedConfig }
    }
    diskObj.language = normalized
    fs.mkdirSync(globalDir, { recursive: true })
    fs.writeFileSync(globalPath, `${JSON.stringify(diskObj, null, 2)}\n`, 'utf8')
  } catch {
    // Ignore disk persistence errors
  }

  const localPath = path.join(process.cwd(), 'mission-control.config.json')
  if (fs.existsSync(localPath)) {
    try {
      const localObj =
        (JSON.parse(fs.readFileSync(localPath, 'utf8')) as Record<string, unknown>) || {}
      localObj.language = normalized
      fs.writeFileSync(localPath, `${JSON.stringify(localObj, null, 2)}\n`, 'utf8')
    } catch {
      // Ignore local config errors
    }
  }

  return normalized
}

export function getProjectsDir(): string {
  return loadConfig().projectsDir
}

export function getObsidianVaultDir(): string {
  return loadConfig().obsidianVaultDir
}

export function getOllamaHost(): string {
  return loadConfig().ollamaHost
}

export function getSummaryConfig(): MissionControlConfig['summary'] {
  return loadConfig().summary
}
