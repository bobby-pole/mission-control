import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Sparkles, Trash2 } from 'lucide-react'
import type {
  CustomBackgroundItem,
  HistoricalSession,
  LaunchProfile,
  ProjectEntry,
  RemoteControlStatus,
  UsageQuotaSnapshot
} from '@shared/types'
import {
  loadAppearance,
  saveAppearance,
  TERMINAL_FONT_MAP,
  UI_FONT_MAP,
  type AppearanceSettings
} from './appearance'
import { I18nProvider } from './i18n'
import { translate } from '@shared/i18n'
import bgApolloEarth from './assets/bg-apollo-earth.jpg'
import bgLunarLight from './assets/bg-lunar-light.jpg'
import { AppearanceModal } from './components/AppearanceModal'
import { ApplyPresetModal } from './components/ApplyPresetModal'
import { CollapsedStrip } from './components/CollapsedStrip'
import { CommandPaletteModal } from './components/CommandPaletteModal'
import { ConfirmCloseModal } from './components/ConfirmCloseModal'
import { FlightControlRoom, type FlightRoomPlacement } from './components/FlightControlRoom'
import type { FlightStationData } from './components/flightControl/engine'
import { HandoffModal } from './components/HandoffModal'
import { IdeTabsBar } from './components/IdeTabsBar'
import { NewTerminalModal } from './components/NewTerminalModal'
import { RemoteQrModal } from './components/RemoteQrModal'
import { SavePresetModal } from './components/SavePresetModal'
import { SessionHistorySidebar } from './components/SessionHistorySidebar'
import {
  AGY_MODEL_CATALOG,
  buildAgyCatalogFromEntries,
  type ModelCatalogItem
} from './modelUtils'
import { TerminalCard, type TerminalSession, type WindowRect } from './components/TerminalCard'
import { TopBar, type GridColumns, type WorkspaceLayoutMode } from './components/TopBar'
import {
  WelcomeScreen,
  type LastWorkspaceSnapshot
} from './components/WelcomeScreen'
import { loadPresets, savePresets, type WorkspacePreset } from './presets'
import { playQuindarBeep, playTelemetryPing, playUiClick } from './soundEngine'
import { resolveTerminalPalette } from './theme'

const LAST_WORKSPACE_STORAGE_KEY = 'mission-control:last-workspace'

function loadLastWorkspace(): LastWorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(LAST_WORKSPACE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LastWorkspaceSnapshot
    if (!Array.isArray(parsed.sessions) || parsed.sessions.length === 0) return null
    return parsed
  } catch {
    return null
  }
}

const SESSION_MODELS_STORAGE_KEY = 'mission-control:session-models-v1'

function loadSessionModels(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SESSION_MODELS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function extractConversationIdFromTranscript(transcriptPath?: string): string | undefined {
  if (!transcriptPath) return undefined
  const agyMatch = transcriptPath.match(/\/brain\/([0-9a-f-]{36})\//i)
  if (agyMatch) return agyMatch[1]
  const claudeMatch = transcriptPath.match(/\/([0-9a-f-]{36})\.jsonl$/i)
  if (claudeMatch) return claudeMatch[1]
  return undefined
}

function buildDormantSessions(snapshot: LastWorkspaceSnapshot | null): TerminalSession[] {
  if (!snapshot || !Array.isArray(snapshot.sessions) || snapshot.sessions.length === 0) return []
  return snapshot.sessions.map((item, idx) => {
    const offset = (idx % 6) * 28
    return {
      id: crypto.randomUUID(),
      title: item.title,
      cwd: item.cwd,
      profile: item.profile,
      customCommand: item.customCommand,
      resumeConversationId: item.resumeConversationId,
      transcriptPath: item.transcriptPath,
      contextPercent: item.contextPercent,
      modelName: item.modelName,
      resumeSummary: item.resumeSummary,
      savedBufferTail: item.savedBufferTail,
      ptyGeneration: 0,
      collapsed: false,
      isActiveOutput: false,
      exited: true,
      dormant: true,
      agentStatus: 'idle',
      unreadAlert: false,
      rect: {
        x: 16 + offset,
        y: 16 + offset,
        width: 640,
        height: 440,
        zIndex: idx + 1
      }
    }
  })
}

export function App(): React.JSX.Element {
  const [projects, setProjects] = useState<ProjectEntry[]>([])
  const [projectsError, setProjectsError] = useState<string | undefined>(undefined)
  const [homeDir, setHomeDir] = useState<string>('')
  const initialSnapshotRef = useRef<LastWorkspaceSnapshot | null | undefined>(undefined)
  if (initialSnapshotRef.current === undefined) {
    initialSnapshotRef.current = loadLastWorkspace()
  }
  const [sessions, setSessions] = useState<TerminalSession[]>(() =>
    buildDormantSessions(initialSnapshotRef.current ?? null)
  )
  const [lastWorkspace, setLastWorkspace] = useState<LastWorkspaceSnapshot | null>(
    () => initialSnapshotRef.current ?? null
  )
  const [presets, setPresets] = useState<WorkspacePreset[]>(() => loadPresets())
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => loadAppearance())
  const [customBackgrounds, setCustomBackgrounds] = useState<CustomBackgroundItem[]>([])
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false)
  const [layoutMode, setLayoutMode] = useState<WorkspaceLayoutMode>('ide')
  const [gridColSplit, setGridColSplit] = useState<number>(50)
  const [gridRowSplit, setGridRowSplit] = useState<number>(50)
  const gridCols: GridColumns = 2
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(() => sessions[0]?.id ?? null)
  const [isNewModalOpen, setIsNewModalOpen] = useState(false)
  const [isPaletteOpen, setIsPaletteOpen] = useState(false)
  const [isSavePresetOpen, setIsSavePresetOpen] = useState(false)
  const [pendingApplyPreset, setPendingApplyPreset] = useState<WorkspacePreset | null>(null)
  const [pendingCloseId, setPendingCloseId] = useState<string | null>(null)
  const [pendingHideHistory, setPendingHideHistory] = useState<{
    id: string
    title: string
    hasOpenTab: boolean
  } | null>(null)
  const [handoffTarget, setHandoffTarget] = useState<{
    sessionId: string
    closeAfterSave: boolean
  } | null>(null)
  const [handoffMinimized, setHandoffMinimized] = useState(false)
  const [remoteQrSessionId, setRemoteQrSessionId] = useState<string | null>(null)
  const [remoteStatus, setRemoteStatus] = useState<RemoteControlStatus>({
    running: false,
    raw: ''
  })
  const [remoteBusy, setRemoteBusy] = useState(false)
  const [usageQuota, setUsageQuota] = useState<UsageQuotaSnapshot | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [defaultAgyModel, setDefaultAgyModel] = useState<string | null>(null)
  const [agyModelCatalog, setAgyModelCatalog] = useState<ModelCatalogItem[]>(AGY_MODEL_CATALOG)
  const sessionModelsRef = useRef<Record<string, string>>(loadSessionModels())
  const [flightRoomPlacement, setFlightRoomPlacement] = useState<FlightRoomPlacement>(() => {
    try {
      const saved = localStorage.getItem('mission-control:flight-room')
      if (saved === 'hidden' || saved === 'floating' || saved === 'dock' || saved === 'grid') {
        return saved
      }
    } catch {
      // ignore
    }
    return 'floating'
  })
  const [flightDockHeight, setFlightDockHeight] = useState<number>(210)
  const [layoutVersion, setLayoutVersion] = useState(0)
  const [historySessions, setHistorySessions] = useState<HistoricalSession[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyCollapsed, setHistoryCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mission-control:history-collapsed') === '1'
    } catch {
      return false
    }
  })
  const [customSessionTitles, setCustomSessionTitles] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('mission-control:session-titles-v1')
      return raw ? (JSON.parse(raw) as Record<string, string>) : {}
    } catch {
      return {}
    }
  })
  const [hiddenHistoryIds, setHiddenHistoryIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('mission-control:hidden-history-v1')
      return raw ? (JSON.parse(raw) as string[]) : []
    } catch {
      return []
    }
  })
  const [compactingTargetId, setCompactingTargetId] = useState<string | null>(null)
  const [summarizingIds, setSummarizingIds] = useState<Record<string, boolean>>({})
  const [quitProgress, setQuitProgress] = useState<{ done: number; total: number } | null>(null)
  const autoSummarizedRef = useRef<Set<string>>(new Set())
  const quitCancelledRef = useRef(false)
  const [toast, setToast] = useState<{
    sessionId: string
    title: string
    status: 'needs_input' | 'done' | 'error'
    message?: string
  } | null>(null)

  const activityTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const lastUserKeyAtRef = useRef<Map<string, number>>(new Map())
  const readAckTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const doneAtRef = useRef<Map<string, number>>(new Map())
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const workspaceRef = useRef<HTMLDivElement | null>(null)
  const nextZRef = useRef<number>(10)
  const sessionsRef = useRef<TerminalSession[]>(sessions)
  const focusedIdRef = useRef<string | null>(focusedId)
  const selectedIdRef = useRef<string | null>(selectedId)
  const soundEnabledRef = useRef<boolean>(appearance.soundEnabled)

  sessionsRef.current = sessions
  focusedIdRef.current = focusedId
  selectedIdRef.current = selectedId
  soundEnabledRef.current = appearance.soundEnabled

  useEffect(() => {
    if (!isNewModalOpen) return
    void window.missionControl.listProjects().then((res) => {
      setProjects(res.projects)
      setProjectsError(res.error)
      setHomeDir(res.homeDir)
    })
  }, [isNewModalOpen])

  useEffect(() => {
    void window.missionControl.listProjects().then((res) => {
      setProjects(res.projects)
      setProjectsError(res.error)
      setHomeDir(res.homeDir)
    })

    void window.missionControl.listCustomBackgrounds().then((items) => {
      setCustomBackgrounds(items)
    })

    // Sync initial language from config file if renderer has no saved preference yet
    void window.missionControl.getAppLanguage().then((cfgLang) => {
      setAppearance((prev) => {
        try {
          const raw = localStorage.getItem('mission-control:appearance-v1')
          if (raw) {
            const parsed = JSON.parse(raw) as { language?: string }
            if (parsed.language === 'en' || parsed.language === 'pl') return prev
          }
        } catch {
          // ignore
        }
        if (prev.language === cfgLang) return prev
        const next = { ...prev, language: cfgLang }
        saveAppearance(next)
        return next
      })
    })

    void window.missionControl.getDefaultAgyModel().then((model) => {
      setDefaultAgyModel(model)
      if (model) {
        setSessions((prev) =>
          prev.map((s) =>
            !s.modelName && (s.profile === 'agy' || s.profile === 'agy-remote')
              ? { ...s, modelName: model }
              : s
          )
        )
      }
    })

    void window.missionControl.getAgyModels().then((entries) => {
      if (entries && entries.length > 0) {
        setAgyModelCatalog(buildAgyCatalogFromEntries(entries))
      }
    })

    const refreshUsage = (): void => {
      setUsageLoading(true)
      void window.missionControl
        .getUsageQuota()
        .then((q) => setUsageQuota(q))
        .finally(() => setUsageLoading(false))
    }
    refreshUsage()
    const usageInterval = setInterval(refreshUsage, 180_000)

    const refreshRemote = (): void => {
      void window.missionControl.getRemoteStatus().then((status) => {
        setRemoteStatus(status)
      })
    }
    refreshRemote()
    const remoteInterval = setInterval(refreshRemote, 20_000)

    return () => {
      clearInterval(remoteInterval)
      clearInterval(usageInterval)
      for (const timer of activityTimersRef.current.values()) {
        clearTimeout(timer)
      }
      activityTimersRef.current.clear()
      for (const timer of typingTimersRef.current.values()) {
        clearTimeout(timer)
      }
      typingTimersRef.current.clear()
      for (const timer of readAckTimersRef.current.values()) {
        clearTimeout(timer)
      }
      readAckTimersRef.current.clear()
    }
  }, [])

  const bumpLayout = useCallback(() => {
    setLayoutVersion((v) => v + 1)
  }, [])

  // Persist last non-empty layout so open tabs can be restored as dormant cards on next app launch
  useEffect(() => {
    if (sessions.length === 0) return
    const snapshot: LastWorkspaceSnapshot = {
      savedAt: Date.now(),
      gridCols,
      sessions: sessions.map((s) => ({
        title: s.title,
        cwd: s.cwd,
        profile: s.profile,
        customCommand: s.customCommand,
        collapsed: s.collapsed,
        resumeConversationId:
          s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath),
        transcriptPath: s.transcriptPath,
        contextPercent: s.contextPercent,
        modelName: s.modelName,
        resumeSummary: s.resumeSummary,
        savedBufferTail: s.savedBufferTail
      }))
    }
    setLastWorkspace(snapshot)
    try {
      localStorage.setItem(LAST_WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot))
    } catch {
      // Ignore storage quota errors
    }
  }, [sessions, gridCols])

  const handleRestoreLastWorkspace = useCallback(
    (snapshot: LastWorkspaceSnapshot) => {
      const restored: TerminalSession[] = snapshot.sessions.map((item) => ({
        id: crypto.randomUUID(),
        title: item.title,
        cwd: item.cwd,
        profile: item.profile,
        customCommand: item.customCommand,
        collapsed: item.collapsed,
        isActiveOutput: false,
        exited: false,
        agentStatus: 'idle',
        unreadAlert: false
      }))
      setLayoutMode(snapshot.gridCols === 2 ? 'grid-2' : 'ide')
      setFocusedId(null)
      setSessions(restored)
      const firstOpen = restored.find((s) => !s.collapsed) ?? restored[0]
      setSelectedId(firstOpen?.id ?? null)
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleClearLastWorkspace = useCallback(() => {
    setLastWorkspace(null)
    try {
      localStorage.removeItem(LAST_WORKSPACE_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const handleSavePreset = useCallback(
    (name: string) => {
      if (sessionsRef.current.length === 0) return
      const nextPreset: WorkspacePreset = {
        id: crypto.randomUUID(),
        name,
        savedAt: Date.now(),
        gridCols,
        sessions: sessionsRef.current.map((s) => ({
          title: s.title,
          cwd: s.cwd,
          profile: s.profile,
          customCommand: s.customCommand,
          collapsed: s.collapsed
        }))
      }
      setPresets((prev) => {
        const withoutSameName = prev.filter(
          (p) => p.name.toLowerCase() !== name.toLowerCase()
        )
        const updated = [nextPreset, ...withoutSameName]
        savePresets(updated)
        return updated
      })
    },
    [gridCols]
  )

  const handleDeletePreset = useCallback((id: string) => {
    setPresets((prev) => {
      const updated = prev.filter((p) => p.id !== id)
      savePresets(updated)
      return updated
    })
  }, [])

  const applyPresetReplace = useCallback(
    (preset: WorkspacePreset) => {
      for (const s of sessionsRef.current) {
        void window.missionControl.killPty(s.id)
      }
      const nextSessions: TerminalSession[] = preset.sessions.map((item) => ({
        id: crypto.randomUUID(),
        title: item.title,
        cwd: item.cwd,
        profile: item.profile,
        customCommand: item.customCommand,
        collapsed: item.collapsed,
        isActiveOutput: false,
        exited: false,
        agentStatus: 'idle',
        unreadAlert: false
      }))
      setLayoutMode(preset.gridCols === 2 ? 'grid-2' : 'ide')
      setFocusedId(null)
      setSessions(nextSessions)
      const firstOpen = nextSessions.find((s) => !s.collapsed) ?? nextSessions[0]
      setSelectedId(firstOpen?.id ?? null)
      setPendingApplyPreset(null)
      bumpLayout()
    },
    [bumpLayout]
  )

  const applyPresetAppend = useCallback(
    (preset: WorkspacePreset) => {
      const added: TerminalSession[] = preset.sessions.map((item) => ({
        id: crypto.randomUUID(),
        title: item.title,
        cwd: item.cwd,
        profile: item.profile,
        customCommand: item.customCommand,
        collapsed: item.collapsed,
        isActiveOutput: false,
        exited: false,
        agentStatus: 'idle',
        unreadAlert: false
      }))
      setSessions((prev) => [...prev, ...added])
      const firstOpen = added.find((s) => !s.collapsed) ?? added[0]
      if (firstOpen) setSelectedId(firstOpen.id)
      setPendingApplyPreset(null)
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleRequestApplyPreset = useCallback(
    (preset: WorkspacePreset) => {
      if (sessionsRef.current.length === 0) {
        applyPresetReplace(preset)
      } else {
        setPendingApplyPreset(preset)
      }
    },
    [applyPresetReplace]
  )

  const handleToggleRemote = useCallback(async () => {
    if (remoteBusy) return
    setRemoteBusy(true)
    try {
      const next = remoteStatus.running
        ? await window.missionControl.stopRemoteControl()
        : await window.missionControl.startRemoteControl('mac-studio')
      setRemoteStatus(next)
    } finally {
      setRemoteBusy(false)
    }
  }, [remoteBusy, remoteStatus.running])

  const updateAppearance = useCallback((next: AppearanceSettings) => {
    setAppearance((prev) => {
      if (prev.language !== next.language) {
        void window.missionControl.setAppLanguage(next.language)
      }
      return next
    })
    saveAppearance(next)
  }, [])

  const handleAddCustomBackground = useCallback(async () => {
    const added = await window.missionControl.addCustomBackground()
    if (!added) return
    setCustomBackgrounds((prev) => [added, ...prev])
    setAppearance((prev) => {
      const next = { ...prev, background: added.id }
      saveAppearance(next)
      return next
    })
  }, [])

  const handleDeleteCustomBackground = useCallback(async (id: string) => {
    await window.missionControl.deleteCustomBackground(id)
    setCustomBackgrounds((prev) => prev.filter((item) => item.id !== id))
    setAppearance((prev) => {
      if (prev.background !== id) return prev
      const next = { ...prev, background: 'theme-default' }
      saveAppearance(next)
      return next
    })
  }, [])

  const handleUpdateRect = useCallback((id: string, rect: WindowRect) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, rect } : s)))
  }, [])

  const handleBringToFront = useCallback((id: string) => {
    const z = ++nextZRef.current
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s
        const current = s.rect ?? { x: 16, y: 16, width: 640, height: 420, zIndex: z }
        return { ...s, rect: { ...current, zIndex: z } }
      })
    )
  }, [])

  const handleDragSwap = useCallback(
    (sourceId: string, targetId: string) => {
      setSessions((prev) => {
        const fromIdx = prev.findIndex((s) => s.id === sourceId)
        const toIdx = prev.findIndex((s) => s.id === targetId)
        if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev
        const copy = [...prev]
        const [moved] = copy.splice(fromIdx, 1)
        copy.splice(toIdx, 0, moved)
        return copy
      })
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleTitlebarDoubleClick = useCallback(
    (id: string) => {
      // In Grid mode: toggle spanning across full width (filling empty corner space)
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, expandedSpan: !s.expandedSpan } : s))
      )
      bumpLayout()
    },
    [bumpLayout]
  )

  const startGridColResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    const bounds = workspaceRef.current?.getBoundingClientRect()
    if (!bounds || bounds.width < 200) return

    const onMove = (ev: MouseEvent): void => {
      const pct = ((ev.clientX - bounds.left) / bounds.width) * 100
      const clamped = Math.min(78, Math.max(22, pct))
      setGridColSplit(Math.abs(clamped - 50) < 2 ? 50 : Math.round(clamped))
    }
    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [])

  const startGridRowResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    const bounds = workspaceRef.current?.getBoundingClientRect()
    if (!bounds || bounds.height < 200) return

    const onMove = (ev: MouseEvent): void => {
      const pct = ((ev.clientY - bounds.top) / bounds.height) * 100
      const clamped = Math.min(78, Math.max(22, pct))
      setGridRowSplit(Math.abs(clamped - 50) < 2 ? 50 : Math.round(clamped))
    }
    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [])

  const handleSetLayoutMode = useCallback(
    (mode: WorkspaceLayoutMode) => {
      setLayoutMode(mode)
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleChangeFlightRoom = useCallback(
    (next: FlightRoomPlacement) => {
      setFlightRoomPlacement(next)
      try {
        localStorage.setItem('mission-control:flight-room', next)
      } catch {
        // ignore
      }
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleRefreshUsage = useCallback(() => {
    setUsageLoading(true)
    void window.missionControl
      .getUsageQuota()
      .then((q) => setUsageQuota(q))
      .finally(() => setUsageLoading(false))
  }, [])

  const saveSessionModel = useCallback((convId: string | undefined, modelName: string | undefined) => {
    if (!convId || !modelName || modelName.toLowerCase() === 'auto') return
    if (sessionModelsRef.current[convId] === modelName) return
    sessionModelsRef.current = { ...sessionModelsRef.current, [convId]: modelName }
    try {
      localStorage.setItem(SESSION_MODELS_STORAGE_KEY, JSON.stringify(sessionModelsRef.current))
    } catch {
      // ignore storage errors
    }
  }, [])

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true)
    try {
      const items = await window.missionControl.listHistoricalSessions()
      const mergedItems = items.map((item) => {
        const persisted = sessionModelsRef.current[item.id]
        if (item.modelName && !persisted) {
          saveSessionModel(item.id, item.modelName)
        }
        return persisted ? { ...item, modelName: persisted } : item
      })
      setHistorySessions(mergedItems)
      // Sync latest contextPercent & modelName into open tabs matched by conversationId
      const byId = new Map<string, { contextPercent?: number; modelName?: string }>()
      for (const item of mergedItems) {
        if (item.contextPercent !== undefined || item.modelName) {
          byId.set(item.id, { contextPercent: item.contextPercent, modelName: item.modelName })
        }
      }
      if (byId.size > 0) {
        setSessions((prev) => {
          let changed = false
          const next = prev.map((s) => {
            const cid = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
            if (!cid) return s
            const latest = byId.get(cid)
            if (!latest) return s
            const nextCtx =
              latest.contextPercent !== undefined ? latest.contextPercent : s.contextPercent
            const nextModel = sessionModelsRef.current[cid] || latest.modelName || s.modelName
            if (nextCtx === s.contextPercent && nextModel === s.modelName) return s
            changed = true
            return { ...s, contextPercent: nextCtx, modelName: nextModel }
          })
          return changed ? next : prev
        })
      }
    } catch {
      // ignore history fetch errors
    } finally {
      setHistoryLoading(false)
    }
  }, [saveSessionModel])

  useEffect(() => {
    void refreshHistory()
  }, [refreshHistory])

  // Listen for Multi-Agent Mission Director spawn/cleanup events
  useEffect(() => {
    const unsubSpawn = window.missionControl.onDirectorSpawn((ev) => {
      if (soundEnabledRef.current) playUiClick('open')
      const nextSession: TerminalSession = {
        id: ev.workerId,
        title: ev.title,
        cwd: ev.cwd,
        profile: ev.profile,
        isWorker: true,
        parentSessionId: ev.parentSessionId,
        branchName: ev.branchName,
        worktreePath: ev.worktreePath,
        ptyGeneration: 0,
        collapsed: false,
        isActiveOutput: false,
        exited: false,
        agentStatus: 'working',
        unreadAlert: false
      }
      setSessions((prev) => [...prev, nextSession])
      bumpLayout()

      // Inject worker task prompt after CLI initializes (send Enter 180ms after bracketed paste)
      if (ev.prompt) {
        setTimeout(() => {
          window.missionControl.writePty(ev.workerId, `\x1b[200~${ev.prompt}\x1b[201~`)
          setTimeout(() => {
            window.missionControl.writePty(ev.workerId, '\r')
          }, 180)
        }, 2400)
      }
    })

    const unsubCleanup = window.missionControl.onDirectorCleanup((workerId) => {
      void window.missionControl.killPty(workerId)
      setSessions((prev) => prev.filter((s) => s.id !== workerId))
      setFocusedId((prev) => (prev === workerId ? null : prev))
      setSelectedId((prev) => (prev === workerId ? null : prev))
      bumpLayout()
    })

    return () => {
      unsubSpawn()
      unsubCleanup()
    }
  }, [bumpLayout])

  const handleInjectDirector = useCallback((sessionId: string) => {
    const instruction = [
      'Działasz jako Mission Director w Mission Control. Możesz delegować podzadania do równoległych agentów w izolowanych git worktree za pomocą CLI `mc-director`:',
      '- Odpalenie workera: `mc-director spawn --title "Krótki tytuł" --prompt "Szczegółowe zadanie do wykonania"`',
      '- Sprawdzenie / czekanie na wynik: `mc-director status --wait`',
      '- Scalenie zmian workera: `mc-director merge <workerId>`',
      '',
      'Zadanie do rozdzielenia na workery: '
    ].join('\n')
    window.missionControl.writePty(sessionId, `\x1b[200~${instruction}\x1b[201~`)
    setSelectedId(sessionId)
  }, [])

  const handleMergeWorker = useCallback(async (workerId: string) => {
    const res = await window.missionControl.mergeWorker(workerId, true)
    if (!res.ok) {
      setToast({
        sessionId: workerId,
        title: 'Merge konflikty / błąd',
        status: 'error',
        message: res.conflicts?.length
          ? `${res.message} (${res.conflicts.join(', ')})`
          : res.message
      })
    } else {
      setToast({
        sessionId: workerId,
        title: 'Worker scalony',
        status: 'done',
        message: res.message
      })
    }
  }, [])

  const handleCleanupWorker = useCallback(async (workerId: string) => {
    await window.missionControl.cleanupWorker(workerId)
  }, [])

  const handleToggleHistory = useCallback(() => {
    setHistoryCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('mission-control:history-collapsed', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
    bumpLayout()
  }, [bumpLayout])

  const handleCreateTerminal = useCallback(
    (opts: {
      title: string
      cwd: string
      profile: LaunchProfile
      customCommand?: string
      resumeConversationId?: string
      continueLatest?: boolean
      autoCompact?: boolean
    }) => {
      if (soundEnabledRef.current) playUiClick('open')
      const id = crypto.randomUUID()
      const idx = sessionsRef.current.length
      const offset = (idx % 6) * 28
      const initialModel =
        (opts.profile === 'agy' || opts.profile === 'agy-remote') && defaultAgyModel
          ? defaultAgyModel
          : undefined
      const nextSession: TerminalSession = {
        id,
        title: opts.title,
        cwd: opts.cwd,
        profile: opts.profile,
        customCommand: opts.customCommand,
        resumeConversationId: opts.resumeConversationId,
        continueLatest: opts.continueLatest,
        autoCompact: opts.autoCompact,
        ptyGeneration: 0,
        collapsed: false,
        isActiveOutput: false,
        exited: false,
        agentStatus: 'idle',
        unreadAlert: false,
        modelName: initialModel,
        rect: {
          x: 16 + offset,
          y: 16 + offset,
          width: 640,
          height: 440,
          zIndex: ++nextZRef.current
        }
      }
      setSessions((prev) => [...prev, nextSession])
      setSelectedId(id)
      if (focusedId) {
        setFocusedId(id)
      }
      bumpLayout()
      return id
    },
    [focusedId, defaultAgyModel, bumpLayout]
  )

  const closeSessionNow = useCallback(
    (id: string) => {
      const timer = activityTimersRef.current.get(id)
      if (timer) {
        clearTimeout(timer)
        activityTimersRef.current.delete(id)
      }
      const typingTimer = typingTimersRef.current.get(id)
      if (typingTimer) {
        clearTimeout(typingTimer)
        typingTimersRef.current.delete(id)
      }
      lastUserKeyAtRef.current.delete(id)
      const readTimer = readAckTimersRef.current.get(id)
      if (readTimer) {
        clearTimeout(readTimer)
        readAckTimersRef.current.delete(id)
      }
      doneAtRef.current.delete(id)
      const closingTarget = sessionsRef.current.find((s) => s.id === id)
      if (!closingTarget?.dormant) {
        void window.missionControl.killPty(id)
      }
      if (closingTarget?.isWorker) {
        void window.missionControl.cleanupWorker(id)
      }
      const remaining = sessionsRef.current.filter((s) => s.id !== id)
      sessionsRef.current = remaining
      if (remaining.length === 0) {
        try {
          localStorage.removeItem(LAST_WORKSPACE_STORAGE_KEY)
        } catch {
          // ignore
        }
      }
      setSessions(remaining)
      setFocusedId((prev) => (prev === id ? null : prev))
      setSelectedId((prev) => {
        if (prev !== id) return prev
        const nextVisible = remaining.find((s) => !s.collapsed) ?? remaining[0]
        return nextVisible?.id ?? null
      })
      setPendingCloseId((prev) => (prev === id ? null : prev))
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleRequestClose = useCallback(
    async (id: string) => {
      const target = sessions.find((s) => s.id === id)
      if (!target) return
      if (target.exited) {
        closeSessionNow(id)
        return
      }
      const hasChild = await window.missionControl.hasActiveChild(id)
      if (hasChild) {
        setPendingCloseId(id)
      } else {
        closeSessionNow(id)
      }
    },
    [sessions, closeSessionNow]
  )

  const handleCollapse = useCallback(
    (id: string) => {
      if (soundEnabledRef.current) playUiClick('collapse')
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, collapsed: true } : s)))
      setFocusedId((prev) => (prev === id ? null : prev))
      bumpLayout()
    },
    [bumpLayout]
  )

  const acknowledgeSession = useCallback((id: string) => {
    const existingReadTimer = readAckTimersRef.current.get(id)
    if (existingReadTimer) {
      clearTimeout(existingReadTimer)
      readAckTimersRef.current.delete(id)
    }
    doneAtRef.current.delete(id)
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s
        if (!s.unreadAlert && s.agentStatus !== 'done') return s
        return {
          ...s,
          unreadAlert: false,
          agentStatus: s.agentStatus === 'done' ? 'idle' : s.agentStatus
        }
      })
    )
  }, [])

  const scheduleReadAcknowledge = useCallback(
    (id: string) => {
      const existing = readAckTimersRef.current.get(id)
      if (existing) clearTimeout(existing)
      const timer = setTimeout(() => {
        readAckTimersRef.current.delete(id)
        acknowledgeSession(id)
      }, 1600)
      readAckTimersRef.current.set(id, timer)
    },
    [acknowledgeSession]
  )

  const handleSelectHistoricalSession = useCallback(
    (item: HistoricalSession) => {
      // If this historical conversation is already open in a tab, jump to it
      const existing = sessionsRef.current.find((s) => {
        const cid = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
        return cid === item.id
      })
      if (existing) {
        setSessions((prev) =>
          prev.map((s) => (s.id === existing.id ? { ...s, collapsed: false } : s))
        )
        setSelectedId(existing.id)
        if (focusedIdRef.current) setFocusedId(existing.id)
        bumpLayout()
        return
      }

      // Otherwise open it as a dormant tab so the user chooses Resume vs Compact + Resume inside the tab
      if (soundEnabledRef.current) playUiClick('open')
      const fallbackCwd = projects[0]?.path || homeDir
      const id = crypto.randomUUID()
      const idx = sessionsRef.current.length
      const offset = (idx % 6) * 28
      const nextSession: TerminalSession = {
        id,
        title: item.title,
        cwd: item.cwd || fallbackCwd,
        profile: item.source,
        resumeConversationId: item.id,
        transcriptPath: item.transcriptPath,
        contextPercent: item.contextPercent,
        modelName: sessionModelsRef.current[item.id] || item.modelName || undefined,
        ptyGeneration: 0,
        collapsed: false,
        isActiveOutput: false,
        exited: true,
        dormant: true,
        agentStatus: 'idle',
        unreadAlert: false,
        rect: {
          x: 16 + offset,
          y: 16 + offset,
          width: 640,
          height: 440,
          zIndex: ++nextZRef.current
        }
      }
      setSessions((prev) => [...prev, nextSession])
      setSelectedId(id)
      if (focusedIdRef.current) setFocusedId(id)
      bumpLayout()
    },
    [projects, homeDir, bumpLayout]
  )

  const handleResumeTab = useCallback(
    (sessionId: string) => {
      if (soundEnabledRef.current) playUiClick('open')
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s
          const convId = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
          return {
            ...s,
            dormant: false,
            exited: false,
            agentStatus: 'idle',
            isActiveOutput: false,
            resumeConversationId: convId,
            continueLatest: !convId,
            autoCompact: false,
            ptyGeneration: (s.ptyGeneration ?? 0) + 1
          }
        })
      )
      setSelectedId(sessionId)
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleSummarizeTab = useCallback(async (id: string) => {
    const target = sessionsRef.current.find((s) => s.id === id)
    if (!target) return
    setSummarizingIds((prev) => ({ ...prev, [id]: true }))
    try {
      const result = await window.missionControl.summarizeSession({
        sessionId: target.dormant || target.exited ? undefined : target.id,
        title: target.title,
        cwd: target.cwd,
        profile: target.profile,
        transcriptPath: target.transcriptPath,
        bufferText: target.savedBufferTail,
        timeoutMs: 12_000
      })
      if (result.ok && result.summary) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  resumeSummary: result.summary,
                  savedBufferTail: result.bufferText || s.savedBufferTail
                }
              : s
          )
        )
      } else if (result.bufferText) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === id ? { ...s, savedBufferTail: result.bufferText || s.savedBufferTail } : s
          )
        )
      }
    } finally {
      setSummarizingIds((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
    }
  }, [])

  // Auto-generate missing resume summary in background for dormant cards that have saved context
  useEffect(() => {
    const pending = sessions.filter(
      (s) =>
        s.dormant &&
        !s.resumeSummary &&
        !summarizingIds[s.id] &&
        !autoSummarizedRef.current.has(s.id) &&
        Boolean(s.transcriptPath || s.savedBufferTail)
    )
    if (pending.length === 0) return
    for (const s of pending.slice(0, 2)) {
      autoSummarizedRef.current.add(s.id)
      void handleSummarizeTab(s.id)
    }
  }, [sessions, summarizingIds, handleSummarizeTab])

  // Graceful app quit: save buffer tails immediately, generate short summaries in parallel with a timeout
  useEffect(() => {
    const unsubQuit = window.missionControl.onPrepareQuit(() => {
      quitCancelledRef.current = false
      const current = sessionsRef.current
      if (current.length === 0) {
        window.missionControl.confirmQuit()
        return
      }

      const persistSnapshot = (list: TerminalSession[]): void => {
        const snapshot: LastWorkspaceSnapshot = {
          savedAt: Date.now(),
          gridCols: layoutMode === 'grid-2' ? 2 : 1,
          sessions: list.map((s) => ({
            title: s.title,
            cwd: s.cwd,
            profile: s.profile,
            customCommand: s.customCommand,
            collapsed: s.collapsed,
            resumeConversationId:
              s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath),
            transcriptPath: s.transcriptPath,
            contextPercent: s.contextPercent,
            modelName: s.modelName,
            resumeSummary: s.resumeSummary,
            savedBufferTail: s.savedBufferTail
          }))
        }
        try {
          localStorage.setItem(LAST_WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot))
        } catch {
          // Ignore quota errors
        }
      }

      void (async () => {
        // 1. Immediately snapshot raw buffer tails for active sessions so context is never lost
        const withBuffers = await Promise.all(
          current.map(async (s) => {
            if (s.dormant || s.exited) return s
            try {
              const tail = await window.missionControl.getSessionBuffer(s.id, 180)
              return tail ? { ...s, savedBufferTail: tail } : s
            } catch {
              return s
            }
          })
        )
        persistSnapshot(withBuffers)

        const toSummarize = withBuffers.filter(
          (s) => !s.dormant && (Boolean(s.transcriptPath) || Boolean(s.savedBufferTail))
        )
        if (toSummarize.length === 0 || quitCancelledRef.current) {
          window.missionControl.confirmQuit()
          return
        }

        // 2. Summarize all active sessions in parallel with a hard 12s timeout
        let completed = 0
        const updatedList = [...withBuffers]
        setQuitProgress({ done: 0, total: toSummarize.length })

        await Promise.all(
          toSummarize.map(async (s) => {
            try {
              const result = await window.missionControl.summarizeSession({
                sessionId: s.exited ? undefined : s.id,
                title: s.title,
                cwd: s.cwd,
                profile: s.profile,
                transcriptPath: s.transcriptPath,
                bufferText: s.savedBufferTail,
                timeoutMs: 12_000
              })
              if (result.ok && result.summary) {
                const idx = updatedList.findIndex((item) => item.id === s.id)
                if (idx >= 0) {
                  updatedList[idx] = {
                    ...updatedList[idx],
                    resumeSummary: result.summary,
                    savedBufferTail: result.bufferText || updatedList[idx].savedBufferTail
                  }
                  persistSnapshot(updatedList)
                }
              }
            } catch {
              // Ignore per-session errors on quit; raw buffer tail is already saved
            } finally {
              completed += 1
              setQuitProgress({ done: completed, total: toSummarize.length })
            }
          })
        )

        persistSnapshot(updatedList)
        setQuitProgress(null)
        if (!quitCancelledRef.current) {
          window.missionControl.confirmQuit()
        }
      })()
    })

    return unsubQuit
  }, [layoutMode])

  const handleStartFreshTab = useCallback(
    (sessionId: string) => {
      if (soundEnabledRef.current) playUiClick('open')
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                dormant: false,
                exited: false,
                agentStatus: 'idle',
                isActiveOutput: false,
                resumeConversationId: undefined,
                continueLatest: false,
                autoCompact: false,
                ptyGeneration: (s.ptyGeneration ?? 0) + 1
              }
            : s
        )
      )
      setSelectedId(sessionId)
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleCompactAndResumeTab = useCallback(
    (sessionId: string) => {
      const target = sessionsRef.current.find((s) => s.id === sessionId)
      if (!target) return
      if (soundEnabledRef.current) playUiClick('open')

      if (!target.exited && !target.dormant) {
        // Active session: send /compact first, then Enter separately so slash-command menus resolve cleanly
        window.missionControl.writePty(sessionId, '/compact')
        setTimeout(() => {
          window.missionControl.writePty(sessionId, '\r')
        }, 200)
        setSelectedId(sessionId)
        return
      }

      // Exited or dormant session: resume the conversation and let PtyManager trigger /compact once TUI is ready
      const convId = target.resumeConversationId || extractConversationIdFromTranscript(target.transcriptPath)
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                dormant: false,
                exited: false,
                agentStatus: 'idle',
                isActiveOutput: false,
                resumeConversationId: convId,
                continueLatest: !convId,
                autoCompact: true,
                ptyGeneration: (s.ptyGeneration ?? 0) + 1
              }
            : s
        )
      )
      setSelectedId(sessionId)
      bumpLayout()
    },
    [bumpLayout]
  )

  const handleCompactAndResumeHistorical = useCallback(
    (item: HistoricalSession) => {
      const targetCwd = item.cwd || projects[0]?.path || homeDir
      handleCreateTerminal({
        title: item.title,
        cwd: targetCwd,
        profile: item.source,
        resumeConversationId: item.id,
        autoCompact: true
      })
    },
    [projects, homeDir, handleCreateTerminal]
  )

  const handleSelectSession = useCallback(
    (id: string) => {
      const wasSelected = selectedIdRef.current === id
      const target = sessionsRef.current.find((s) => s.id === id)
      setSelectedId(id)
      if (target?.agentStatus === 'done') {
        if (wasSelected) {
          acknowledgeSession(id)
        } else {
          scheduleReadAcknowledge(id)
        }
      } else {
        acknowledgeSession(id)
      }
    },
    [acknowledgeSession, scheduleReadAcknowledge]
  )

  const handleExpand = useCallback(
    (id: string) => {
      if (soundEnabledRef.current) playUiClick('switch')
      const wasSelected = selectedIdRef.current === id
      const target = sessionsRef.current.find((s) => s.id === id)
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, collapsed: false } : s)))
      setSelectedId(id)
      if (target?.agentStatus === 'done' && !wasSelected) {
        scheduleReadAcknowledge(id)
      } else {
        acknowledgeSession(id)
      }
      if (focusedIdRef.current) {
        setFocusedId(id)
      }
      bumpLayout()
    },
    [acknowledgeSession, scheduleReadAcknowledge, bumpLayout]
  )

  const handleJumpToAlert = useCallback(() => {
    const current = sessionsRef.current
    const target =
      current.find((s) => s.agentStatus === 'needs_input') ??
      current.find((s) => s.unreadAlert && (s.agentStatus === 'done' || s.agentStatus === 'error'))
    if (!target) return
    handleExpand(target.id)
  }, [handleExpand])

  const scheduleActiveChildPoll = useCallback((id: string): void => {
    const existing = activityTimersRef.current.get(id)
    if (existing) clearTimeout(existing)
    const timer = setTimeout(() => {
      void window.missionControl
        .getActiveChildInfo(id)
        .then((info) => {
          const latest = sessionsRef.current.find((s) => s.id === id)
          if (!latest || latest.exited || latest.dormant) {
            activityTimersRef.current.delete(id)
            return
          }
          if (info.active) {
            setSessions((prev) =>
              prev.map((s) => {
                if (s.id !== id) return s
                const nextCount = info.count
                const nextLabel = info.label
                if (
                  s.isActiveOutput &&
                  s.backgroundTaskCount === nextCount &&
                  s.backgroundTaskLabel === nextLabel
                ) {
                  return s
                }
                return {
                  ...s,
                  isActiveOutput: true,
                  backgroundTaskCount: nextCount,
                  backgroundTaskLabel: nextLabel
                }
              })
            )
            scheduleActiveChildPoll(id)
            return
          }
          activityTimersRef.current.delete(id)
          setSessions((prev) =>
            prev.map((s) => {
              if (s.id !== id) return s
              const wasHeldByBg = Boolean(s.backgroundTaskCount && s.backgroundTaskCount > 0)
              return {
                ...s,
                isActiveOutput: false,
                backgroundTaskCount: 0,
                backgroundTaskLabel: undefined,
                agentStatus:
                  wasHeldByBg && s.agentStatus === 'working' ? 'idle' : s.agentStatus
              }
            })
          )
        })
        .catch(() => {
          activityTimersRef.current.delete(id)
          setSessions((prev) =>
            prev.map((s) =>
              s.id === id
                ? {
                    ...s,
                    isActiveOutput: false,
                    backgroundTaskCount: 0,
                    backgroundTaskLabel: undefined
                  }
                : s
            )
          )
        })
    }, 2500)
    activityTimersRef.current.set(id, timer)
  }, [])

  // Subscribe to local agent hook events and macOS notification clicks
  useEffect(() => {
    const applyAgentEvent = (event: Parameters<Parameters<typeof window.missionControl.onAgentEvent>[0]>[0]): void => {
      const target = sessionsRef.current.find((s) => s.id === event.sessionId)
      if (!target) return

      const isVisible = focusedIdRef.current
        ? focusedIdRef.current === target.id
        : !target.collapsed
      const windowHasFocus = document.hasFocus()
      const isActivelyViewing = windowHasFocus && isVisible && selectedIdRef.current === target.id
      const isAlertStatus =
        event.status === 'needs_input' || event.status === 'done' || event.status === 'error'

      if (event.status === 'done') {
        doneAtRef.current.set(event.sessionId, Date.now())
        const actTimer = activityTimersRef.current.get(event.sessionId)
        if (actTimer) {
          clearTimeout(actTimer)
          activityTimersRef.current.delete(event.sessionId)
        }
        const readTimer = readAckTimersRef.current.get(event.sessionId)
        if (readTimer) {
          clearTimeout(readTimer)
          readAckTimersRef.current.delete(event.sessionId)
        }
      } else {
        doneAtRef.current.delete(event.sessionId)
      }

      const resolvedEventModel =
        event.modelName && event.modelName.toLowerCase() !== 'auto' ? event.modelName : undefined
      const targetTab = sessionsRef.current.find((s) => s.id === event.sessionId)
      const targetCid =
        targetTab?.resumeConversationId ||
        extractConversationIdFromTranscript(event.transcriptPath || targetTab?.transcriptPath)
      if (targetCid && resolvedEventModel) {
        saveSessionModel(targetCid, resolvedEventModel)
      }

      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== event.sessionId) return s
          return {
            ...s,
            agentStatus: event.status,
            isActiveOutput: event.status === 'done' ? false : s.isActiveOutput,
            isTyping: false,
            statusMessage: event.message,
            backgroundTaskCount: event.status === 'done' ? 0 : s.backgroundTaskCount,
            backgroundTaskLabel: event.status === 'done' ? undefined : s.backgroundTaskLabel,
            unreadAlert:
              event.status === 'done'
                ? true
                : isAlertStatus
                  ? !isActivelyViewing
                  : false,
            transcriptPath: event.transcriptPath || s.transcriptPath,
            contextPercent:
              event.contextPercent !== undefined ? event.contextPercent : s.contextPercent,
            modelName: resolvedEventModel || s.modelName
          }
        })
      )

      if (event.status === 'done') {
        handleRefreshUsage()
        void refreshHistory()
      }

      // Retro NASA Web Audio SFX
      if (soundEnabledRef.current) {
        if (event.status === 'needs_input') {
          playQuindarBeep()
        } else if (event.status === 'done') {
          playTelemetryPing()
        }
      }

      // Smart macOS notification: only when app window is in background OR card is collapsed/hidden
      if (isAlertStatus && (!windowHasFocus || !isVisible)) {
        const alertStatus = event.status as 'needs_input' | 'done' | 'error'
        window.missionControl.showNotification({
          sessionId: target.id,
          title: target.title,
          status: alertStatus,
          message: event.message
        })

        if (windowHasFocus && !isVisible) {
          setToast({
            sessionId: target.id,
            title: target.title,
            status: alertStatus,
            message: event.message
          })
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
          toastTimerRef.current = setTimeout(() => setToast(null), 6000)
        }
      }
    }

    const unsubAgent = window.missionControl.onAgentEvent((event) => {
      if (event.status !== 'done') {
        applyAgentEvent(event)
        return
      }

      // Do not falsely mark a session as done or fire notifications while a background shell child is still running.
      void window.missionControl
        .getActiveChildInfo(event.sessionId)
        .then((info) => {
          const latest = sessionsRef.current.find((s) => s.id === event.sessionId)
          if (!latest || latest.exited || latest.dormant) return
          if (!info.active) {
            applyAgentEvent(event)
            return
          }

          doneAtRef.current.delete(event.sessionId)
          const resolvedEventModel =
            event.modelName && event.modelName.toLowerCase() !== 'auto'
              ? event.modelName
              : undefined
          const targetCid =
            latest.resumeConversationId ||
            extractConversationIdFromTranscript(event.transcriptPath || latest.transcriptPath)
          if (targetCid && resolvedEventModel) {
            saveSessionModel(targetCid, resolvedEventModel)
          }

          setSessions((prev) =>
            prev.map((s) => {
              if (s.id !== event.sessionId) return s
              return {
                ...s,
                agentStatus: 'working',
                isActiveOutput: true,
                isTyping: false,
                unreadAlert: false,
                backgroundTaskCount: info.count,
                backgroundTaskLabel: info.label,
                statusMessage: info.label ? `W tle: ${info.label}` : 'Proces w tle…',
                transcriptPath: event.transcriptPath || s.transcriptPath,
                contextPercent:
                  event.contextPercent !== undefined ? event.contextPercent : s.contextPercent,
                modelName: resolvedEventModel || s.modelName
              }
            })
          )
          scheduleActiveChildPoll(event.sessionId)
        })
        .catch(() => {
          applyAgentEvent(event)
        })
    })

    const unsubFocus = window.missionControl.onFocusSession((sessionId) => {
      handleExpand(sessionId)
    })

    const unsubRemoteUrl = window.missionControl.onPtyRemoteUrl(({ id, url }) => {
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, remoteUrl: url } : s))
      )
    })

    const isRegularInput = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement => {
      if (!el) return false
      if (el.classList.contains('xterm-helper-textarea')) return false
      return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'
    }

    const unsubInputPaste = window.missionControl.onMenuPaste((text) => {
      const el = document.activeElement
      if (!isRegularInput(el) || !text) return
      const start = el.selectionStart ?? el.value.length
      const end = el.selectionEnd ?? el.value.length
      const nativeSetter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(el),
        'value'
      )?.set
      const nextVal = el.value.slice(0, start) + text + el.value.slice(end)
      nativeSetter?.call(el, nextVal)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.setSelectionRange(start + text.length, start + text.length)
    })

    const unsubInputCopy = window.missionControl.onMenuCopy(() => {
      const el = document.activeElement
      if (!isRegularInput(el)) return
      const sel = window.getSelection()?.toString()
      if (sel) void window.missionControl.writeClipboardText(sel)
    })

    return () => {
      unsubAgent()
      unsubFocus()
      unsubRemoteUrl()
      unsubInputPaste()
      unsubInputCopy()
    }
  }, [handleExpand])

  const handleToggleFocus = useCallback(
    (id: string) => {
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, collapsed: false } : s)))
      setSelectedId(id)
      setFocusedId((prev) => (prev === id ? null : id))
      bumpLayout()
    },
    [bumpLayout]
  )

  const saveCustomTitle = useCallback((convId: string, title: string) => {
    setCustomSessionTitles((prev) => {
      const next = { ...prev, [convId]: title }
      try {
        localStorage.setItem('mission-control:session-titles-v1', JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }, [])

  const handleRenameHistorical = useCallback(
    (convId: string, title: string) => {
      saveCustomTitle(convId, title)
      // Sync open tabs pointing to this conversationId
      setSessions((prev) =>
        prev.map((s) => {
          const cid = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
          return cid === convId ? { ...s, title } : s
        })
      )
    },
    [saveCustomTitle]
  )

  const confirmHideHistorical = useCallback(
    (convId: string) => {
      setHiddenHistoryIds((prev) => {
        if (prev.includes(convId)) return prev
        const next = [...prev, convId]
        try {
          localStorage.setItem('mission-control:hidden-history-v1', JSON.stringify(next))
        } catch {
          // ignore storage errors
        }
        return next
      })

      // Automatically close any open terminal tabs matching this historical session (without handoff prompt)
      const matchingTabs = sessionsRef.current.filter((s) => {
        const cid = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
        return cid === convId
      })
      for (const tab of matchingTabs) {
        closeSessionNow(tab.id)
      }
      setPendingHideHistory(null)
    },
    [closeSessionNow]
  )

  const handleHideHistorical = useCallback(
    (convId: string) => {
      const histItem = historySessions.find((h) => h.id === convId)
      const title =
        customSessionTitles[convId] ||
        histItem?.title ||
        sessionsRef.current.find((s) => {
          const cid = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
          return cid === convId
        })?.title ||
        convId
      const hasOpenTab = sessionsRef.current.some((s) => {
        const cid = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
        return cid === convId
      })
      setPendingHideHistory({ id: convId, title, hasOpenTab })
    },
    [historySessions, customSessionTitles]
  )

  const handleChangeModel = useCallback(
    (id: string, nextModel: string) => {
      const target = sessionsRef.current.find((s) => s.id === id)
      if (!target) return
      const convId =
        target.resumeConversationId || extractConversationIdFromTranscript(target.transcriptPath)
      if (convId) {
        saveSessionModel(convId, nextModel)
        setHistorySessions((prev) =>
          prev.map((h) => (h.id === convId ? { ...h, modelName: nextModel } : h))
        )
      }
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, modelName: nextModel } : s)))

      if (!target.exited && !target.dormant) {
        window.missionControl.writePty(id, `/model ${nextModel}`)
        setTimeout(() => {
          window.missionControl.writePty(id, '\r')
        }, 180)
      }
    },
    [saveSessionModel]
  )

  const handleRename = useCallback(
    (id: string, title: string) => {
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)))
      const target = sessionsRef.current.find((s) => s.id === id)
      const convId =
        target?.resumeConversationId || extractConversationIdFromTranscript(target?.transcriptPath)
      if (convId) {
        saveCustomTitle(convId, title)
      }
    },
    [saveCustomTitle]
  )

  const handleActivity = useCallback((id: string) => {
    const doneAt = doneAtRef.current.get(id)
    if (doneAt && Date.now() - doneAt < 2500) return

    const current = sessionsRef.current.find((s) => s.id === id)
    if (!current || current.dormant || current.exited) return

    // Ignore PTY character echo while the user is typing their prompt (so typing shows ✎ instead of spinner)
    const lastKeyAt = lastUserKeyAtRef.current.get(id) ?? 0
    if (current.agentStatus !== 'working' && Date.now() - lastKeyAt < 450) {
      return
    }

    // If a session previously marked 'done' resumes emitting real output (e.g. background script finished),
    // clear 'done' and resume the working spinner.
    if (current.agentStatus === 'done') {
      doneAtRef.current.delete(id)
    }

    setSessions((prev) => {
      const target = prev.find((s) => s.id === id)
      if (!target) return prev
      if (target.isActiveOutput && !target.isTyping && target.agentStatus !== 'done') return prev
      return prev.map((s) =>
        s.id === id
          ? {
              ...s,
              isActiveOutput: true,
              isTyping: false,
              agentStatus: s.agentStatus === 'done' ? 'idle' : s.agentStatus,
              unreadAlert: s.agentStatus === 'done' ? false : s.unreadAlert
            }
          : s
      )
    })

    scheduleActiveChildPoll(id)
  }, [scheduleActiveChildPoll])

  const handleUserInput = useCallback(
    (id: string, submitted: boolean) => {
      const target = sessionsRef.current.find((s) => s.id === id)
      if (!target) return
      if (target.agentStatus === 'done' || target.unreadAlert) {
        acknowledgeSession(id)
      }

      if (submitted) {
        lastUserKeyAtRef.current.delete(id)
        const existingTyping = typingTimersRef.current.get(id)
        if (existingTyping) {
          clearTimeout(existingTyping)
          typingTimersRef.current.delete(id)
        }
        const isAiCli =
          target.profile === 'agy' ||
          target.profile === 'agy-remote' ||
          target.profile === 'claude' ||
          target.profile === 'codex'
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== id) return s
            if (s.agentStatus === 'needs_input') {
              return {
                ...s,
                isTyping: false,
                agentStatus: isAiCli ? 'working' : 'idle',
                isActiveOutput: isAiCli ? true : s.isActiveOutput,
                unreadAlert: false
              }
            }
            return s.isTyping ? { ...s, isTyping: false } : s
          })
        )
        return
      }

      // User is actively typing/editing a command before pressing Enter
      lastUserKeyAtRef.current.set(id, Date.now())
      if (target.agentStatus !== 'working') {
        setSessions((prev) =>
          prev.map((s) => (s.id === id && !s.isTyping ? { ...s, isTyping: true } : s))
        )
        const existingTyping = typingTimersRef.current.get(id)
        if (existingTyping) clearTimeout(existingTyping)
        const timer = setTimeout(() => {
          typingTimersRef.current.delete(id)
          setSessions((prev) =>
            prev.map((s) => (s.id === id && s.isTyping ? { ...s, isTyping: false } : s))
          )
        }, 2200)
        typingTimersRef.current.set(id, timer)
      }
    },
    [acknowledgeSession]
  )

  const handleExit = useCallback((id: string) => {
    const existing = activityTimersRef.current.get(id)
    if (existing) {
      clearTimeout(existing)
      activityTimersRef.current.delete(id)
    }
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, exited: true, isActiveOutput: false } : s))
    )
    void refreshHistory()
  }, [refreshHistory])

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        if (isAppearanceOpen) {
          setIsAppearanceOpen(false)
          return
        }
        if (isPaletteOpen) {
          setIsPaletteOpen(false)
          return
        }
        if (isSavePresetOpen) {
          setIsSavePresetOpen(false)
          return
        }
        if (pendingApplyPreset) {
          setPendingApplyPreset(null)
          return
        }
        if (handoffTarget && !handoffMinimized) {
          setHandoffMinimized(true)
          return
        }
        if (remoteQrSessionId) {
          setRemoteQrSessionId(null)
          return
        }
        if (pendingHideHistory) {
          setPendingHideHistory(null)
          return
        }
        if (pendingCloseId) {
          setPendingCloseId(null)
          return
        }
        if (isNewModalOpen) {
          setIsNewModalOpen(false)
          return
        }
      }

      if (!e.metaKey) return
      const key = e.key.toLowerCase()

      // Cmd+P or Cmd+Shift+P -> Command Palette
      if (key === 'p') {
        e.preventDefault()
        setIsPaletteOpen((prev) => !prev)
        return
      }

      // Cmd+1..9 -> jump directly to N-th open terminal
      if (!e.shiftKey && !e.altKey && !e.ctrlKey && /^[1-9]$/.test(key)) {
        const index = Number(key) - 1
        const target = sessions[index]
        if (target) {
          e.preventDefault()
          handleExpand(target.id)
        }
        return
      }

      if (key === 't' && !e.shiftKey) {
        e.preventDefault()
        setIsNewModalOpen(true)
        return
      }

      if (key === 'w' && !e.shiftKey) {
        if (selectedId) {
          e.preventDefault()
          void handleRequestClose(selectedId)
        }
        return
      }

      if (key === 'f' && e.shiftKey) {
        const targetId = focusedId || selectedId || sessions.find((s) => !s.collapsed)?.id
        if (targetId) {
          e.preventDefault()
          handleToggleFocus(targetId)
        }
        return
      }

      if (key === 'u' && e.shiftKey) {
        e.preventDefault()
        handleJumpToAlert()
        return
      }

      if (key === 'm' && e.shiftKey) {
        const targetId = focusedId || selectedId
        if (targetId) {
          e.preventDefault()
          handleCollapse(targetId)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    focusedId,
    selectedId,
    sessions,
    isNewModalOpen,
    isAppearanceOpen,
    isPaletteOpen,
    isSavePresetOpen,
    pendingApplyPreset,
    pendingCloseId,
    pendingHideHistory,
    handoffTarget,
    handoffMinimized,
    remoteQrSessionId,
    handleRequestClose,
    handleToggleFocus,
    handleCollapse,
    handleExpand,
    handleJumpToAlert
  ])

  const stripSessions = useMemo(() => {
    if (focusedId) {
      return sessions.filter((s) => s.id !== focusedId)
    }
    return sessions.filter((s) => s.collapsed)
  }, [sessions, focusedId])

  const displayedHistorySessions = useMemo(
    () =>
      historySessions
        .filter((item) => !hiddenHistoryIds.includes(item.id))
        .map((item) =>
          customSessionTitles[item.id] ? { ...item, title: customSessionTitles[item.id] } : item
        ),
    [historySessions, hiddenHistoryIds, customSessionTitles]
  )

  const openConversationIds = useMemo(() => {
    const ids = new Set<string>()
    for (const s of sessions) {
      const cid = s.resumeConversationId || extractConversationIdFromTranscript(s.transcriptPath)
      if (cid) ids.add(cid)
    }
    return ids
  }, [sessions])

  const activeConversationId = useMemo(() => {
    const activeId = focusedId || selectedId
    if (!activeId) return null
    const activeSession = sessions.find((s) => s.id === activeId)
    if (!activeSession) return null
    return (
      activeSession.resumeConversationId ||
      extractConversationIdFromTranscript(activeSession.transcriptPath) ||
      null
    )
  }, [sessions, focusedId, selectedId])

  const visibleSessions = useMemo(() => {
    if (focusedId) return sessions.filter((s) => s.id === focusedId)
    return sessions.filter((s) => !s.collapsed)
  }, [sessions, focusedId])

  const visibleCount = visibleSessions.length
  const isIdeMode = layoutMode === 'ide' && !focusedId
  const isFreeMode = false
  const activeIdeSessionId = useMemo(() => {
    if (selectedId && visibleSessions.some((s) => s.id === selectedId)) return selectedId
    return visibleSessions[0]?.id ?? null
  }, [selectedId, visibleSessions])

  // In 2-col or 4-pane grid with tabs on top, display up to 2 or 4 sessions starting from selected
  const displayedGridIds = useMemo(() => {
    if (isIdeMode || focusedId) return new Set<string>()
    const cap = layoutMode === 'grid-2' ? 2 : 4
    const ids = visibleSessions.map((s) => s.id)
    if (ids.length <= cap) return new Set(ids)
    const selIdx = activeIdeSessionId ? ids.indexOf(activeIdeSessionId) : 0
    const start = Math.max(0, Math.min(ids.length - cap, selIdx >= 0 ? selIdx - Math.floor(cap / 2) : 0))
    return new Set(ids.slice(start, start + cap))
  }, [isIdeMode, focusedId, layoutMode, visibleSessions, activeIdeSessionId])

  const showFlightFloating = flightRoomPlacement === 'floating' && sessions.length > 0
  const showFlightInGrid =
    flightRoomPlacement === 'grid' && !isIdeMode && !focusedId && sessions.length > 0
  const showFlightInDock =
    (flightRoomPlacement === 'dock' || (flightRoomPlacement === 'grid' && !showFlightInGrid)) &&
    sessions.length > 0
  const gridItemCount =
    (isIdeMode ? visibleCount : displayedGridIds.size) + (showFlightInGrid ? 1 : 0)

  const flightStations = useMemo<FlightStationData[]>(
    () =>
      sessions.map((s) => ({
        id: s.id,
        title: s.title,
        profile: s.profile,
        status: s.agentStatus,
        isActiveOutput: s.isActiveOutput,
        isSelected: selectedId === s.id,
        exited: s.exited,
        modelName: s.modelName
      })),
    [sessions, selectedId]
  )

  const uiFontCss = UI_FONT_MAP[appearance.uiFont]?.css ?? UI_FONT_MAP.jetbrains.css
  const terminalFontSpec = TERMINAL_FONT_MAP[appearance.terminalFont] ?? TERMINAL_FONT_MAP.jetbrains

  const alertStats = useMemo(() => {
    let count = 0
    let hasNeedsInput = false
    for (const s of sessions) {
      if (s.agentStatus === 'needs_input') {
        count++
        hasNeedsInput = true
      } else if (s.unreadAlert && (s.agentStatus === 'done' || s.agentStatus === 'error')) {
        count++
      }
    }
    return { count, hasNeedsInput }
  }, [sessions])

  useEffect(() => {
    window.missionControl.setAlertBadge(alertStats.count)
  }, [alertStats.count])

  const {
    xtermTheme,
    surfaceCss: terminalSurfaceCss,
    crtGlowCss: terminalGlowCss
  } = useMemo(
    () =>
      resolveTerminalPalette(
        appearance.appTheme,
        appearance.terminalPalette,
        appearance.terminalOpacity
      ),
    [appearance.appTheme, appearance.terminalPalette, appearance.terminalOpacity]
  )

  const resolvedBackgroundUrl = useMemo(() => {
    if (appearance.background === 'none') return null
    if (appearance.background === 'builtin-apollo') return bgApolloEarth
    if (appearance.background === 'builtin-lunar') return bgLunarLight
    if (appearance.background === 'theme-default') {
      if (appearance.appTheme === 'lunar-light') return bgLunarLight
      if (appearance.appTheme === 'apollo-dark') return bgApolloEarth
      return null
    }
    const custom = customBackgrounds.find((item) => item.id === appearance.background)
    return custom?.dataUrl ?? null
  }, [appearance.background, appearance.appTheme, customBackgrounds])

  const pendingCloseSession = sessions.find((s) => s.id === pendingCloseId) || null

  const effectiveGridClass =
    focusedId || gridItemCount <= 1 ? 'grid-cols-1' : 'grid-cols-2'

  return (
    <I18nProvider language={appearance.language}>
    <div
      data-theme={appearance.appTheme}
      data-term-palette={appearance.terminalPalette}
      className="mc-pixelated relative flex h-screen w-screen flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--mc-bg)',
        color: 'var(--mc-text)',
        fontFamily: uiFontCss,
        backgroundImage: resolvedBackgroundUrl ? `url("${resolvedBackgroundUrl}")` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center'
      }}
    >
      <TopBar
        terminalCount={sessions.length}
        alertCount={alertStats.count}
        hasNeedsInput={alertStats.hasNeedsInput}
        isFocusedMode={Boolean(focusedId)}
        remoteStatus={remoteStatus}
        remoteBusy={remoteBusy}
        usageQuota={usageQuota}
        usageLoading={usageLoading}
        soundEnabled={appearance.soundEnabled}
        onRefreshUsage={handleRefreshUsage}
        onToggleSound={() =>
          updateAppearance({ ...appearance, soundEnabled: !appearance.soundEnabled })
        }
        onOpenAppearance={() => setIsAppearanceOpen(true)}
        onToggleRemote={() => void handleToggleRemote()}
        onOpenPalette={() => setIsPaletteOpen(true)}
        onJumpToAlert={handleJumpToAlert}
        onExitFocus={() => {
          setFocusedId(null)
          bumpLayout()
        }}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <SessionHistorySidebar
          sessions={displayedHistorySessions}
          openConversationIds={openConversationIds}
          activeConversationId={activeConversationId}
          loading={historyLoading}
          collapsed={historyCollapsed}
          onToggleCollapse={handleToggleHistory}
          onRefresh={() => void refreshHistory()}
          onOpenNewModal={() => setIsNewModalOpen(true)}
          onSelectHistorical={handleSelectHistoricalSession}
          onRenameHistorical={handleRenameHistorical}
          onHideHistorical={handleHideHistorical}
        />

        <div
          className={[
            'flex min-h-0 flex-1 overflow-hidden',
            appearance.stripOrientation === 'vertical' ? 'flex-row' : 'flex-col'
          ].join(' ')}
        >
          <CollapsedStrip
            sessions={stripSessions}
            label={focusedId ? 'Pozostałe' : 'Zwinięte'}
            orientation={appearance.stripOrientation}
            onExpand={handleExpand}
            onRequestClose={(id) => void handleRequestClose(id)}
          />

          <main
            ref={workspaceRef}
            className={[
              'relative min-h-0 flex-1 p-2',
              sessions.length > 0 ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'
            ].join(' ')}
          >
          {sessions.length === 0 ? (
            <WelcomeScreen
              projects={projects}
              homeDir={homeDir}
              lastWorkspace={lastWorkspace}
              presets={presets}
              onRestoreLastWorkspace={handleRestoreLastWorkspace}
              onClearLastWorkspace={handleClearLastWorkspace}
              onApplyPreset={handleRequestApplyPreset}
              onDeletePreset={handleDeletePreset}
              onLaunch={handleCreateTerminal}
              onOpenCustomModal={() => setIsNewModalOpen(true)}
            />
          ) : (
            <>
              {visibleCount === 0 && (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                  <p className="text-sm font-bold" style={{ color: 'var(--mc-text)' }}>
                    Wszystkie terminale są zwinięte. Kliknij dowolny pasek, aby go rozwinąć.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsNewModalOpen(true)}
                    className="mc-pixel-btn flex items-center gap-1.5 border-2 px-3 py-1.5 text-xs font-bold"
                    style={{
                      borderColor: 'var(--mc-border-strong)',
                      backgroundColor: 'var(--mc-surface)',
                      color: 'var(--mc-text)'
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Otwórz kolejny terminal</span>
                  </button>
                </div>
              )}

              {!focusedId && visibleSessions.length > 0 && (
                <div className="-mx-2 -mt-2 mb-2 shrink-0">
                  <IdeTabsBar
                    sessions={visibleSessions}
                    selectedId={activeIdeSessionId}
                    onSelect={(id) => {
                      handleSelectSession(id)
                      bumpLayout()
                    }}
                    onClose={(id) => void handleRequestClose(id)}
                    onRename={handleRename}
                    onResumeTab={handleResumeTab}
                    onCompactAndResumeTab={(id) => void handleCompactAndResumeTab(id)}
                    compactingSessionId={compactingTargetId}
                    onNewTerminal={() => setIsNewModalOpen(true)}
                  />
                </div>
              )}

              <div
                className={[
                  gridItemCount === 0
                    ? 'hidden'
                    : isIdeMode
                      ? 'relative min-h-0 flex-1'
                      : 'relative grid min-h-0 flex-1 gap-2',
                  isIdeMode ? '' : effectiveGridClass,
                  !isIdeMode && gridItemCount > 4 && !focusedId
                    ? 'auto-rows-[minmax(320px,1fr)]'
                    : !isIdeMode
                      ? 'auto-rows-fr'
                      : ''
                ].join(' ')}
                style={
                  !isIdeMode && !focusedId && gridItemCount >= 2
                    ? {
                        gridTemplateColumns: `${gridColSplit}fr ${100 - gridColSplit}fr`,
                        ...(gridItemCount >= 3 && gridItemCount <= 4
                          ? { gridTemplateRows: `${gridRowSplit}fr ${100 - gridRowSplit}fr` }
                          : {})
                      }
                    : undefined
                }
              >
                {/* Resizable column splitter in 2-col Grid */}
                {!isIdeMode && !focusedId && gridItemCount >= 2 && (
                  <div
                    onMouseDown={startGridColResize}
                    onDoubleClick={() => setGridColSplit(50)}
                    title="Przeciągnij, aby zmienić szerokość kolumn (dwuklik = 50/50)"
                    style={{ left: `calc(${gridColSplit}% - 4px)` }}
                    className="absolute top-0 bottom-0 z-30 w-2 cursor-col-resize bg-transparent transition-colors hover:bg-[var(--mc-accent)]/40"
                  />
                )}

                {/* Resizable row splitter in Grid */}
                {!isIdeMode && !focusedId && gridItemCount >= 3 && gridItemCount <= 4 && (
                    <div
                      onMouseDown={startGridRowResize}
                      onDoubleClick={() => setGridRowSplit(50)}
                      title="Przeciągnij, aby zmienić wysokość wierszy (dwuklik = 50/50)"
                      style={{ top: `calc(${gridRowSplit}% - 4px)` }}
                      className="absolute right-0 left-0 z-30 h-2 cursor-row-resize bg-transparent transition-colors hover:bg-[var(--mc-accent)]/40"
                    />
                  )}

                {sessions.map((session) => {
                  const isVisible = isIdeMode
                    ? !session.collapsed
                    : focusedId
                      ? session.id === focusedId
                      : !session.collapsed && displayedGridIds.has(session.id)
                  const isActiveIdeTab = isIdeMode && session.id === activeIdeSessionId

                  // Keep 4th corner open by default at 3 cards; expand only when user double-clicks titlebar
                  const spanFullWidth =
                    !isFreeMode &&
                    !isIdeMode &&
                    !focusedId &&
                    layoutMode === 'grid-2' &&
                    Boolean(session.expandedSpan)

                  const cardEl = (
                    <TerminalCard
                      key={session.id}
                      session={session}
                      xtermTheme={xtermTheme}
                      terminalSurfaceCss={terminalSurfaceCss}
                      terminalGlowCss={terminalGlowCss}
                      crtMode={appearance.crtMode}
                      fontFamily={terminalFontSpec.css}
                      fontSize={terminalFontSpec.size}
                      isVisible={isVisible}
                      isFocusedMode={focusedId === session.id}
                      isFreeMode={isFreeMode}
                      spanFullWidth={spanFullWidth}
                      isSelected={selectedId === session.id}
                      layoutVersion={layoutVersion}
                      workspaceRef={workspaceRef}
                      onSelect={handleSelectSession}
                      onBringToFront={handleBringToFront}
                      onUpdateRect={handleUpdateRect}
                      onDragSwap={handleDragSwap}
                      onTitlebarDoubleClick={handleTitlebarDoubleClick}
                      onCollapse={handleCollapse}
                      onToggleFocus={handleToggleFocus}
                      onOpenHandoff={(id) => {
                        setHandoffTarget({ sessionId: id, closeAfterSave: false })
                        setHandoffMinimized(false)
                      }}
                      onResumeTab={handleResumeTab}
                      onCompactAndResumeTab={(id) => void handleCompactAndResumeTab(id)}
                      onStartFreshTab={handleStartFreshTab}
                      onSummarizeTab={(id) => void handleSummarizeTab(id)}
                      isSummarizing={Boolean(summarizingIds[session.id])}
                      onInjectDirector={handleInjectDirector}
                      onMergeWorker={(id) => void handleMergeWorker(id)}
                      onCleanupWorker={(id) => void handleCleanupWorker(id)}
                      isCompacting={compactingTargetId === session.id}
                      onTriggerRemote={(id) => {
                        const target = sessionsRef.current.find((s) => s.id === id)
                        if (target && !target.remoteUrl && target.profile === 'agy') {
                          window.missionControl.writePty(id, '/remote\r')
                        }
                        setRemoteQrSessionId(id)
                      }}
                      onRequestClose={(id) => void handleRequestClose(id)}
                      onRename={handleRename}
                      onChangeModel={handleChangeModel}
                      agyModelCatalog={agyModelCatalog}
                      onActivity={handleActivity}
                      onUserInput={handleUserInput}
                      onExit={handleExit}
                    />
                  )

                  if (isIdeMode && !session.collapsed) {
                    return (
                      <div
                        key={session.id}
                        className={[
                          'absolute inset-0',
                          isActiveIdeTab ? 'z-10 opacity-100 pointer-events-auto' : 'z-0 opacity-0 pointer-events-none'
                        ].join(' ')}
                      >
                        {cardEl}
                      </div>
                    )
                  }

                  return cardEl
                })}

                {showFlightInGrid && (
                  <FlightControlRoom
                    stations={flightStations}
                    placement="grid"
                    dockHeight={flightDockHeight}
                    onResizeDock={setFlightDockHeight}
                    onChangePlacement={handleChangeFlightRoom}
                    onFocusStation={handleExpand}
                  />
                )}
              </div>
            </>
          )}
        </main>
        </div>
      </div>

      {showFlightFloating && (
        <FlightControlRoom
          stations={flightStations}
          placement="floating"
          dockHeight={flightDockHeight}
          onResizeDock={setFlightDockHeight}
          onChangePlacement={handleChangeFlightRoom}
          onFocusStation={handleExpand}
        />
      )}

      {showFlightInDock && (
        <div className="shrink-0 px-2 pb-2">
          <FlightControlRoom
            stations={flightStations}
            placement="dock"
            dockHeight={flightDockHeight}
            onResizeDock={setFlightDockHeight}
            onChangePlacement={handleChangeFlightRoom}
            onFocusStation={handleExpand}
          />
        </div>
      )}

      <NewTerminalModal
        isOpen={isNewModalOpen}
        projects={projects}
        projectsError={projectsError}
        homeDir={homeDir}
        onClose={() => setIsNewModalOpen(false)}
        onCreate={handleCreateTerminal}
      />

      <ConfirmCloseModal
        title={pendingCloseSession?.title || null}
        onCancel={() => setPendingCloseId(null)}
        onHandoffAndClose={() => {
          if (!pendingCloseId) return
          const id = pendingCloseId
          setPendingCloseId(null)
          setHandoffTarget({ sessionId: id, closeAfterSave: true })
          setHandoffMinimized(false)
        }}
        onConfirm={() => {
          if (pendingCloseId) closeSessionNow(pendingCloseId)
        }}
      />

      {pendingHideHistory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPendingHideHistory(null)
          }}
        >
          <div
            className="mc-pixel-card w-full max-w-md overflow-hidden border-2 p-[2px]"
            style={{
              backgroundColor: 'var(--mc-surface-solid)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
          >
            <div
              className="flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-bold uppercase tracking-wider"
              style={{
                backgroundColor: 'var(--mc-title-active-bg)',
                borderColor: 'var(--mc-border)',
                color: 'var(--mc-title-active-fg)'
              }}
            >
              <Trash2 className="h-3.5 w-3.5" style={{ color: 'var(--mc-danger)' }} />
              <span>{translate(appearance.language, 'confirmHideHistory.header')}</span>
            </div>

            <div className="space-y-2 p-4">
              <h3 className="text-xs font-bold">
                {translate(appearance.language, 'confirmHideHistory.title')}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--mc-text-muted)' }}>
                {translate(appearance.language, 'confirmHideHistory.bodyPrefix')}{' '}
                <span className="font-bold" style={{ color: 'var(--mc-text)' }}>
                  {pendingHideHistory.title}
                </span>{' '}
                {translate(appearance.language, 'confirmHideHistory.bodyMiddle')}{' '}
                <span className="font-bold" style={{ color: 'var(--mc-text)' }}>
                  {translate(appearance.language, 'confirmHideHistory.bodySafe')}
                </span>
                .
              </p>
              {pendingHideHistory.hasOpenTab && (
                <p className="text-xs leading-relaxed" style={{ color: 'var(--mc-warn)' }}>
                  {translate(appearance.language, 'confirmHideHistory.openTabWarning')}
                </p>
              )}
            </div>

            <div
              className="flex items-center justify-end gap-2 border-t-2 px-4 py-2.5"
              style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
            >
              <button
                type="button"
                onClick={() => setPendingHideHistory(null)}
                className="mc-pixel-btn border px-3 py-1.5 text-xs font-bold"
                style={{
                  borderColor: 'var(--mc-border-strong)',
                  backgroundColor: 'var(--mc-surface)',
                  color: 'var(--mc-text)'
                }}
              >
                {translate(appearance.language, 'common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => confirmHideHistorical(pendingHideHistory.id)}
                autoFocus
                className="mc-pixel-btn border px-3 py-1.5 text-xs font-bold"
                style={{
                  borderColor: 'var(--mc-danger)',
                  backgroundColor: 'var(--mc-danger)',
                  color: '#ffffff'
                }}
              >
                {translate(appearance.language, 'confirmHideHistory.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      <HandoffModal
        session={
          handoffTarget
            ? sessions.find((s) => s.id === handoffTarget.sessionId) || null
            : null
        }
        minimized={handoffMinimized}
        closeAfterSaveDefault={handoffTarget?.closeAfterSave ?? false}
        onMinimize={() => setHandoffMinimized(true)}
        onRestore={() => setHandoffMinimized(false)}
        onClose={() => {
          setHandoffTarget(null)
          setHandoffMinimized(false)
        }}
        onCloseTerminal={closeSessionNow}
        onInjectPrompt={(id, text) => {
          // Use bracketed paste so multi-line markdown lands intact in the input box without premature Enter submits
          window.missionControl.writePty(id, `\x1b[200~${text}\x1b[201~`)
        }}
      />

      <RemoteQrModal
        title={
          remoteQrSessionId
            ? sessions.find((s) => s.id === remoteQrSessionId)?.title || null
            : null
        }
        url={
          remoteQrSessionId
            ? sessions.find((s) => s.id === remoteQrSessionId)?.remoteUrl ||
              'https://antigravity.google.com'
            : null
        }
        onClose={() => setRemoteQrSessionId(null)}
      />

      <SavePresetModal
        isOpen={isSavePresetOpen}
        sessions={sessions}
        onClose={() => setIsSavePresetOpen(false)}
        onSave={handleSavePreset}
      />

      <ApplyPresetModal
        preset={pendingApplyPreset}
        onCancel={() => setPendingApplyPreset(null)}
        onAppend={applyPresetAppend}
        onReplace={applyPresetReplace}
      />

      <CommandPaletteModal
        isOpen={isPaletteOpen}
        sessions={sessions}
        presets={presets}
        projects={projects}
        activeSessionId={focusedId || selectedId}
        remoteStatus={remoteStatus}
        onClose={() => setIsPaletteOpen(false)}
        onSelectSession={handleExpand}
        onApplyPreset={handleRequestApplyPreset}
        onOpenProject={(proj) =>
          handleCreateTerminal({
            title: proj.name,
            cwd: proj.path,
            profile: 'agy'
          })
        }
        onNewTerminal={() => setIsNewModalOpen(true)}
        onOpenHandoff={(id) => {
          setHandoffTarget({ sessionId: id, closeAfterSave: false })
          setHandoffMinimized(false)
        }}
        onSavePreset={() => setIsSavePresetOpen(true)}
        onToggleGridCols={() => {
          setFocusedId(null)
          handleSetLayoutMode(layoutMode === 'ide' ? 'grid-2' : layoutMode === 'grid-2' ? 'grid-4' : 'ide')
        }}
        onToggleFocus={() => {
          const targetId = focusedId || selectedId || sessions.find((s) => !s.collapsed)?.id
          if (targetId) handleToggleFocus(targetId)
        }}
        onToggleRemote={() => void handleToggleRemote()}
        onOpenAppearance={() => setIsAppearanceOpen(true)}
      />

      <AppearanceModal
        isOpen={isAppearanceOpen}
        settings={appearance}
        customBackgrounds={customBackgrounds}
        layoutMode={layoutMode}
        flightRoomPlacement={flightRoomPlacement}
        terminalCount={sessions.length}
        presets={presets}
        onSetLayoutMode={(mode) => {
          setFocusedId(null)
          handleSetLayoutMode(mode)
        }}
        onChangeFlightRoom={handleChangeFlightRoom}
        onOpenSavePreset={() => setIsSavePresetOpen(true)}
        onApplyPreset={handleRequestApplyPreset}
        onDeletePreset={handleDeletePreset}
        onChange={updateAppearance}
        onAddBackground={handleAddCustomBackground}
        onDeleteBackground={handleDeleteCustomBackground}
        onClose={() => setIsAppearanceOpen(false)}
      />

      {quitProgress && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(11, 14, 20, 0.72)', backdropFilter: 'blur(3px)' }}
        >
          <div
            className="mc-pixel-card flex w-full max-w-sm flex-col items-center gap-3 border-2 p-5 text-center"
            style={{
              backgroundColor: 'var(--mc-surface-solid)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
          >
            <Sparkles className="h-5 w-5 animate-spin" style={{ color: 'var(--mc-accent)' }} />
            <div className="text-sm font-bold">
              Przygotowuję podsumowania sesji ({quitProgress.done}/{quitProgress.total})
            </div>
            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--mc-text-muted)' }}>
              Zapisuję krótki kontekst dla kart (maks. 12 s). Jeśli pominiesz, surowy bufor jest już
              zapisany i podsumowanie powstanie po następnym otwarciu.
            </p>
            <button
              type="button"
              onClick={() => {
                quitCancelledRef.current = true
                setQuitProgress(null)
                window.missionControl.confirmQuit()
              }}
              className="mc-pixel-btn mt-1 border-2 px-4 py-1.5 text-xs font-bold uppercase tracking-wide transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-accent)',
                color: 'var(--mc-accent)'
              }}
            >
              Zamknij od razu
            </button>
          </div>
        </div>
      )}

      {toast && (
        <button
          type="button"
          onClick={() => {
            handleExpand(toast.sessionId)
            setToast(null)
          }}
          className={[
            'fixed right-4 bottom-4 z-50 flex max-w-xs flex-col items-start gap-0.5 rounded-lg border px-3.5 py-2.5 text-left shadow-2xl transition-all',
            toast.status === 'needs_input'
              ? 'border-[#e0af68] bg-[#1f2335] text-[#c0caf5]'
              : toast.status === 'error'
                ? 'border-[#f7768e] bg-[#1f2335] text-[#c0caf5]'
                : 'border-[#7dcfff] bg-[#1f2335] text-[#c0caf5]'
          ].join(' ')}
        >
          <span className="text-xs font-semibold">
            {toast.title} —{' '}
            <span
              className={
                toast.status === 'needs_input'
                  ? 'text-[#e0af68]'
                  : toast.status === 'error'
                    ? 'text-[#f7768e]'
                    : 'text-[#7dcfff]'
              }
            >
              {toast.status === 'needs_input'
                ? translate(appearance.language, 'terminal.waitingDecision')
                : toast.status === 'error'
                  ? translate(appearance.language, 'terminal.error')
                  : translate(appearance.language, 'terminal.done')}
            </span>
          </span>
          {toast.message && (
            <span className="line-clamp-2 text-[11px] text-[#a9b1d6]">{toast.message}</span>
          )}
        </button>
      )}
    </div>
    </I18nProvider>
  )
}
