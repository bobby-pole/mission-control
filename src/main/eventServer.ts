import * as http from 'http'
import type { AgentStatus, AgentStatusEvent, DirectorSpawnRequest } from '../shared/types'
import type { DirectorService } from './directorService'
import { extractContextPercentFromTranscript } from './sessionHistoryService'

const VALID_STATUSES = new Set<AgentStatus>(['idle', 'working', 'needs_input', 'done', 'error'])

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8')
      if (body.length > 256 * 1024) {
        req.destroy()
        reject(new Error('Payload too large'))
      }
    })
    req.on('end', () => {
      try {
        resolve((JSON.parse(body || '{}') as Record<string, unknown>) || {})
      } catch {
        reject(new Error('Invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(data))
}

export class EventServer {
  private server: http.Server | null = null
  private listeningPort = 0
  private director: DirectorService | null = null

  constructor(private readonly onEvent: (event: AgentStatusEvent) => void) {}

  setDirector(director: DirectorService): void {
    this.director = director
  }

  get port(): number {
    return this.listeningPort
  }

  async start(): Promise<number> {
    if (this.server && this.listeningPort > 0) {
      return this.listeningPort
    }

    return new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1')
        const pathname = parsedUrl.pathname

        if (req.method === 'GET' && pathname === '/health') {
          sendJson(res, 200, { ok: true, port: this.listeningPort })
          return
        }

        // --- Multi-Agent Mission Director API ---
        if (pathname.startsWith('/api/director/')) {
          if (!this.director) {
            sendJson(res, 503, { error: 'Director service not ready' })
            return
          }

          if (req.method === 'GET' && pathname === '/api/director/status') {
            const parentSessionId = parsedUrl.searchParams.get('parentSessionId') || undefined
            const workerId = parsedUrl.searchParams.get('workerId') || undefined
            const workers = await this.director.getStatus(parentSessionId, workerId)
            sendJson(res, 200, { ok: true, workers })
            return
          }

          if (req.method === 'POST' && pathname === '/api/director/spawn') {
            try {
              const body = await readJsonBody(req)
              const title = typeof body.title === 'string' ? body.title.trim() : ''
              const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
              const parentSessionId =
                typeof body.parentSessionId === 'string' ? body.parentSessionId.trim() : ''
              if (!title || !prompt) {
                sendJson(res, 400, { error: 'Missing required title or prompt' })
                return
              }
              const spawnReq: DirectorSpawnRequest = {
                parentSessionId: parentSessionId || 'coordinator',
                title,
                prompt,
                cwd: typeof body.cwd === 'string' ? body.cwd : undefined,
                profile: typeof body.profile === 'string' ? (body.profile as DirectorSpawnRequest['profile']) : undefined,
                useWorktree: typeof body.useWorktree === 'boolean' ? body.useWorktree : true
              }
              const worker = await this.director.spawnWorker(spawnReq)
              sendJson(res, 200, { ok: true, worker })
            } catch (err) {
              sendJson(res, 400, { error: err instanceof Error ? err.message : 'Spawn failed' })
            }
            return
          }

          if (req.method === 'POST' && pathname === '/api/director/merge') {
            try {
              const body = await readJsonBody(req)
              const workerId = typeof body.workerId === 'string' ? body.workerId.trim() : ''
              const cleanupAfter = body.cleanupAfter !== false
              if (!workerId) {
                sendJson(res, 400, { error: 'Missing workerId' })
                return
              }
              const result = await this.director.mergeWorker(workerId, cleanupAfter)
              sendJson(res, result.ok ? 200 : 409, result)
            } catch (err) {
              sendJson(res, 400, { error: err instanceof Error ? err.message : 'Merge failed' })
            }
            return
          }

          if (req.method === 'POST' && pathname === '/api/director/cleanup') {
            try {
              const body = await readJsonBody(req)
              const workerId = typeof body.workerId === 'string' ? body.workerId.trim() : ''
              if (!workerId) {
                sendJson(res, 400, { error: 'Missing workerId' })
                return
              }
              const result = await this.director.cleanupWorker(workerId)
              sendJson(res, 200, result)
            } catch (err) {
              sendJson(res, 400, { error: err instanceof Error ? err.message : 'Cleanup failed' })
            }
            return
          }

          sendJson(res, 404, { error: 'Unknown director endpoint' })
          return
        }

        // --- Agent Hook Status Event ---
        if (req.method !== 'POST' || pathname !== '/event') {
          sendJson(res, 404, { error: 'Not found' })
          return
        }

        try {
          const parsed = (await readJsonBody(req)) as Partial<AgentStatusEvent>
          const sessionId = typeof parsed.sessionId === 'string' ? parsed.sessionId.trim() : ''
          const status = parsed.status
          if (!sessionId || !status || !VALID_STATUSES.has(status)) {
            sendJson(res, 400, { error: 'Invalid sessionId or status' })
            return
          }

          const transcriptPath =
            typeof parsed.transcriptPath === 'string' && parsed.transcriptPath.trim()
              ? parsed.transcriptPath.trim().slice(0, 1024)
              : undefined
          const source = typeof parsed.source === 'string' ? parsed.source.slice(0, 64) : undefined
          const contextPercent = transcriptPath
            ? extractContextPercentFromTranscript(
                transcriptPath,
                source?.toLowerCase().includes('claude') ? 'claude' : 'agy'
              )
            : undefined

          const event: AgentStatusEvent = {
            sessionId,
            status,
            message: typeof parsed.message === 'string' ? parsed.message.slice(0, 240) : undefined,
            source,
            transcriptPath,
            modelName:
              typeof parsed.modelName === 'string' && parsed.modelName.trim()
                ? parsed.modelName.trim().slice(0, 128)
                : undefined,
            contextPercent,
            timestamp: Date.now()
          }

          this.onEvent(event)
          sendJson(res, 200, { ok: true })
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON' })
        }
      })

      server.on('error', reject)
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        if (address && typeof address === 'object') {
          this.server = server
          this.listeningPort = address.port
          resolve(address.port)
        } else {
          reject(new Error('Failed to bind local event server'))
        }
      })
    })
  }

  stop(): void {
    if (this.server) {
      this.server.close()
      this.server = null
      this.listeningPort = 0
    }
  }
}
