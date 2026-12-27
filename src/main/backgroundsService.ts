import { app, BrowserWindow, dialog } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import type { CustomBackgroundItem } from '../shared/types'

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}

function getBackgroundsDir(): string {
  const dir = path.join(app.getPath('userData'), 'backgrounds')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function fileToBackgroundItem(dir: string, filename: string): CustomBackgroundItem | null {
  const ext = path.extname(filename).toLowerCase()
  const mime = MIME_BY_EXT[ext]
  if (!mime) return null
  const fullPath = path.join(dir, filename)
  try {
    const buf = fs.readFileSync(fullPath)
    const displayName = filename.replace(/^\d+-/, '').replace(/\.[^.]+$/, '')
    return {
      id: filename,
      name: displayName || filename,
      dataUrl: `data:${mime};base64,${buf.toString('base64')}`
    }
  } catch {
    return null
  }
}

export function listCustomBackgrounds(): CustomBackgroundItem[] {
  const dir = getBackgroundsDir()
  try {
    const files = fs.readdirSync(dir).sort().reverse()
    const items: CustomBackgroundItem[] = []
    for (const file of files) {
      const item = fileToBackgroundItem(dir, file)
      if (item) items.push(item)
    }
    return items
  } catch {
    return []
  }
}

export async function addCustomBackground(
  win: BrowserWindow | null
): Promise<CustomBackgroundItem | null> {
  const dialogOpts: Electron.OpenDialogOptions = {
    title: 'Wybierz grafikę tła',
    properties: ['openFile'],
    filters: [{ name: 'Obrazy', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
  }

  const result = win
    ? await dialog.showOpenDialog(win, dialogOpts)
    : await dialog.showOpenDialog(dialogOpts)

  if (result.canceled || result.filePaths.length === 0) return null

  const sourcePath = result.filePaths[0]
  const safeBase = path.basename(sourcePath).replace(/[^a-zA-Z0-9._-]/g, '_')
  const filename = `${Date.now()}-${safeBase}`
  const dir = getBackgroundsDir()
  const destPath = path.join(dir, filename)

  fs.copyFileSync(sourcePath, destPath)
  return fileToBackgroundItem(dir, filename)
}

export function deleteCustomBackground(id: string): void {
  if (!id || path.basename(id) !== id) return
  const fullPath = path.join(getBackgroundsDir(), id)
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath)
    }
  } catch {
    // Ignore deletion errors
  }
}
