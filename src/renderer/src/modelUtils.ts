import type { AgyModelEntry, LaunchProfile } from '@shared/types'

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh'

export interface ModelCatalogItem {
  baseId: string
  label: string
  hint?: string
  efforts: EffortLevel[]
  defaultEffort?: EffortLevel
}

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: 'Low',
  medium: 'Med',
  high: 'High',
  xhigh: 'XHigh'
}

export const AGY_MODEL_CATALOG: ModelCatalogItem[] = [
  {
    baseId: 'gemini-4-hydrogen',
    label: 'Gemini Hydrogen',
    hint: 'Szybki i lekki',
    efforts: ['low', 'medium', 'high', 'xhigh'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'gemini-helium',
    label: 'Gemini Helium',
    hint: 'Nowy szybki model',
    efforts: ['low', 'medium', 'high', 'xhigh'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'gemini-4-carbon',
    label: 'Gemini Carbon',
    hint: 'Zbalansowany',
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'gemini-4-neon',
    label: 'Gemini Neon',
    hint: 'Najwyższa jakość',
    efforts: ['low', 'medium', 'high', 'xhigh'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'gemini-pro-orchestrator-neon',
    label: 'Orchestrator (Neon)',
    hint: 'Orkiestracja',
    efforts: []
  },
  {
    baseId: 'gemini-pro-orchestrator',
    label: 'Orchestrator (Carbon)',
    hint: 'Orkiestracja',
    efforts: []
  },
  {
    baseId: 'claude-sonnet-5-5',
    label: 'Claude Sonnet 5.5',
    hint: 'Anthropic via agy',
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'claude-opus-5-5',
    label: 'Claude Opus 5.5',
    hint: 'Anthropic via agy',
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium'
  }
]

export const CLAUDE_MODEL_CATALOG: ModelCatalogItem[] = [
  {
    baseId: 'sonnet',
    label: 'Claude Sonnet',
    hint: 'Szybki i dokładny',
    efforts: []
  },
  {
    baseId: 'opus',
    label: 'Claude Opus',
    hint: 'Złożone zadania',
    efforts: []
  },
  {
    baseId: 'haiku',
    label: 'Claude Haiku',
    hint: 'Ultra szybki',
    efforts: []
  },
  {
    baseId: 'sonnet[1m]',
    label: 'Claude Sonnet 1M',
    hint: 'Kontekst 1M tokenów',
    efforts: []
  }
]

export const CODEX_MODEL_CATALOG: ModelCatalogItem[] = [
  {
    baseId: 'gpt-5.4',
    label: 'GPT-5.4',
    hint: 'Główny model',
    efforts: ['low', 'medium', 'high', 'xhigh'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'gpt-5.3-codex',
    label: 'GPT-5.3 Codex',
    hint: 'Specjalistyczny kod',
    efforts: ['low', 'medium', 'high', 'xhigh'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'o3',
    label: 'o3',
    hint: 'Rozumowanie',
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium'
  },
  {
    baseId: 'o4-mini',
    label: 'o4-mini',
    hint: 'Lekki i szybki',
    efforts: ['low', 'medium', 'high'],
    defaultEffort: 'medium'
  }
]

const EFFORT_ORDER: EffortLevel[] = ['low', 'medium', 'high', 'xhigh']

function hintForAgyBase(baseId: string): string | undefined {
  const known = AGY_MODEL_CATALOG.find((c) => c.baseId === baseId)
  if (known?.hint) return known.hint
  if (/orchestrator/i.test(baseId)) return 'Orkiestracja'
  if (/claude/i.test(baseId)) return 'Anthropic via agy'
  return 'Model Gemini (agy)'
}

export function buildAgyCatalogFromEntries(entries: AgyModelEntry[]): ModelCatalogItem[] {
  if (!entries || entries.length === 0) return AGY_MODEL_CATALOG

  const groups = new Map<
    string,
    { baseId: string; label: string; efforts: Set<EffortLevel> }
  >()

  for (const entry of entries) {
    const id = entry.id.trim()
    if (!id) continue
    const effortMatch = id.match(/-(low|medium|high|xhigh)$/i)
    const baseId = effortMatch ? id.slice(0, -effortMatch[0].length) : id
    const cleanLabel = entry.label
      .replace(/\s*\((?:none|low|medium|high|xhigh|max)\)$/i, '')
      .trim()

    let group = groups.get(baseId)
    if (!group) {
      group = { baseId, label: cleanLabel || baseId, efforts: new Set<EffortLevel>() }
      groups.set(baseId, group)
    }
    if (effortMatch) {
      group.efforts.add(effortMatch[1].toLowerCase() as EffortLevel)
    }
  }

  const orderScore = (baseId: string): number => {
    if (/hydrogen/i.test(baseId)) return 0
    if (/helium/i.test(baseId)) return 1
    if (/carbon/i.test(baseId)) return 2
    if (/neon/i.test(baseId) && !/orchestrator/i.test(baseId)) return 3
    if (/orchestrator/i.test(baseId)) return 4
    if (/claude-sonnet/i.test(baseId)) return 5
    if (/claude-opus/i.test(baseId)) return 6
    return 7
  }

  const items: ModelCatalogItem[] = Array.from(groups.values()).map((g) => {
    const efforts = EFFORT_ORDER.filter((e) => g.efforts.has(e))
    const defaultEffort: EffortLevel | undefined = efforts.includes('medium')
      ? 'medium'
      : efforts[0]
    return {
      baseId: g.baseId,
      label: g.label,
      hint: hintForAgyBase(g.baseId),
      efforts,
      defaultEffort
    }
  })

  items.sort((a, b) => orderScore(a.baseId) - orderScore(b.baseId))
  return items.length > 0 ? items : AGY_MODEL_CATALOG
}

export function getCatalogForProfile(
  profile: LaunchProfile,
  customAgyCatalog?: ModelCatalogItem[]
): ModelCatalogItem[] {
  if (profile === 'agy' || profile === 'agy-remote') {
    return customAgyCatalog && customAgyCatalog.length > 0 ? customAgyCatalog : AGY_MODEL_CATALOG
  }
  if (profile === 'claude') return CLAUDE_MODEL_CATALOG
  if (profile === 'codex') return CODEX_MODEL_CATALOG
  return []
}

export function formatModelAndEffort(raw?: string): { label: string; effort?: string } | null {
  if (!raw || raw.toLowerCase() === 'auto') return null
  const trimmed = raw.trim()

  // Style 1: "Gemini 4 Hydrogen (Medium)"
  const parenMatch = trimmed.match(/^(.+?)\s*\((none|low|medium|high|xhigh|max)\)$/i)
  if (parenMatch) {
    const base = parenMatch[1].replace(/^gemini\s+/i, '').trim()
    const effort = parenMatch[2].toLowerCase()
    const shortEffort = effort === 'medium' ? 'med' : effort
    return { label: base, effort: shortEffort }
  }

  // Style 2: "gemini-4-neon-medium"
  const dashMatch = trimmed.match(/^(.+?)-(none|low|medium|high|xhigh|max)$/i)
  if (dashMatch) {
    const base = dashMatch[1]
      .replace(/^gemini-/i, '')
      .replace(/^claude-/, '')
      .trim()
    const effort = dashMatch[2].toLowerCase()
    const shortEffort = effort === 'medium' ? 'med' : effort
    return { label: base, effort: shortEffort }
  }

  if (trimmed === 'gemini-pro-orchestrator-neon') {
    return { label: 'orch-neon' }
  }
  if (trimmed === 'gemini-pro-orchestrator') {
    return { label: 'orch-carbon' }
  }

  return {
    label: trimmed
      .replace(/^(gemini|claude)[-\s]+/i, '')
      .replace(/-\d{8}$/, '')
  }
}

export function parseModelSelection(
  profile: LaunchProfile,
  rawModel?: string,
  customAgyCatalog?: ModelCatalogItem[]
): { baseId: string; effort: EffortLevel } {
  const catalog = getCatalogForProfile(profile, customAgyCatalog)
  const fallback = catalog[0]
  if (!rawModel || rawModel.toLowerCase() === 'auto') {
    return {
      baseId: fallback?.baseId ?? '',
      effort: fallback?.defaultEffort ?? 'medium'
    }
  }

  const normalized = rawModel.trim().toLowerCase()
  const effortMatch = normalized.match(/-(low|medium|high|xhigh)$/)
  const parsedEffort = (effortMatch?.[1] as EffortLevel | undefined) ?? 'medium'
  const baseCandidate = effortMatch ? normalized.slice(0, -effortMatch[0].length) : normalized

  const matched =
    catalog.find((item) => item.baseId === normalized) ??
    catalog.find((item) => item.baseId === baseCandidate) ??
    catalog.find((item) => normalized.includes(item.baseId))

  if (matched) {
    const effort = matched.efforts.includes(parsedEffort)
      ? parsedEffort
      : (matched.defaultEffort ?? 'medium')
    return { baseId: matched.baseId, effort }
  }

  return {
    baseId: fallback?.baseId ?? baseCandidate,
    effort: fallback?.defaultEffort ?? parsedEffort
  }
}

export function buildModelId(
  profile: LaunchProfile,
  baseId: string,
  effort: EffortLevel,
  customAgyCatalog?: ModelCatalogItem[]
): string {
  const catalog = getCatalogForProfile(profile, customAgyCatalog)
  const item = catalog.find((c) => c.baseId === baseId)
  if (!item || item.efforts.length === 0) return baseId
  const validEffort = item.efforts.includes(effort) ? effort : (item.defaultEffort ?? item.efforts[0])
  if (profile === 'agy' || profile === 'agy-remote') {
    return `${baseId}-${validEffort}`
  }
  return baseId
}
