import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

export interface MissionControlConfig {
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

  cachedConfig = {
    projectsDir,
    obsidianVaultDir,
    ollamaHost,
    aiClis,
    summary
  }
  return cachedConfig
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
