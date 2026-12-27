import { execFile } from 'child_process'
import * as crypto from 'crypto'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { promisify } from 'util'
import type {
  AgentStatus,
  DirectorMergeResult,
  DirectorSpawnEvent,
  DirectorSpawnRequest,
  DirectorWorkerInfo,
  LaunchProfile
} from '../shared/types'

const execFileAsync = promisify(execFile)

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'task'
  )
}

async function runGit(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync('git', args, { cwd, timeout: 15000 })
}

async function getGitRepoRoot(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await runGit(cwd, ['rev-parse', '--show-toplevel'])
    const root = stdout.trim()
    return root && fs.existsSync(root) ? root : null
  } catch {
    return null
  }
}

function ensureWorktreesExcluded(repoRoot: string): void {
  try {
    const excludePath = path.join(repoRoot, '.git', 'info', 'exclude')
    if (!fs.existsSync(excludePath)) return
    const content = fs.readFileSync(excludePath, 'utf8')
    if (!content.includes('.worktrees/')) {
      const prefix = content.endsWith('\n') || content.length === 0 ? '' : '\n'
      fs.appendFileSync(excludePath, `${prefix}.worktrees/\n`)
    }
  } catch {
    // ignore non-standard .git layouts
  }
}

export class DirectorService {
  private workers = new Map<string, DirectorWorkerInfo>()

  constructor(
    private readonly emitSpawn: (event: DirectorSpawnEvent) => void,
    private readonly emitCleanup: (workerId: string) => void
  ) {}

  async spawnWorker(req: DirectorSpawnRequest): Promise<DirectorWorkerInfo> {
    const baseCwd = req.cwd?.trim() || os.homedir()
    const profile: LaunchProfile = req.profile || 'agy'
    const workerId = crypto.randomUUID()
    const shortId = workerId.slice(0, 6)
    const slug = slugify(req.title)

    let effectiveCwd = baseCwd
    let repoRoot: string | undefined
    let worktreePath: string | undefined
    let branchName: string | undefined

    if (req.useWorktree !== false) {
      const detectedRoot = await getGitRepoRoot(baseCwd)
      if (detectedRoot) {
        repoRoot = detectedRoot
        ensureWorktreesExcluded(detectedRoot)
        const wtDir = path.join(detectedRoot, '.worktrees', `${slug}-${shortId}`)
        const branch = `mc/${slug}-${shortId}`
        fs.mkdirSync(path.dirname(wtDir), { recursive: true })
        await runGit(detectedRoot, ['worktree', 'add', '-b', branch, wtDir])
        effectiveCwd = wtDir
        worktreePath = wtDir
        branchName = branch
      }
    }

    const info: DirectorWorkerInfo = {
      workerId,
      parentSessionId: req.parentSessionId,
      title: req.title.trim() || `Worker ${shortId}`,
      cwd: effectiveCwd,
      repoRoot,
      worktreePath,
      branchName,
      profile,
      status: 'working',
      exited: false,
      createdAt: Date.now()
    }
    this.workers.set(workerId, info)

    this.emitSpawn({
      workerId,
      parentSessionId: info.parentSessionId,
      title: info.title,
      cwd: info.cwd,
      profile: info.profile,
      prompt: req.prompt,
      repoRoot: info.repoRoot,
      worktreePath: info.worktreePath,
      branchName: info.branchName
    })

    return info
  }

  updateWorkerStatus(sessionId: string, status?: AgentStatus, exited?: boolean): void {
    const worker = this.workers.get(sessionId)
    if (!worker) return
    if (status) worker.status = status
    if (typeof exited === 'boolean') worker.exited = exited
  }

  async getStatus(parentSessionId?: string, workerId?: string): Promise<DirectorWorkerInfo[]> {
    const list = Array.from(this.workers.values()).filter((w) => {
      if (workerId && w.workerId !== workerId) return false
      if (parentSessionId && w.parentSessionId !== parentSessionId) return false
      return true
    })

    await Promise.all(
      list.map(async (w) => {
        try {
          const { stdout } = await runGit(w.cwd, ['status', '--short'])
          w.dirtyFiles = stdout.trim() ? stdout.trim().split('\n').length : 0
        } catch {
          w.dirtyFiles = undefined
        }
      })
    )

    return list
  }

  async mergeWorker(workerId: string, cleanupAfter = true): Promise<DirectorMergeResult> {
    const worker = this.workers.get(workerId)
    if (!worker) {
      return { ok: false, message: 'Nie znaleziono workera w rejestrze Mission Director.' }
    }
    if (!worker.repoRoot || !worker.branchName) {
      return { ok: false, message: 'Ten worker nie działa w izolowanym git worktree.' }
    }

    try {
      // Auto-commit any uncommitted work in the worker's worktree before merging
      const { stdout: dirty } = await runGit(worker.cwd, ['status', '--short'])
      if (dirty.trim()) {
        await runGit(worker.cwd, ['add', '-A'])
        await runGit(worker.cwd, ['commit', '-m', `chore(worker): ${worker.title}`])
      }

      // Merge worker branch into current branch of repoRoot
      await runGit(worker.repoRoot, [
        'merge',
        '--no-ff',
        worker.branchName,
        '-m',
        `Merge worker: ${worker.title}`
      ])

      const mergedBranch = worker.branchName
      if (cleanupAfter) {
        await this.cleanupWorker(workerId)
      }

      return {
        ok: true,
        message: `Scalono gałąź ${mergedBranch} do głównego repozytorium.`,
        mergedBranch
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // Check for merge conflicts
      try {
        const { stdout: conflictOut } = await runGit(worker.repoRoot, [
          'diff',
          '--name-only',
          '--diff-filter=U'
        ])
        const conflicts = conflictOut
          .trim()
          .split('\n')
          .filter(Boolean)
        if (conflicts.length > 0) {
          return {
            ok: false,
            message: `Konflikt podczas scalania gałęzi ${worker.branchName}. Rozwiąż konflikty w repozytorium.`,
            conflicts
          }
        }
      } catch {
        // ignore conflict inspection failure
      }
      return { ok: false, message: `Błąd scalania: ${msg}` }
    }
  }

  async cleanupWorker(workerId: string): Promise<{ ok: boolean; message: string }> {
    const worker = this.workers.get(workerId)
    if (!worker) {
      this.emitCleanup(workerId)
      return { ok: true, message: 'Zamknięto kartę workera.' }
    }

    try {
      if (worker.repoRoot && worker.worktreePath && fs.existsSync(worker.worktreePath)) {
        await runGit(worker.repoRoot, ['worktree', 'remove', '--force', worker.worktreePath])
      }
      if (worker.repoRoot && worker.branchName) {
        await runGit(worker.repoRoot, ['branch', '-D', worker.branchName]).catch(() => {})
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, message: `Błąd usuwania worktree: ${msg}` }
    } finally {
      this.workers.delete(workerId)
      this.emitCleanup(workerId)
    }

    return { ok: true, message: 'Worktree i gałąź zostały usunięte.' }
  }
}
