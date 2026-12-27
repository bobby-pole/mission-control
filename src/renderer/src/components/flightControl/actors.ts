import type { AgentStatus, LaunchProfile } from '@shared/types'
import { CHARACTER_MANIFESTS } from './spriteManifest'
import {
  findPathAStar,
  getWanderTiles,
  gridToWorld,
  INTERACTIVE_SPOTS,
  isoDepth,
  STANDBY_POSTS,
  WORKSTATIONS,
  type GridPoint,
  type WorkstationSlot
} from './grid'

export interface FlightStationData {
  id: string
  title: string
  profile: LaunchProfile
  status: AgentStatus
  isActiveOutput: boolean
  isSelected: boolean
  exited: boolean
  modelName?: string
}

export interface StationHitbox {
  id: string
  x: number
  y: number
  w: number
  h: number
}

export type FacingDir = 'SE' | 'SW' | 'NE' | 'NW'

export type ActorBehavior =
  | 'seated_work'
  | 'seated_think'
  | 'seated_alert'
  | 'seated_error'
  | 'seated_idle'
  | 'standing_up'
  | 'sitting_down'
  | 'walking_to_seat'
  | 'walking_idle'
  | 'standby_work'
  | 'idle_coffee'
  | 'idle_yoyo'
  | 'idle_plane'
  | 'idle_chat'
  | 'idle_stand'

export interface PaperAirplane {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
}

export interface IsoActor {
  id: string
  charIndex: number
  /** Assigned physical desk (0..7), or null if >8 terminals are open (Floor Engineer mode) */
  workstationId: number | null
  /** Assigned standing post index when workstationId is null */
  standbyPostId: number
  /** Continuous fine grid coordinates (cx, cy where 1 unit = 0.5 world tile) */
  gx: number
  gy: number
  facing: FacingDir
  behavior: ActorBehavior
  /** Remaining A* fine-cell waypoints */
  path: GridPoint[]
  /** Seconds remaining in current state/transition/idle animation */
  stateTimer: number
  /** Pause timer when yielding to another walking actor */
  yieldTimer: number
  /** Continuous walk phase timer (reset when starting to walk from rest) */
  walkTime: number
  /** Brief swivel transition timer when turning chair between NE and SE */
  swivelTimer: number
  /** Animation phase accumulator (seconds) */
  animTime: number
  /** Chat partner actor id when chatting */
  chatPartnerId: string | null
  /** Optional short speech bubble text */
  bubbleText: string | null
  /** Cooldown before throwing next paper airplane */
  planeLaunched: boolean
  /** Deterministic pseudo-random seed per actor */
  seed: number
}

const CHAT_PHRASES = ['LGTM!', 'PR?', 'T-10s', 'KAWA?', 'OK!', 'GO/NO', 'SYNC', 'NASA!']
const WANDER_TILES = getWanderTiles()

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

function nextRand(actor: IsoActor): number {
  actor.seed = (actor.seed * 1664525 + 1013904223) >>> 0
  return actor.seed / 4294967296
}

function getWorkstation(id: number): WorkstationSlot {
  return WORKSTATIONS[id % WORKSTATIONS.length]
}

function isBusyStatus(st: FlightStationData): 'work' | 'alert' | 'error' | 'idle' {
  if (st.exited) return 'idle'
  if (st.status === 'error') return 'error'
  if (st.status === 'needs_input') return 'alert'
  if (st.status === 'working' || st.isActiveOutput) return 'work'
  return 'idle'
}

function dirFromDelta(dx: number, dy: number): FacingDir {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'SE' : 'NW'
  }
  return dy >= 0 ? 'SW' : 'NE'
}

export function isSeatedBehavior(b: ActorBehavior): boolean {
  return (
    b === 'seated_work' ||
    b === 'seated_think' ||
    b === 'seated_alert' ||
    b === 'seated_error' ||
    b === 'seated_idle'
  )
}

/** True when the seated actor has swiveled their chair to face the viewer (or is turning to get up/sit down) */
export function isChairSwiveledForward(b: ActorBehavior): boolean {
  return (
    b === 'seated_think' ||
    b === 'seated_alert' ||
    b === 'seated_error' ||
    b === 'seated_idle' ||
    b === 'standing_up' ||
    b === 'sitting_down'
  )
}

function buildBlockedActorCells(actors: Map<string, IsoActor>, excludeId: string): Set<string> {
  const blocked = new Set<string>()
  for (const other of actors.values()) {
    if (other.id === excludeId) continue
    if (isSeatedBehavior(other.behavior)) continue
    blocked.add(`${Math.round(other.gx)},${Math.round(other.gy)}`)
    if (other.path.length > 0) {
      blocked.add(`${other.path[0].gx},${other.path[0].gy}`)
    }
  }
  return blocked
}

export function syncAndStepActors(
  stations: FlightStationData[],
  actors: Map<string, IsoActor>,
  airplanes: PaperAirplane[],
  dt: number
): void {
  const clampedDt = Math.min(0.1, Math.max(0.001, dt))
  const activeIds = new Set(stations.map((s) => s.id))

  // Remove actors for closed terminals
  for (const id of Array.from(actors.keys())) {
    if (!activeIds.has(id)) actors.delete(id)
  }

  // Track occupied desks & characters
  const usedWorkstations = new Set<number>()
  const usedChars = new Set<number>()
  let nextStandby = 0
  for (const a of actors.values()) {
    if (a.workstationId !== null) usedWorkstations.add(a.workstationId)
    usedChars.add(a.charIndex)
  }

  // Promote a Floor Engineer to a physical desk if one opened up
  for (const a of actors.values()) {
    if (a.workstationId === null && usedWorkstations.size < WORKSTATIONS.length) {
      for (let i = 0; i < WORKSTATIONS.length; i++) {
        if (!usedWorkstations.has(i)) {
          a.workstationId = i
          usedWorkstations.add(i)
          break
        }
      }
    }
  }

  stations.forEach((st, idx) => {
    if (!actors.has(st.id)) {
      let wsId: number | null = null
      for (let i = 0; i < WORKSTATIONS.length; i++) {
        if (!usedWorkstations.has(i)) {
          wsId = i
          usedWorkstations.add(i)
          break
        }
      }

      // Assign character sheets deterministically starting from 0 so char-0 (4x8) is always active first
      let charIndex = 0
      for (let c = 0; c < 6; c++) {
        if (!usedChars.has(c)) {
          charIndex = c
          break
        }
      }
      usedChars.add(charIndex)

      const standbyId = nextStandby++ % STANDBY_POSTS.length
      const busy = isBusyStatus(st)

      if (wsId !== null) {
        const ws = getWorkstation(wsId)
        actors.set(st.id, {
          id: st.id,
          charIndex,
          workstationId: wsId,
          standbyPostId: standbyId,
          gx: ws.chairRenderCx,
          gy: ws.chairRenderCy,
          facing: 'NE',
          behavior:
            busy === 'work'
              ? 'seated_work'
              : busy === 'alert'
                ? 'seated_alert'
                : busy === 'error'
                  ? 'seated_error'
                  : 'seated_idle',
          path: [],
          stateTimer: 5.0 + (idx % 4) * 2.5,
          yieldTimer: 0,
          walkTime: 0,
          swivelTimer: 0,
          animTime: idx * 0.4,
          chatPartnerId: null,
          bubbleText: busy === 'alert' ? '?' : busy === 'error' ? 'ERR' : null,
          planeLaunched: false,
          seed: hashString(st.id) + 1337
        })
      } else {
        // >8 terminals: spawn at an available standing Floor Engineer post
        const post = STANDBY_POSTS[standbyId]
        actors.set(st.id, {
          id: st.id,
          charIndex,
          workstationId: null,
          standbyPostId: standbyId,
          gx: post.cx,
          gy: post.cy,
          facing: post.faceDir,
          behavior: busy === 'idle' ? 'idle_stand' : 'standby_work',
          path: [],
          stateTimer: 4.5 + (idx % 3) * 1.5,
          yieldTimer: 0,
          walkTime: 0,
          swivelTimer: 0,
          animTime: idx * 0.4,
          chatPartnerId: null,
          bubbleText: busy === 'alert' ? '?' : busy === 'error' ? 'ERR' : null,
          planeLaunched: false,
          seed: hashString(st.id) + 1337
        })
      }
    }
  })

  // Build set of currently occupied seats for A* avoidance
  const occupiedSeats = new Set<string>()
  for (const a of actors.values()) {
    if (a.workstationId !== null && isSeatedBehavior(a.behavior)) {
      const ws = getWorkstation(a.workstationId)
      occupiedSeats.add(`${ws.seatCx},${ws.seatCy}`)
    }
  }

  // Step each actor's state machine
  for (const st of stations) {
    const actor = actors.get(st.id)
    if (!actor) continue

    actor.animTime += clampedDt
    actor.stateTimer -= clampedDt
    if (actor.swivelTimer > 0) actor.swivelTimer = Math.max(0, actor.swivelTimer - clampedDt)
    if (actor.behavior === 'walking_idle' || actor.behavior === 'walking_to_seat') {
      actor.walkTime += clampedDt
    } else {
      actor.walkTime = 0
    }
    const prevSeatedForward = isChairSwiveledForward(actor.behavior)

    const busy = isBusyStatus(st)
    const blockedActors = buildBlockedActorCells(actors, actor.id)

    // --- Floor Engineer mode (>8 terminals, no physical desk assigned) ---
    if (actor.workstationId === null) {
      const post = STANDBY_POSTS[actor.standbyPostId % STANDBY_POSTS.length]
      if (busy !== 'idle') {
        actor.chatPartnerId = null
        actor.planeLaunched = false
        actor.bubbleText = busy === 'alert' ? '?' : busy === 'error' ? 'ERR' : null

        if (Math.round(actor.gx) === post.cx && Math.round(actor.gy) === post.cy) {
          actor.gx = post.cx
          actor.gy = post.cy
          actor.facing = busy === 'work' ? post.faceDir : 'SE'
          actor.behavior = 'standby_work'
          actor.path = []
        } else {
          if (actor.behavior !== 'walking_to_seat' || actor.path.length === 0) {
            actor.path = findPathAStar(
              { gx: actor.gx, gy: actor.gy },
              { gx: post.cx, gy: post.cy },
              occupiedSeats,
              blockedActors
            )
            actor.behavior = 'walking_to_seat'
          }
          stepAlongPath(actor, actors, clampedDt, 3.0, occupiedSeats, () => {
            actor.gx = post.cx
            actor.gy = post.cy
            actor.facing = busy === 'work' ? post.faceDir : 'SE'
            actor.behavior = 'standby_work'
          })
        }
        continue
      }
      // If idle, fall through to normal wandering below!
      if (actor.behavior === 'standby_work') {
        actor.behavior = 'idle_stand'
        actor.bubbleText = null
        actor.stateTimer = 3.0 + nextRand(actor) * 3.0
      }
    }

    const ws = actor.workstationId !== null ? getWorkstation(actor.workstationId) : null

    // 1. Urgent status (working / needs_input / error) at assigned desk
    if (busy !== 'idle' && ws) {
      actor.chatPartnerId = null
      actor.planeLaunched = false

      if (isSeatedBehavior(actor.behavior)) {
        actor.gx = ws.chairRenderCx
        actor.gy = ws.chairRenderCy
        actor.facing = 'NE'

        if (busy === 'alert') {
          actor.behavior = 'seated_alert'
          actor.bubbleText = '?'
        } else if (busy === 'error') {
          actor.behavior = 'seated_error'
          actor.bubbleText = 'ERR'
        } else {
          actor.bubbleText = null
          if (actor.behavior !== 'seated_work' && actor.behavior !== 'seated_think') {
            actor.behavior = 'seated_work'
            actor.stateTimer = 6 + nextRand(actor) * 6
          } else if (actor.stateTimer <= 0) {
            if (actor.behavior === 'seated_work' && nextRand(actor) < 0.2) {
              actor.behavior = 'seated_think'
              actor.stateTimer = 2.2 + nextRand(actor) * 1.5
            } else {
              actor.behavior = 'seated_work'
              actor.stateTimer = 6.0 + nextRand(actor) * 7.0
            }
          }
        }
        if (prevSeatedForward !== isChairSwiveledForward(actor.behavior)) {
          actor.swivelTimer = 0.16
        }
        continue
      }

      if (actor.behavior === 'sitting_down') {
        actor.bubbleText = busy === 'alert' ? '?' : busy === 'error' ? 'ERR' : null
        if (actor.stateTimer <= 0) {
          actor.gx = ws.chairRenderCx
          actor.gy = ws.chairRenderCy
          actor.behavior =
            busy === 'alert' ? 'seated_alert' : busy === 'error' ? 'seated_error' : 'seated_work'
          actor.stateTimer = 6
        }
        continue
      }

      // Walk back to assigned seat via A*
      if (actor.behavior !== 'walking_to_seat' || actor.path.length === 0) {
        const path = findPathAStar(
          { gx: actor.gx, gy: actor.gy },
          { gx: ws.seatCx, gy: ws.seatCy },
          occupiedSeats,
          blockedActors
        )
        actor.path = path
        actor.behavior = 'walking_to_seat'
        actor.bubbleText = busy === 'alert' ? '?' : busy === 'error' ? 'ERR' : null
        if (path.length === 0 && Math.hypot(actor.gx - ws.seatCx, actor.gy - ws.seatCy) <= 1.2) {
          actor.behavior = 'sitting_down'
          actor.stateTimer = 0.22
          continue
        }
      }

      actor.bubbleText = busy === 'alert' ? '?' : busy === 'error' ? 'ERR' : null
      stepAlongPath(actor, actors, clampedDt, busy === 'alert' ? 3.8 : 3.2, occupiedSeats, () => {
        actor.gx = ws.seatCx
        actor.gy = ws.seatCy
        actor.facing = 'NE'
        actor.behavior = 'sitting_down'
        actor.stateTimer = 0.22
      })
      continue
    }

    // 2. Idle status -> rest swiveled in chair, occasionally stand up, stroll calmly via A*
    if (
      actor.behavior === 'seated_work' ||
      actor.behavior === 'seated_think' ||
      actor.behavior === 'seated_alert' ||
      actor.behavior === 'seated_error'
    ) {
      actor.behavior = 'seated_idle'
      actor.bubbleText = null
      actor.stateTimer = 6.5 + nextRand(actor) * 7.0
      if (prevSeatedForward !== isChairSwiveledForward(actor.behavior)) {
        actor.swivelTimer = 0.16
      }
      continue
    }

    if (actor.behavior === 'seated_idle' && ws) {
      actor.gx = ws.chairRenderCx
      actor.gy = ws.chairRenderCy
      if (actor.stateTimer <= 0) {
        actor.gx = ws.seatCx
        actor.gy = ws.seatCy
        actor.behavior = 'standing_up'
        actor.stateTimer = 0.22
        actor.facing = 'SE'
      }
      continue
    }

    if (actor.behavior === 'standing_up' && ws) {
      if (actor.stateTimer <= 0) {
        actor.gx = ws.seatCx
        actor.gy = ws.seatCy
        pickNextIdleGoal(actor, actors, occupiedSeats, blockedActors)
      }
      continue
    }

    if (actor.behavior === 'sitting_down' && ws) {
      if (actor.stateTimer <= 0) {
        actor.gx = ws.chairRenderCx
        actor.gy = ws.chairRenderCy
        actor.behavior = 'seated_idle'
        actor.stateTimer = 8.0 + nextRand(actor) * 8.0
      }
      continue
    }

    if (actor.behavior === 'walking_to_seat' && ws) {
      stepAlongPath(actor, actors, clampedDt, 2.3, occupiedSeats, () => {
        actor.gx = ws.seatCx
        actor.gy = ws.seatCy
        actor.facing = 'NE'
        actor.behavior = 'sitting_down'
        actor.stateTimer = 0.22
      })
      continue
    }

    if (actor.behavior === 'walking_idle') {
      stepAlongPath(actor, actors, clampedDt, 2.2, occupiedSeats, () => {
        startArrivedIdleAction(actor, actors)
      })
      continue
    }

    // Performing an idle action
    if (actor.behavior === 'idle_plane' && !actor.planeLaunched && actor.animTime >= 0.35) {
      actor.planeLaunched = true
      const wp = gridToWorld(actor.gx + 0.5, actor.gy + 0.5)
      const dir = actor.facing === 'SW' || actor.facing === 'NW' ? -1 : 1
      airplanes.push({
        x: wp.x + dir * 22,
        y: wp.y - 44,
        vx: dir * (82 + nextRand(actor) * 26),
        vy: -18 - nextRand(actor) * 14,
        life: 0,
        maxLife: 2.0
      })
    }

    if (actor.behavior === 'idle_chat') {
      const phase = Math.floor(actor.animTime * 0.7) % 2
      const partner = actor.chatPartnerId ? actors.get(actor.chatPartnerId) : null
      if (!partner || partner.behavior !== 'idle_chat') {
        actor.chatPartnerId = null
        actor.bubbleText = null
        actor.stateTimer = Math.min(actor.stateTimer, 0.2)
      } else {
        const isFirst = actor.id < partner.id
        if ((isFirst && phase === 0) || (!isFirst && phase === 1)) {
          const phraseIdx = (Math.floor(actor.animTime * 0.35) + actor.charIndex) % CHAT_PHRASES.length
          actor.bubbleText = CHAT_PHRASES[phraseIdx]
        } else {
          actor.bubbleText = null
        }
      }
    }

    if (actor.stateTimer <= 0) {
      actor.bubbleText = null
      actor.chatPartnerId = null
      actor.planeLaunched = false
      if (ws && nextRand(actor) < 0.45) {
        const path = findPathAStar(
          { gx: actor.gx, gy: actor.gy },
          { gx: ws.seatCx, gy: ws.seatCy },
          occupiedSeats,
          blockedActors
        )
        if (path.length > 0) {
          actor.path = path
          actor.behavior = 'walking_to_seat'
          continue
        }
      }
      pickNextIdleGoal(actor, actors, occupiedSeats, blockedActors)
    }
  }

  // Step flying paper airplanes
  for (let i = airplanes.length - 1; i >= 0; i--) {
    const p = airplanes[i]
    p.life += clampedDt
    p.x += p.vx * clampedDt
    p.y += p.vy * clampedDt + Math.sin(p.life * 5) * 12 * clampedDt
    p.vy += 18 * clampedDt
    if (p.life >= p.maxLife) {
      airplanes.splice(i, 1)
    }
  }
}

function stepAlongPath(
  actor: IsoActor,
  actors: Map<string, IsoActor>,
  dt: number,
  speedCellsPerSec: number,
  occupiedSeats: Set<string>,
  onArrive: () => void
): void {
  if (actor.path.length === 0) {
    onArrive()
    return
  }

  // Check if next cell is physically occupied by another non-seated actor
  const nextCell = actor.path[0]
  let blockedByOther = false
  for (const other of actors.values()) {
    if (other.id === actor.id || isSeatedBehavior(other.behavior)) continue
    const dist = Math.hypot(other.gx - nextCell.gx, other.gy - nextCell.gy)
    if (dist < 0.95) {
      blockedByOther = true
      break
    }
  }

  if (blockedByOther) {
    actor.yieldTimer += dt
    if (actor.yieldTimer > 0.45 && actor.path.length > 0) {
      actor.yieldTimer = 0
      const goal = actor.path[actor.path.length - 1]
      const blockedActors = buildBlockedActorCells(actors, actor.id)
      const rerouted = findPathAStar(
        { gx: actor.gx, gy: actor.gy },
        goal,
        occupiedSeats,
        blockedActors
      )
      if (rerouted.length > 0) {
        actor.path = rerouted
      } else if (actor.behavior === 'walking_idle') {
        // Pick a fresh open destination instead of getting stuck in a narrow corridor
        actor.path = []
        actor.behavior = 'idle_stand'
        actor.stateTimer = 1.8
      }
    }
    return
  }

  actor.yieldTimer = 0
  let moveBudget = speedCellsPerSec * dt
  while (moveBudget > 0 && actor.path.length > 0) {
    const target = actor.path[0]
    const dx = target.gx - actor.gx
    const dy = target.gy - actor.gy
    const dist = Math.hypot(dx, dy)
    if (dist <= moveBudget) {
      actor.gx = target.gx
      actor.gy = target.gy
      moveBudget -= dist
      actor.path.shift()
    } else {
      actor.gx += (dx / dist) * moveBudget
      actor.gy += (dy / dist) * moveBudget
      actor.facing = dirFromDelta(dx, dy)
      moveBudget = 0
    }
  }

  if (actor.path.length === 0) {
    onArrive()
  }
}

function pickNextIdleGoal(
  actor: IsoActor,
  actors: Map<string, IsoActor>,
  occupiedSeats: Set<string>,
  blockedActors: Set<string>
): void {
  const roll = nextRand(actor)

  // 1. Walk over to chat with another idle standing/action actor (28%)
  if (roll < 0.28) {
    const candidates = Array.from(actors.values()).filter(
      (other) =>
        other.id !== actor.id &&
        (other.behavior === 'idle_stand' ||
          other.behavior === 'idle_coffee' ||
          other.behavior === 'idle_yoyo')
    )
    if (candidates.length > 0) {
      const partner = candidates[Math.floor(nextRand(actor) * candidates.length)]
      const adjOffsets = [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2]
      ]
      for (const [ox, oy] of adjOffsets) {
        const goal = { gx: Math.round(partner.gx) + ox, gy: Math.round(partner.gy) + oy }
        const path = findPathAStar({ gx: actor.gx, gy: actor.gy }, goal, occupiedSeats, blockedActors)
        if (path.length > 0 && path.length <= 28) {
          actor.path = path
          actor.behavior = 'walking_idle'
          actor.chatPartnerId = partner.id
          return
        }
      }
    }
  }

  // 2. Visit an interactive room spot (45%)
  if (roll < 0.73) {
    const spot = INTERACTIVE_SPOTS[Math.floor(nextRand(actor) * INTERACTIVE_SPOTS.length)]
    const path = findPathAStar(
      { gx: actor.gx, gy: actor.gy },
      { gx: spot.standCx, gy: spot.standCy },
      occupiedSeats,
      blockedActors
    )
    if (path.length > 0) {
      actor.path = path
      actor.behavior = 'walking_idle'
      actor.chatPartnerId = null
      return
    }
  }

  // 3. Random walkable aisle cell
  for (let tries = 0; tries < 8; tries++) {
    const t = WANDER_TILES[Math.floor(nextRand(actor) * WANDER_TILES.length)]
    if (blockedActors.has(`${t.gx},${t.gy}`)) continue
    const path = findPathAStar({ gx: actor.gx, gy: actor.gy }, t, occupiedSeats, blockedActors)
    if (path.length > 0) {
      actor.path = path
      actor.behavior = 'walking_idle'
      actor.chatPartnerId = null
      return
    }
  }

  startArrivedIdleAction(actor, actors)
}

function startArrivedIdleAction(actor: IsoActor, actors: Map<string, IsoActor>): void {
  const gx = Math.round(actor.gx)
  const gy = Math.round(actor.gy)

  if (actor.chatPartnerId) {
    const partner = actors.get(actor.chatPartnerId)
    if (
      partner &&
      Math.hypot(partner.gx - actor.gx, partner.gy - actor.gy) <= 3.0 &&
      !isSeatedBehavior(partner.behavior) &&
      partner.behavior !== 'walking_to_seat'
    ) {
      actor.behavior = 'idle_chat'
      actor.facing = dirFromDelta(partner.gx - actor.gx, partner.gy - actor.gy)
      actor.stateTimer = 4.2 + nextRand(actor) * 3.0
      partner.behavior = 'idle_chat'
      partner.chatPartnerId = actor.id
      partner.facing = dirFromDelta(actor.gx - partner.gx, actor.gy - partner.gy)
      partner.stateTimer = actor.stateTimer
      return
    }
    actor.chatPartnerId = null
  }

  const spot = INTERACTIVE_SPOTS.find((s) => s.standCx === gx && s.standCy === gy)
  if (spot) {
    actor.facing = spot.faceDir
    if (spot.kind === 'coffee' || spot.kind === 'water') {
      actor.behavior = 'idle_coffee'
      actor.stateTimer = 6.0 + nextRand(actor) * 4.5
      return
    }
    if (spot.kind === 'corridor') {
      actor.behavior = nextRand(actor) < 0.4 ? 'idle_coffee' : 'idle_stand'
      actor.stateTimer = 5.0 + nextRand(actor) * 4.0
      return
    }
  }

  const r = nextRand(actor)
  actor.facing = nextRand(actor) < 0.5 ? 'SE' : 'SW'
  if (r < 0.42) {
    actor.behavior = 'idle_stand'
    actor.stateTimer = 4.5 + nextRand(actor) * 4.0
  } else if (r < 0.72) {
    actor.behavior = 'idle_coffee'
    actor.stateTimer = 5.5 + nextRand(actor) * 4.0
  } else if (r < 0.9) {
    actor.behavior = 'idle_yoyo'
    actor.stateTimer = 5.0 + nextRand(actor) * 3.5
  } else {
    actor.behavior = 'idle_plane'
    actor.planeLaunched = false
    actor.animTime = 0
    actor.stateTimer = 3.2
  }
}

export interface ActorFrameSelection {
  row: number
  col: number
  flipX: boolean
  seatOffsetX: number
  seatOffsetY: number
  centerAnchorX: boolean
  /** True when the seated sprite includes the swivel chair itself */
  hasIntegratedChair: boolean
  depth: number
}

export function hasActorIntegratedChair(actor: IsoActor): boolean {
  return CHARACTER_MANIFESTS[actor.charIndex]?.layout === '4x8'
}

export function selectActorFrame(actor: IsoActor): ActorFrameSelection {
  const depth = isoDepth(actor.gx + 0.5, actor.gy + 0.5)
  const is4x8 = hasActorIntegratedChair(actor)

  if (is4x8) {
    switch (actor.behavior) {
      case 'seated_work': {
        if (actor.swivelTimer > 0) {
          return { row: 2, col: 2, flipX: false, seatOffsetX: 2, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
        }
        const col = Math.floor(actor.animTime * 4.5) % 2
        return { row: 2, col, flipX: false, seatOffsetX: 1, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
      }
      case 'seated_idle':
      case 'seated_think': {
        if (actor.swivelTimer > 0) {
          return { row: 2, col: 2, flipX: false, seatOffsetX: 2, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
        }
        return { row: 2, col: 3, flipX: false, seatOffsetX: 2, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
      }
      case 'seated_alert': {
        if (actor.swivelTimer > 0) {
          return { row: 2, col: 2, flipX: false, seatOffsetX: 2, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
        }
        const col = 4 + (Math.floor(actor.animTime * 4.0) % 2)
        return { row: 2, col, flipX: false, seatOffsetX: 2, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
      }
      case 'seated_error': {
        if (actor.swivelTimer > 0) {
          return { row: 2, col: 2, flipX: false, seatOffsetX: 2, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
        }
        const col = 6 + (Math.floor(actor.animTime * 5.0) % 2)
        return { row: 2, col, flipX: false, seatOffsetX: 2, seatOffsetY: 3, centerAnchorX: true, hasIntegratedChair: true, depth: depth + 0.03 }
      }
      case 'standing_up':
      case 'sitting_down': {
        return { row: 3, col: 0, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth: depth + 0.08 }
      }
      case 'standby_work': {
        if (actor.bubbleText === '?') {
          const col = 1 + (Math.floor(actor.animTime * 4.0) % 2)
          return { row: 3, col, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
        }
        if (actor.facing === 'NE') return { row: 1, col: 0, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
        if (actor.facing === 'NW') return { row: 1, col: 0, flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
        return { row: 3, col: 1, flipX: actor.facing === 'SW', seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      case 'walking_to_seat':
      case 'walking_idle': {
        // First 0.16s plays the start-of-step weight-shift frame (col 1), then smooth 6-frame loop (cols 2..7)
        const col =
          actor.walkTime < 0.16
            ? 1
            : 2 + (Math.floor((actor.walkTime - 0.16) * 8.0) % 6)
        const isBack = actor.facing === 'NE' || actor.facing === 'NW'
        const flipX = actor.facing === 'SW' || actor.facing === 'NW'
        return { row: isBack ? 1 : 0, col, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      case 'idle_chat': {
        const flipX = actor.facing === 'SW' || actor.facing === 'NW'
        const col = 1 + (Math.floor(actor.animTime * 2.6) % 2)
        return { row: 3, col, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      case 'idle_coffee': {
        const flipX = actor.facing === 'SW' || actor.facing === 'NW'
        const col = 3 + (Math.floor(actor.animTime * 1.4) % 2)
        return { row: 3, col, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      case 'idle_yoyo': {
        const flipX = actor.facing === 'SW' || actor.facing === 'NW'
        const col = 5 + (Math.floor(actor.animTime * 3.0) % 2)
        return { row: 3, col, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      case 'idle_plane': {
        const flipX = actor.facing === 'SW' || actor.facing === 'NW'
        // Hold/throw pose during first 0.95s, then lower arm back to relaxed stance
        if (actor.animTime >= 0.95) {
          return { row: 0, col: 0, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
        }
        return { row: 3, col: 7, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      case 'idle_stand':
      default: {
        if (actor.facing === 'NE') return { row: 1, col: 0, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
        if (actor.facing === 'NW') return { row: 1, col: 0, flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
        if (actor.facing === 'SW') return { row: 0, col: 0, flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
        return { row: 0, col: 0, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
    }
  }

  switch (actor.behavior) {
    case 'seated_work': {
      const col = Math.floor(actor.animTime * 5.0) % 2
      return { row: 2, col, flipX: false, seatOffsetX: 1, seatOffsetY: -1, centerAnchorX: true, hasIntegratedChair: false, depth: depth + 0.03 }
    }
    case 'seated_idle': {
      return { row: 2, col: 2, flipX: false, seatOffsetX: 9, seatOffsetY: -3, centerAnchorX: true, hasIntegratedChair: false, depth: depth + 0.03 }
    }
    case 'seated_think': {
      return { row: 2, col: 2, flipX: false, seatOffsetX: 9, seatOffsetY: -3, centerAnchorX: true, hasIntegratedChair: false, depth: depth + 0.03 }
    }
    case 'seated_alert': {
      return { row: 2, col: 3, flipX: false, seatOffsetX: 9, seatOffsetY: -3, centerAnchorX: true, hasIntegratedChair: false, depth: depth + 0.03 }
    }
    case 'seated_error': {
      return { row: 2, col: 4, flipX: false, seatOffsetX: 9, seatOffsetY: -3, centerAnchorX: true, hasIntegratedChair: false, depth: depth + 0.03 }
    }
    case 'standing_up':
    case 'sitting_down': {
      return { row: 1, col: 4, flipX: false, seatOffsetX: 1, seatOffsetY: 0, centerAnchorX: true, hasIntegratedChair: false, depth: depth + 0.03 }
    }
    case 'standby_work': {
      if (actor.facing === 'NE') return { row: 1, col: 0, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      if (actor.facing === 'NW') return { row: 1, col: 0, flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      return { row: 3, col: 0, flipX: actor.facing === 'SW', seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
    }
    case 'walking_to_seat':
    case 'walking_idle': {
      const step = Math.floor(actor.animTime * 5.8)
      if (actor.facing === 'SE') {
        return { row: 0, col: 1 + (step % 4), flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      if (actor.facing === 'SW') {
        return { row: 0, col: 1 + (step % 4), flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      if (actor.facing === 'NE') {
        return { row: 1, col: 1 + (step % 3), flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      }
      return { row: 1, col: 1 + (step % 3), flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
    }
    case 'idle_chat': {
      const flipX = actor.facing === 'SW' || actor.facing === 'NW'
      return { row: 3, col: 0, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
    }
    case 'idle_coffee': {
      const flipX = actor.facing === 'SW' || actor.facing === 'NW'
      return { row: 3, col: 1, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
    }
    case 'idle_yoyo': {
      const flipX = actor.facing === 'SW' || actor.facing === 'NW'
      const col = 2 + (Math.floor(actor.animTime * 3.0) % 2)
      return { row: 3, col, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
    }
    case 'idle_plane': {
      const flipX = actor.facing === 'SW' || actor.facing === 'NW'
      return { row: 3, col: 4, flipX, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
    }
    case 'idle_stand':
    default: {
      if (actor.facing === 'NE') return { row: 1, col: 0, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      if (actor.facing === 'NW') return { row: 1, col: 0, flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      if (actor.facing === 'SW') return { row: 0, col: 0, flipX: true, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
      return { row: 0, col: 0, flipX: false, seatOffsetX: 0, seatOffsetY: 0, centerAnchorX: false, hasIntegratedChair: false, depth }
    }
  }
}
