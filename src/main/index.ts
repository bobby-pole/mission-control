import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  shell,
  Tray
} from 'electron'
import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import {
  addCustomBackground,
  deleteCustomBackground,
  listCustomBackgrounds
} from './backgroundsService'
import { DirectorService } from './directorService'
import { EventServer } from './eventServer'
import {
  deleteHandoff,
  generateHandoff,
  listHandoffs,
  listOllamaModels,
  refineHandoff,
  saveHandoff
} from './handoffService'
import { PtyManager } from './ptyManager'
import { translate, type AppLanguage } from '../shared/i18n'
import { getLanguage, getProjectsDir, setLanguage } from './configService'
import { listHistoricalSessions } from './sessionHistoryService'
import { summarizeSession } from './sessionSummaryService'
import {
  getRemoteControlStatus,
  startRemoteControl,
  stopRemoteControl
} from './remoteControlService'
import {
  extractLatestModelFromTranscript,
  fetchAgyModels,
  fetchUsageQuota,
  readDefaultAgyModel
} from './usageService'
import type {
  CreatePtyRequest,
  HandoffGenerateRequest,
  HandoffRefineRequest,
  HandoffSaveRequest,
  ProjectEntry,
  ProjectsListResult,
  ShowNotificationRequest
} from '../shared/types'

let mainWindow: BrowserWindow | null = null
let ptyManager: PtyManager | null = null
let eventServer: EventServer | null = null
let directorService: DirectorService | null = null
let tray: Tray | null = null
let isQuitting = false
let isCloseDialogOpen = false
let quitFallbackTimer: ReturnType<typeof setTimeout> | null = null

function getProjectsRoot(): string {
  return getProjectsDir()
}

function listProjects(): ProjectsListResult {
  const projectsRoot = getProjectsRoot()
  const homeDir = os.homedir()
  const projects: ProjectEntry[] = []
  let error: string | undefined

  try {
    const entries = fs.readdirSync(projectsRoot, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const fullPath = path.join(projectsRoot, entry.name)
      const isDir =
        entry.isDirectory() ||
        (entry.isSymbolicLink() && fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory())
      if (!isDir) continue
      const isGit = fs.existsSync(path.join(fullPath, '.git'))
      projects.push({
        name: entry.name,
        path: fullPath,
        isGit
      })
    }
    projects.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code
    if (code === 'EPERM' || code === 'EACCES') {
      error = `Brak uprawnień macOS do odczytu ${projectsRoot} (${code}). Nadaj aplikacji dostęp do "Dokumenty" w Ustawieniach systemowych → Prywatność i ochrona → Pliki i foldery.`
    } else {
      error = err instanceof Error ? err.message : String(err)
    }
  }

  return { projectsRoot, homeDir, projects, error }
}

function setupAppMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(process.platform === 'darwin'
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const }
            ]
          }
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        {
          label: 'Copy',
          accelerator: 'CmdOrCtrl+C',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('menu:copy')
            }
          }
        },
        {
          label: 'Paste',
          accelerator: 'CmdOrCtrl+V',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('menu:paste', clipboard.readText())
            }
          }
        },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'front' }]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function forceQuit(): void {
  if (quitFallbackTimer) {
    clearTimeout(quitFallbackTimer)
    quitFallbackTimer = null
  }
  isQuitting = true
  ptyManager?.killAll()
  eventServer?.stop()
  tray?.destroy()
  tray = null
  app.quit()
}

function requestGracefulQuit(): void {
  if (isQuitting) return
  if (!mainWindow || mainWindow.isDestroyed()) {
    forceQuit()
    return
  }
  if (quitFallbackTimer) return
  quitFallbackTimer = setTimeout(() => {
    quitFallbackTimer = null
    forceQuit()
  }, 16_000)
  mainWindow.webContents.send('app:prepare-quit')
}

async function promptCloseOrBackground(): Promise<void> {
  if (isCloseDialogOpen || isQuitting) return
  if (!mainWindow || mainWindow.isDestroyed()) {
    forceQuit()
    return
  }

  isCloseDialogOpen = true
  try {
    const lang = getLanguage()
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      buttons: [
        translate(lang, 'main.btnBackground'),
        translate(lang, 'main.btnQuit'),
        translate(lang, 'common.cancel')
      ],
      defaultId: 0,
      cancelId: 2,
      title: translate(lang, 'main.closeDialogTitle'),
      message: translate(lang, 'main.closeDialogMessage'),
      detail: translate(lang, 'main.closeDialogDetail')
    })

    if (response === 0) {
      mainWindow.hide()
    } else if (response === 1) {
      requestGracefulQuit()
    }
  } finally {
    isCloseDialogOpen = false
  }
}

function getTrayIcon(): Electron.NativeImage {
  if (process.platform === 'darwin') {
    const candidates = [
      path.join(app.getAppPath(), 'resources', 'trayTemplate.png'),
      path.join(process.resourcesPath || '', 'trayTemplate.png'),
      path.join(__dirname, '../../resources/trayTemplate.png')
    ]
    const found = candidates.find((p) => fs.existsSync(p))
    if (!found) return nativeImage.createEmpty()
    const img = nativeImage.createFromPath(found)
    img.setTemplateImage(true)
    return img
  }

  const iconCandidates = [
    path.join(app.getAppPath(), 'resources', 'icon.png'),
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(__dirname, '../../resources/icon.png')
  ]
  const found = iconCandidates.find((p) => fs.existsSync(p))
  if (!found) return nativeImage.createEmpty()
  return nativeImage.createFromPath(found).resize({ width: 22, height: 22 })
}

function setupTray(): void {
  if (tray) return
  const icon = getTrayIcon()
  tray = new Tray(icon)
  if (icon.isEmpty()) {
    tray.setTitle('MC')
  }
  tray.setToolTip('Mission Control')
  const menu = Menu.buildFromTemplate([
    {
      label: 'Pokaż Mission Control',
      click: () => showMainWindow()
    },
    { type: 'separator' },
    {
      label: 'Zakończ Mission Control',
      click: () => forceQuit()
    }
  ])
  tray.setContextMenu(menu)
}

function getAppIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'resources', 'icon.png'),
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(__dirname, '../../resources/icon.png')
  ]
  return candidates.find((p) => fs.existsSync(p))
}

async function openTargetInOs(rawTarget: string): Promise<void> {
  const target = rawTarget.trim()
  if (!target) return

  // Web links -> open in user's running/default browser
  if (/^https?:\/\//i.test(target)) {
    await shell.openExternal(target)
    return
  }

  let localPath: string | null = null

  if (/^file:\/\//i.test(target)) {
    try {
      const parsed = new URL(target)
      localPath = decodeURIComponent(parsed.pathname)
    } catch {
      return
    }
  } else if (target.startsWith('~/')) {
    localPath = path.join(os.homedir(), target.slice(2))
  } else if (target.startsWith('/')) {
    localPath = target
  }

  if (!localPath) return

  // Strip optional line/column suffixes or hash anchors (e.g. file.ts:42:10, file.md#L10-L20)
  localPath = localPath.replace(/#.*$/, '').replace(/:\d+(?::\d+)?$/, '')
  if (!localPath) return

  if (fs.existsSync(localPath)) {
    try {
      const stat = fs.statSync(localPath)
      if (stat.isDirectory()) {
        await shell.openPath(localPath)
      } else {
        // Reveal file selected inside Finder in its parent directory
        shell.showItemInFolder(localPath)
      }
      return
    } catch {
      // Fall through to parent directory fallback
    }
  }

  // If target file doesn't exist, open the nearest existing parent directory in Finder
  let dir = path.dirname(localPath)
  while (dir && dir !== path.dirname(dir) && !fs.existsSync(dir)) {
    dir = path.dirname(dir)
  }
  if (dir && fs.existsSync(dir)) {
    await shell.openPath(dir)
  }
}

function createWindow(): void {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea
  const iconPath = getAppIconPath()
  mainWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1a1b26',
    icon: iconPath,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void openTargetInOs(url)
    return { action: 'deny' }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.maximize()
    mainWindow?.show()
  })

  mainWindow.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()
    void promptCloseOrBackground()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  eventServer = new EventServer((event) => {
    directorService?.updateWorkerStatus(event.sessionId, event.status)

    // If hook sent "auto" or omitted modelName, resolve actual model+effort from transcript.jsonl
    const resolvedModel =
      event.modelName && event.modelName.toLowerCase() !== 'auto'
        ? event.modelName
        : event.transcriptPath
          ? extractLatestModelFromTranscript(event.transcriptPath) || event.modelName
          : event.modelName

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('agent:event', {
        ...event,
        modelName: resolvedModel || undefined
      })
    }
  })
  directorService = new DirectorService(
    (spawnEvent) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('director:spawn', spawnEvent)
      }
    },
    (workerId) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('director:cleanup', workerId)
      }
    }
  )
  eventServer.setDirector(directorService)
  await eventServer.start()

  ptyManager = new PtyManager(
    (event) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pty:data', event)
      }
    },
    (event) => {
      directorService?.updateWorkerStatus(event.id, undefined, true)
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pty:exit', event)
      }
    },
    (event) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pty:remote-url', event)
      }
    },
    () => eventServer?.port ?? 0
  )

  ipcMain.handle('projects:list', () => listProjects())

  ipcMain.handle('projects:browse', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      defaultPath: getProjectsRoot()
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('pty:create', (_event, req: CreatePtyRequest) => {
    if (!ptyManager) throw new Error('PTY manager not initialized')
    return ptyManager.create(req)
  })

  ipcMain.on('pty:write', (_event, id: string, data: string) => {
    ptyManager?.write(id, data)
  })

  ipcMain.on('pty:resize', (_event, id: string, cols: number, rows: number) => {
    ptyManager?.resize(id, cols, rows)
  })

  ipcMain.handle('pty:kill', (_event, id: string) => {
    ptyManager?.kill(id)
  })

  ipcMain.handle('pty:hasActiveChild', (_event, id: string) => {
    return ptyManager ? ptyManager.hasActiveChild(id) : false
  })

  ipcMain.handle('pty:getActiveChildInfo', (_event, id: string) => {
    return ptyManager ? ptyManager.getActiveChildInfo(id) : { active: false, count: 0 }
  })

  ipcMain.handle('pty:getBuffer', (_event, id: string, maxLines = 180) => {
    return ptyManager ? ptyManager.getCleanBuffer(id, maxLines) : ''
  })

  ipcMain.handle('session:summarize', (_event, req) => {
    return summarizeSession(req, (sessionId) => ptyManager?.getCleanBuffer(sessionId, 220) ?? '')
  })

  ipcMain.on('app:confirm-quit', () => {
    forceQuit()
  })

  ipcMain.handle('shell:openExternal', async (_event, url: string) => {
    await openTargetInOs(url)
  })

  ipcMain.handle('clipboard:read', () => clipboard.readText())

  ipcMain.handle('clipboard:write', (_event, text: string) => {
    clipboard.writeText(text)
  })

  ipcMain.handle(
    'terminal:context-menu',
    (event, sessionId: string, hasSelection: boolean) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) return null
      const clipText = clipboard.readText()
      const hasClipboard = clipText.length > 0

      return new Promise<'copy' | 'paste' | 'clear' | null>((resolve) => {
        let resolved = false
        const done = (val: 'copy' | 'paste' | 'clear' | null): void => {
          if (!resolved) {
            resolved = true
            resolve(val)
          }
        }

        const menu = Menu.buildFromTemplate([
          {
            label: 'Kopiuj',
            accelerator: 'CmdOrCtrl+C',
            enabled: hasSelection,
            click: () => done('copy')
          },
          {
            label: 'Wklej',
            accelerator: 'CmdOrCtrl+V',
            enabled: hasClipboard,
            click: () => {
              const latest = clipboard.readText()
              if (latest) {
                win.webContents.send('menu:paste', latest)
              }
              done('paste')
            }
          },
          { type: 'separator' },
          {
            label: 'Wyczyść terminal',
            accelerator: 'CmdOrCtrl+K',
            click: () => done('clear')
          }
        ])

        menu.popup({
          window: win,
          callback: () => {
            setTimeout(() => done(null), 150)
          }
        })
      })
    }
  )

  ipcMain.handle('events:port', () => eventServer?.port ?? 0)

  ipcMain.handle('handoff:models', () => listOllamaModels())

  ipcMain.handle('handoff:generate', (event, req: HandoffGenerateRequest) => {
    return generateHandoff(
      req,
      (sessionId) => ptyManager?.getCleanBuffer(sessionId, 500) ?? '',
      (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('handoff:progress', progress)
        }
      }
    )
  })

  ipcMain.handle('handoff:refine', (event, req: HandoffRefineRequest) => {
    return refineHandoff(
      req,
      (sessionId) => ptyManager?.getCleanBuffer(sessionId, 500) ?? '',
      (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('handoff:progress', progress)
        }
      }
    )
  })

  ipcMain.handle('handoff:save', (_event, req: HandoffSaveRequest) => saveHandoff(req))

  ipcMain.handle('handoff:list', (_event, cwd: string) => listHandoffs(cwd))

  ipcMain.handle('handoff:delete', (_event, filePath: string, cwd: string) =>
    deleteHandoff(filePath, cwd)
  )

  ipcMain.handle('remote:status', () => getRemoteControlStatus())

  ipcMain.handle('remote:start', (_event, instanceName?: string) =>
    startRemoteControl(instanceName || 'mac-studio')
  )

  ipcMain.handle('remote:stop', () => stopRemoteControl())

  ipcMain.handle('backgrounds:list', () => listCustomBackgrounds())

  ipcMain.handle('backgrounds:add', () => addCustomBackground(mainWindow))

  ipcMain.handle('backgrounds:delete', (_event, id: string) => {
    deleteCustomBackground(id)
  })

  ipcMain.handle('app:get-language', () => getLanguage())

  ipcMain.handle('app:set-language', (_event, lang: AppLanguage) => {
    return setLanguage(lang)
  })

  ipcMain.handle('usage:quota', () => fetchUsageQuota())

  ipcMain.handle('usage:default-model', () => readDefaultAgyModel())

  ipcMain.handle('agy:models', (_event, forceRefresh?: boolean) =>
    fetchAgyModels(Boolean(forceRefresh))
  )

  ipcMain.handle('sessions:history', async () => listHistoricalSessions(getProjectsRoot()))

  ipcMain.handle('director:merge', async (_event, workerId: string, cleanupAfter = true) => {
    if (!directorService) return { ok: false, message: 'Director service not ready' }
    return directorService.mergeWorker(workerId, cleanupAfter)
  })

  ipcMain.handle('director:cleanup', async (_event, workerId: string) => {
    if (!directorService) return { ok: false, message: 'Director service not ready' }
    return directorService.cleanupWorker(workerId)
  })

  ipcMain.on('app:set-badge', (_event, count: number) => {
    const label = count > 0 ? String(count) : ''
    if (process.platform === 'darwin') {
      app.dock?.setBadge(label)
    }
    tray?.setTitle(count > 0 ? ` ${count}` : '')
  })

  ipcMain.on('notification:show', (_event, req: ShowNotificationRequest) => {
    const statusLabel =
      req.status === 'needs_input'
        ? 'Czeka na decyzję'
        : req.status === 'error'
          ? 'Błąd agenta'
          : 'Zakończono'

    const title = `${req.title} — ${statusLabel}`
    const body =
      req.message ||
      (req.status === 'needs_input'
        ? 'Agent prosi o Twoją odpowiedź.'
        : 'Praca w terminalu została zakończona.')

    if (process.platform === 'darwin' && req.status === 'needs_input') {
      execFile('afplay', ['/System/Library/Sounds/Glass.aiff'], () => {
        // Ignore sound playback errors
      })
      if (!mainWindow?.isFocused()) {
        app.dock?.bounce('informational')
      }
    }

    const sendOsascriptFallback = (): void => {
      if (process.platform !== 'darwin') return
      const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
      const script = `display notification "${esc(body)}" with title "${esc(title)}"`
      execFile('osascript', ['-e', script], () => {
        // Ignore fallback errors
      })
    }

    if (!Notification.isSupported()) {
      sendOsascriptFallback()
      return
    }

    const notification = new Notification({
      title,
      body,
      silent: true
    })

    notification.on('click', () => {
      showMainWindow()
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('notification:focus-session', req.sessionId)
      }
    })

    notification.on('failed', () => {
      sendOsascriptFallback()
    })

    notification.show()
  })

  setupAppMenu()
  if (process.platform === 'darwin') {
    const iconPath = getAppIconPath()
    if (iconPath) {
      app.dock?.setIcon(nativeImage.createFromPath(iconPath))
    }
  }
  setupTray()
  createWindow()

  app.on('activate', () => {
    showMainWindow()
  })
})

app.on('before-quit', (event) => {
  if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
    event.preventDefault()
    showMainWindow()
    void promptCloseOrBackground()
    return
  }
  ptyManager?.killAll()
  eventServer?.stop()
})

app.on('window-all-closed', () => {
  if (isQuitting) {
    ptyManager?.killAll()
    eventServer?.stop()
    if (process.platform !== 'darwin') {
      app.quit()
    }
  }
})
