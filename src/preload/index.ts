import { contextBridge, ipcRenderer } from 'electron'
import type {
  AgentStatusEvent,
  CreatePtyRequest,
  DirectorSpawnEvent,
  HandoffGenerateRequest,
  HandoffProgressEvent,
  HandoffRefineRequest,
  HandoffSaveRequest,
  MissionControlApi,
  PtyDataEvent,
  PtyExitEvent,
  PtyRemoteUrlEvent,
  ShowNotificationRequest,
  SummarizeSessionRequest
} from '../shared/types'

const api: MissionControlApi = {
  listProjects: () => ipcRenderer.invoke('projects:list'),
  browseDirectory: () => ipcRenderer.invoke('projects:browse'),
  createPty: (req: CreatePtyRequest) => ipcRenderer.invoke('pty:create', req),
  writePty: (id: string, data: string) => ipcRenderer.send('pty:write', id, data),
  resizePty: (id: string, cols: number, rows: number) => ipcRenderer.send('pty:resize', id, cols, rows),
  killPty: (id: string) => ipcRenderer.invoke('pty:kill', id),
  hasActiveChild: (id: string) => ipcRenderer.invoke('pty:hasActiveChild', id),
  getActiveChildInfo: (id: string) => ipcRenderer.invoke('pty:getActiveChildInfo', id),
  getSessionBuffer: (id: string, maxLines = 180) =>
    ipcRenderer.invoke('pty:getBuffer', id, maxLines),
  summarizeSession: (req: SummarizeSessionRequest) =>
    ipcRenderer.invoke('session:summarize', req),
  confirmQuit: () => ipcRenderer.send('app:confirm-quit'),
  onPrepareQuit: (callback: () => void) => {
    const listener = (): void => {
      callback()
    }
    ipcRenderer.on('app:prepare-quit', listener)
    return () => ipcRenderer.removeListener('app:prepare-quit', listener)
  },
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  readClipboardText: () => ipcRenderer.invoke('clipboard:read'),
  writeClipboardText: (text: string) => ipcRenderer.invoke('clipboard:write', text),
  showTerminalContextMenu: (sessionId: string, hasSelection: boolean) =>
    ipcRenderer.invoke('terminal:context-menu', sessionId, hasSelection),
  showNotification: (req: ShowNotificationRequest) => ipcRenderer.send('notification:show', req),
  setAlertBadge: (count: number) => ipcRenderer.send('app:set-badge', count),
  getAppLanguage: () => ipcRenderer.invoke('app:get-language'),
  setAppLanguage: (lang: 'en' | 'pl') => ipcRenderer.invoke('app:set-language', lang),
  getEventServerPort: () => ipcRenderer.invoke('events:port'),
  listOllamaModels: () => ipcRenderer.invoke('handoff:models'),
  generateHandoff: (req: HandoffGenerateRequest) => ipcRenderer.invoke('handoff:generate', req),
  refineHandoff: (req: HandoffRefineRequest) => ipcRenderer.invoke('handoff:refine', req),
  saveHandoff: (req: HandoffSaveRequest) => ipcRenderer.invoke('handoff:save', req),
  listHandoffs: (cwd: string) => ipcRenderer.invoke('handoff:list', cwd),
  deleteHandoff: (filePath: string, cwd: string) =>
    ipcRenderer.invoke('handoff:delete', filePath, cwd),
  onHandoffProgress: (callback: (event: HandoffProgressEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: HandoffProgressEvent): void => {
      callback(payload)
    }
    ipcRenderer.on('handoff:progress', listener)
    return () => ipcRenderer.removeListener('handoff:progress', listener)
  },
  getRemoteStatus: () => ipcRenderer.invoke('remote:status'),
  startRemoteControl: (instanceName?: string) =>
    ipcRenderer.invoke('remote:start', instanceName),
  stopRemoteControl: () => ipcRenderer.invoke('remote:stop'),
  listCustomBackgrounds: () => ipcRenderer.invoke('backgrounds:list'),
  addCustomBackground: () => ipcRenderer.invoke('backgrounds:add'),
  deleteCustomBackground: (id: string) => ipcRenderer.invoke('backgrounds:delete', id),
  getUsageQuota: () => ipcRenderer.invoke('usage:quota'),
  getDefaultAgyModel: () => ipcRenderer.invoke('usage:default-model'),
  getAgyModels: (forceRefresh?: boolean) => ipcRenderer.invoke('agy:models', Boolean(forceRefresh)),
  listHistoricalSessions: () => ipcRenderer.invoke('sessions:history'),
  mergeWorker: (workerId: string, cleanupAfter = true) =>
    ipcRenderer.invoke('director:merge', workerId, cleanupAfter),
  cleanupWorker: (workerId: string) => ipcRenderer.invoke('director:cleanup', workerId),
  onPtyData: (callback: (event: PtyDataEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PtyDataEvent): void => {
      callback(payload)
    }
    ipcRenderer.on('pty:data', listener)
    return () => ipcRenderer.removeListener('pty:data', listener)
  },
  onPtyExit: (callback: (event: PtyExitEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PtyExitEvent): void => {
      callback(payload)
    }
    ipcRenderer.on('pty:exit', listener)
    return () => ipcRenderer.removeListener('pty:exit', listener)
  },
  onPtyRemoteUrl: (callback: (event: PtyRemoteUrlEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PtyRemoteUrlEvent): void => {
      callback(payload)
    }
    ipcRenderer.on('pty:remote-url', listener)
    return () => ipcRenderer.removeListener('pty:remote-url', listener)
  },
  onAgentEvent: (callback: (event: AgentStatusEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AgentStatusEvent): void => {
      callback(payload)
    }
    ipcRenderer.on('agent:event', listener)
    return () => ipcRenderer.removeListener('agent:event', listener)
  },
  onFocusSession: (callback: (sessionId: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, sessionId: string): void => {
      callback(sessionId)
    }
    ipcRenderer.on('notification:focus-session', listener)
    return () => ipcRenderer.removeListener('notification:focus-session', listener)
  },
  onMenuPaste: (callback: (text: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, text: string): void => {
      callback(text)
    }
    ipcRenderer.on('menu:paste', listener)
    return () => ipcRenderer.removeListener('menu:paste', listener)
  },
  onMenuCopy: (callback: () => void) => {
    const listener = (): void => {
      callback()
    }
    ipcRenderer.on('menu:copy', listener)
    return () => ipcRenderer.removeListener('menu:copy', listener)
  },
  onDirectorSpawn: (callback: (event: DirectorSpawnEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: DirectorSpawnEvent): void => {
      callback(payload)
    }
    ipcRenderer.on('director:spawn', listener)
    return () => ipcRenderer.removeListener('director:spawn', listener)
  },
  onDirectorCleanup: (callback: (workerId: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, workerId: string): void => {
      callback(workerId)
    }
    ipcRenderer.on('director:cleanup', listener)
    return () => ipcRenderer.removeListener('director:cleanup', listener)
  }
}

contextBridge.exposeInMainWorld('missionControl', api)
