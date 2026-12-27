export type LaunchProfile = 'zsh' | 'agy' | 'agy-remote' | 'claude' | 'codex' | 'custom'

export type AgentStatus = 'idle' | 'working' | 'needs_input' | 'done' | 'error'

export interface AgentStatusEvent {
  sessionId: string
  status: AgentStatus
  message?: string
  source?: string
  transcriptPath?: string
  modelName?: string
  contextPercent?: number
  timestamp: number
}

export interface QuotaBucket {
  fiveHourPct: number | null
  fiveHourReset?: string
  weeklyPct: number | null
  weeklyReset?: string
}

export interface UsageQuotaSnapshot {
  gemini: QuotaBucket
  claudeGpt: QuotaBucket
  fetchedAt: number
  error?: string
}

export interface ShowNotificationRequest {
  sessionId: string
  title: string
  status: 'needs_input' | 'done' | 'error'
  message?: string
}

export interface AgyModelEntry {
  id: string
  label: string
}

export interface OllamaModelInfo {
  name: string
  label?: string
  provider?: 'cloud' | 'local'
  parameterSize?: string
  sizeBytes?: number
}

export interface HandoffGenerateRequest {
  sessionId: string
  title: string
  cwd: string
  model: string
  transcriptPath?: string
  resumeConversationId?: string
}

export interface HandoffGenerateResult {
  markdown: string
  sourceType: 'transcript' | 'buffer'
  contextChars: number
  model: string
  targetDir: string
  projectName: string | null
}

export interface HandoffChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface HandoffRefineRequest {
  sessionId: string
  title: string
  cwd: string
  model: string
  transcriptPath?: string
  resumeConversationId?: string
  currentMarkdown: string
  messages: HandoffChatMessage[]
  instruction: string
}

export interface HandoffRefineResult {
  reply: string
  updatedMarkdown: string
  didUpdateNote: boolean
}

export interface HandoffProgressEvent {
  sessionId: string
  phase: 'reading' | 'generating' | 'refining' | 'done' | 'error'
  charsGenerated: number
  percent: number
  message: string
  partialText?: string
}

export interface HandoffSaveRequest {
  title: string
  cwd: string
  markdown: string
}

export interface HandoffSaveResult {
  latestPath: string
  archivePath: string
}

export interface HandoffHistoryItem {
  filename: string
  path: string
  updatedAt: number
  content: string
  isLatest: boolean
}

export interface RemoteControlStatus {
  running: boolean
  instanceName?: string
  raw: string
  error?: string
}

export interface CustomBackgroundItem {
  id: string
  name: string
  dataUrl: string
}

export interface ProjectEntry {
  name: string
  path: string
  isGit: boolean
}

export interface ProjectsListResult {
  projectsRoot: string
  homeDir: string
  projects: ProjectEntry[]
  error?: string
}

export interface HistoricalSession {
  id: string
  source: 'agy' | 'claude'
  title: string
  modifiedAt: number
  sizeLabel: string
  status: 'active' | 'idle'
  cwd?: string
  projectName?: string
  transcriptPath?: string
  contextPercent?: number
  modelName?: string
}

export interface CreatePtyRequest {
  id: string
  cwd: string
  cols: number
  rows: number
  profile: LaunchProfile
  customCommand?: string
  resumeConversationId?: string
  continueLatest?: boolean
  autoCompact?: boolean
  modelName?: string
}

export interface PtyDataEvent {
  id: string
  data: string
}

export interface PtyExitEvent {
  id: string
  exitCode: number
  signal?: number
}

export interface PtyRemoteUrlEvent {
  id: string
  url: string
}

export interface DirectorSpawnRequest {
  parentSessionId: string
  title: string
  prompt: string
  cwd?: string
  profile?: LaunchProfile
  useWorktree?: boolean
}

export interface DirectorWorkerInfo {
  workerId: string
  parentSessionId: string
  title: string
  cwd: string
  repoRoot?: string
  worktreePath?: string
  branchName?: string
  profile: LaunchProfile
  status: AgentStatus
  exited: boolean
  createdAt: number
  dirtyFiles?: number
}

export interface DirectorSpawnEvent {
  workerId: string
  parentSessionId: string
  title: string
  cwd: string
  profile: LaunchProfile
  prompt: string
  repoRoot?: string
  worktreePath?: string
  branchName?: string
}

export interface DirectorMergeResult {
  ok: boolean
  message: string
  mergedBranch?: string
  conflicts?: string[]
}

export interface ActiveChildInfo {
  active: boolean
  count: number
  label?: string
}

export interface SessionResumeSummary {
  summary: string
  nextStep?: string
  source: 'llm' | 'buffer'
  model?: string
  updatedAt: number
}

export interface SummarizeSessionRequest {
  sessionId?: string
  title: string
  cwd: string
  profile: LaunchProfile
  transcriptPath?: string
  bufferText?: string
  timeoutMs?: number
}

export interface SummarizeSessionResult {
  ok: boolean
  summary?: SessionResumeSummary
  bufferText?: string
  error?: string
}

export interface MissionControlApi {
  listProjects: () => Promise<ProjectsListResult>
  browseDirectory: () => Promise<string | null>
  createPty: (req: CreatePtyRequest) => Promise<{ pid: number }>
  writePty: (id: string, data: string) => void
  resizePty: (id: string, cols: number, rows: number) => void
  killPty: (id: string) => Promise<void>
  hasActiveChild: (id: string) => Promise<boolean>
  getActiveChildInfo: (id: string) => Promise<ActiveChildInfo>
  getSessionBuffer: (id: string, maxLines?: number) => Promise<string>
  summarizeSession: (req: SummarizeSessionRequest) => Promise<SummarizeSessionResult>
  confirmQuit: () => void
  onPrepareQuit: (callback: () => void) => () => void
  openExternal: (url: string) => Promise<void>
  readClipboardText: () => Promise<string>
  writeClipboardText: (text: string) => Promise<void>
  showTerminalContextMenu: (
    sessionId: string,
    hasSelection: boolean
  ) => Promise<'copy' | 'paste' | 'clear' | null>
  showNotification: (req: ShowNotificationRequest) => void
  setAlertBadge: (count: number) => void
  getAppLanguage: () => Promise<'en' | 'pl'>
  setAppLanguage: (lang: 'en' | 'pl') => Promise<'en' | 'pl'>
  getEventServerPort: () => Promise<number>
  listOllamaModels: () => Promise<{ models: OllamaModelInfo[]; defaultModel: string | null; error?: string }>
  generateHandoff: (req: HandoffGenerateRequest) => Promise<HandoffGenerateResult>
  refineHandoff: (req: HandoffRefineRequest) => Promise<HandoffRefineResult>
  saveHandoff: (req: HandoffSaveRequest) => Promise<HandoffSaveResult>
  listHandoffs: (cwd: string) => Promise<HandoffHistoryItem[]>
  deleteHandoff: (filePath: string, cwd: string) => Promise<HandoffHistoryItem[]>
  onHandoffProgress: (callback: (event: HandoffProgressEvent) => void) => () => void
  getRemoteStatus: () => Promise<RemoteControlStatus>
  startRemoteControl: (instanceName?: string) => Promise<RemoteControlStatus>
  stopRemoteControl: () => Promise<RemoteControlStatus>
  listCustomBackgrounds: () => Promise<CustomBackgroundItem[]>
  addCustomBackground: () => Promise<CustomBackgroundItem | null>
  deleteCustomBackground: (id: string) => Promise<void>
  getUsageQuota: () => Promise<UsageQuotaSnapshot>
  getDefaultAgyModel: () => Promise<string | null>
  getAgyModels: (forceRefresh?: boolean) => Promise<AgyModelEntry[]>
  listHistoricalSessions: () => Promise<HistoricalSession[]>
  mergeWorker: (workerId: string, cleanupAfter?: boolean) => Promise<DirectorMergeResult>
  cleanupWorker: (workerId: string) => Promise<{ ok: boolean; message: string }>
  onDirectorSpawn: (callback: (event: DirectorSpawnEvent) => void) => () => void
  onDirectorCleanup: (callback: (workerId: string) => void) => () => void
  onPtyData: (callback: (event: PtyDataEvent) => void) => () => void
  onPtyExit: (callback: (event: PtyExitEvent) => void) => () => void
  onPtyRemoteUrl: (callback: (event: PtyRemoteUrlEvent) => void) => () => void
  onAgentEvent: (callback: (event: AgentStatusEvent) => void) => () => void
  onFocusSession: (callback: (sessionId: string) => void) => () => void
  onMenuPaste: (callback: (text: string) => void) => () => void
  onMenuCopy: (callback: () => void) => () => void
}
