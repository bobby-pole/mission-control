import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { promisify } from 'util'
import type { RemoteControlStatus } from '../shared/types'

const execFileAsync = promisify(execFile)

function resolveAgyBinary(): string {
  const localBin = path.join(os.homedir(), '.local', 'bin', 'agy')
  if (fs.existsSync(localBin)) return localBin
  return 'agy'
}

function parseStatusOutput(output: string): RemoteControlStatus {
  const trimmed = output.trim()
  const running =
    /daemon\s+(?:status|state)\s*[:=]\s*(running|active|online|connected)/i.test(trimmed) ||
    /daemon\s+pid\s*[:=]\s*\d+/i.test(trimmed)

  const nameMatch = trimmed.match(/instance name:\s*([^\n(]+)/i)
  const rawName = nameMatch?.[1]?.trim()
  const instanceName =
    rawName && !/not assigned/i.test(rawName) ? rawName : undefined

  return {
    running,
    instanceName,
    raw: trimmed
  }
}

export async function getRemoteControlStatus(): Promise<RemoteControlStatus> {
  try {
    const { stdout, stderr } = await execFileAsync(
      resolveAgyBinary(),
      ['remote-control', 'status'],
      { timeout: 6000 }
    )
    return parseStatusOutput(`${stdout}\n${stderr}`)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Nie udało się sprawdzić statusu agy'
    return {
      running: false,
      raw: '',
      error: message
    }
  }
}

export async function startRemoteControl(instanceName = 'mac-studio'): Promise<RemoteControlStatus> {
  try {
    await execFileAsync(
      resolveAgyBinary(),
      ['remote-control', 'start', '--name', instanceName],
      { timeout: 15000 }
    )
    return await getRemoteControlStatus()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Nie udało się uruchomić Remote Control'
    return {
      running: false,
      raw: '',
      error: message
    }
  }
}

export async function stopRemoteControl(): Promise<RemoteControlStatus> {
  try {
    await execFileAsync(resolveAgyBinary(), ['remote-control', 'stop'], {
      timeout: 10000
    })
    return await getRemoteControlStatus()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Nie udało się zatrzymać Remote Control'
    return {
      running: false,
      raw: '',
      error: message
    }
  }
}
