// Fine-grained 2x isometric tile grid (0.5-tile resolution: 26x24 cells) calibrated to room-shell.jpg (1600x900).
// Cell (cx, cy) corresponds to world tile (cx / 2, cy / 2).
// Single source of truth for projection, wall/furniture collision, stairs/doorways, lighting zones, and A*.

export const SUB = 2
export const GRID_COLS = 13 * SUB // 26
export const GRID_ROWS = 12 * SUB // 24

// Calibrated affine basis on 1600x900 room-shell.jpg (in full-tile units)
export const ISO_ORIGIN_X = 758
export const ISO_ORIGIN_Y = 326
export const ISO_UX = 38.5
export const ISO_UY = 21.8
export const ISO_VX = -38.5
export const ISO_VY = 21.8

export type TileKind = 'wall' | 'walkable' | 'blocked' | 'seat' | 'interact' | 'standby'

export interface GridPoint {
  /** Fine cell X (integer in 0..GRID_COLS-1, where 1 unit = 0.5 world tile) */
  gx: number
  /** Fine cell Y (integer in 0..GRID_ROWS-1, where 1 unit = 0.5 world tile) */
  gy: number
}

export interface ScreenPoint {
  x: number
  y: number
}

/** Convert fine grid coordinates (cx, cy) -> 1600x900 room-shell pixel coordinates */
export function gridToWorld(cx: number, cy: number): ScreenPoint {
  const tx = cx / SUB
  const ty = cy / SUB
  return {
    x: ISO_ORIGIN_X + tx * ISO_UX + ty * ISO_VX,
    y: ISO_ORIGIN_Y + tx * ISO_UY + ty * ISO_VY
  }
}

/** Painter's algorithm sort key in fine grid coordinates */
export function isoDepth(cx: number, cy: number): number {
  return (cx + cy) / SUB
}

export interface WorkstationSlot {
  id: number
  callsign: string
  /** Console bounding box in fine grid coords */
  consoleCx: number
  consoleCy: number
  consoleW: number
  consoleH: number
  /** Fine grid cell directly in front (SW) where agent enters/exits chair */
  seatCx: number
  seatCy: number
  /** Sub-cell anchor for swivel chair & seated agent */
  chairRenderCx: number
  chairRenderCy: number
}

export const WORKSTATIONS: WorkstationSlot[] = [
  // Row 0 — Front row facing the Big Board (cy = 0, seat = 2)
  { id: 0, callsign: 'FLIGHT', consoleCx: 4,  consoleCy: 0,  consoleW: 4, consoleH: 2, seatCx: 5,  seatCy: 2,  chairRenderCx: 5.1,  chairRenderCy: 2.65 },
  { id: 1, callsign: 'CAPCOM', consoleCx: 10, consoleCy: 0,  consoleW: 4, consoleH: 2, seatCx: 11, seatCy: 2,  chairRenderCx: 11.1, chairRenderCy: 2.65 },
  { id: 2, callsign: 'FIDO',   consoleCx: 16, consoleCy: 0,  consoleW: 4, consoleH: 2, seatCx: 17, seatCy: 2,  chairRenderCx: 17.1, chairRenderCy: 2.65 },

  // Row 1 — Middle row (cy = 6, seat = 8 — uniform 6-cell spacing)
  { id: 3, callsign: 'GUIDO',  consoleCx: 4,  consoleCy: 6,  consoleW: 4, consoleH: 2, seatCx: 5,  seatCy: 8,  chairRenderCx: 5.1,  chairRenderCy: 8.65 },
  { id: 4, callsign: 'EECOM',  consoleCx: 10, consoleCy: 6,  consoleW: 4, consoleH: 2, seatCx: 11, seatCy: 8,  chairRenderCx: 11.1, chairRenderCy: 8.65 },
  { id: 5, callsign: 'GNC',    consoleCx: 16, consoleCy: 6,  consoleW: 4, consoleH: 2, seatCx: 17, seatCy: 8,  chairRenderCx: 17.1, chairRenderCy: 8.65 },

  // Row 2 — Rear row (cy = 12, seat = 14 — uniform 6-cell spacing)
  { id: 6, callsign: 'RETRO',  consoleCx: 6,  consoleCy: 12, consoleW: 4, consoleH: 2, seatCx: 7,  seatCy: 14, chairRenderCx: 7.1,  chairRenderCy: 14.65 },
  { id: 7, callsign: 'TELMU',  consoleCx: 13, consoleCy: 12, consoleW: 4, consoleH: 2, seatCx: 14, seatCy: 14, chairRenderCx: 14.1, chairRenderCy: 14.65 }
]

/** Standing "Floor Engineer" posts used when more than 8 terminals are open */
export const STANDBY_POSTS: Array<{ cx: number; cy: number; faceDir: 'SE' | 'SW' | 'NE' | 'NW' }> = [
  { cx: 3,  cy: 5,  faceDir: 'NE' },
  { cx: 9,  cy: 5,  faceDir: 'NE' },
  { cx: 15, cy: 5,  faceDir: 'NE' },
  { cx: 11, cy: 11, faceDir: 'NE' },
  { cx: 19, cy: 11, faceDir: 'NW' },
  { cx: 3,  cy: 11, faceDir: 'SE' }
]

export interface InteractiveSpot {
  id: string
  kind: 'coffee' | 'water' | 'cabinet' | 'corridor'
  propCx: number | null
  propCy: number | null
  propW: number
  propH: number
  standCx: number
  standCy: number
  faceDir: 'SE' | 'SW' | 'NE' | 'NW'
}

export const INTERACTIVE_SPOTS: InteractiveSpot[] = [
  { id: 'coffee',    kind: 'coffee',   propCx: 0,  propCy: 15, propW: 2, propH: 2, standCx: 2,  standCy: 15, faceDir: 'NW' },
  { id: 'hall-east', kind: 'corridor', propCx: null, propCy: null, propW: 0, propH: 0, standCx: 21, standCy: 16, faceDir: 'SW' },
  { id: 'hall-west', kind: 'corridor', propCx: null, propCy: null, propW: 0, propH: 0, standCx: 9,  standCy: 20, faceDir: 'SE' }
]

const GRID_ASCII_MAP: string[] = [
  '..##XXX.##XXX.##XXX#######', // 00
  '..##XXX.##XXX.##XXX#######', // 01
  '..X##S...##S...##S...#####', // 02
  '..X..................#####', // 03
  '..I..................#####', // 04
  '...P.....P.....P.....#####', // 05
  '..#.XXX.##XXX.##XXX..##..#', // 06
  '..##XXX.##XXX.##XXX......#', // 07
  '..###S...#.S...##S......##', // 08
  '..#..................##.##', // 09
  '..#.................###.##', // 10
  '..#P.......P.......P###.##', // 11
  '....##XXX..##XXXX.I.###..#', // 12
  '....##XXX..##XXXX...###..#', // 13
  '##...##S....##S.....###..#', // 14
  '##..................###.##', // 15
  '##..................######', // 16
  '#####...##################', // 17
  '######..##############.###', // 18
  '######..##..........######', // 19
  '######...I.........#######', // 20
  '........##################', // 21
  '.......###################', // 22
  '.......###################'  // 23
]

const CHAR_TO_TILE: Record<string, TileKind> = {
  '#': 'wall',
  X: 'blocked',
  '.': 'walkable',
  S: 'seat',
  I: 'interact',
  P: 'standby'
}

/** Build the 2x fine-resolution occupancy grid from the verified ASCII layout */
export function createOccupancyGrid(): TileKind[][] {
  return GRID_ASCII_MAP.map((row) =>
    Array.from(row).map((ch) => CHAR_TO_TILE[ch] ?? 'wall')
  )
}

export const MOCR_GRID = createOccupancyGrid()

const GRID_STORAGE_KEY = 'mc-mocr-grid-v8'

/** Load user-painted grid overrides from localStorage if present */
export function loadSavedGridOverrides(): void {
  if (typeof localStorage === 'undefined') return
  try {
    const raw = localStorage.getItem(GRID_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as TileKind[][]
    if (!Array.isArray(parsed) || parsed.length !== GRID_ROWS) return
    for (let cy = 0; cy < GRID_ROWS; cy++) {
      if (!Array.isArray(parsed[cy]) || parsed[cy].length !== GRID_COLS) continue
      for (let cx = 0; cx < GRID_COLS; cx++) {
        MOCR_GRID[cy][cx] = parsed[cy][cx]
      }
    }
  } catch {
    // ignore corrupt saved grid
  }
}

export function saveGridOverrides(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(GRID_STORAGE_KEY, JSON.stringify(MOCR_GRID))
  } catch {
    // ignore storage quota
  }
}

export function resetGridToDefault(): void {
  const fresh = createOccupancyGrid()
  for (let cy = 0; cy < GRID_ROWS; cy++) {
    for (let cx = 0; cx < GRID_COLS; cx++) {
      MOCR_GRID[cy][cx] = fresh[cy][cx]
    }
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(GRID_STORAGE_KEY)
  }
}

export function toggleGridCellWalkable(cx: number, cy: number, forceWalkable?: boolean): TileKind | null {
  if (cy < 0 || cy >= GRID_ROWS || cx < 0 || cx >= GRID_COLS) return null
  const cur = MOCR_GRID[cy][cx]
  if (cur === 'seat') return cur
  const next: TileKind =
    forceWalkable !== undefined
      ? forceWalkable
        ? 'walkable'
        : 'wall'
      : cur === 'wall' || cur === 'blocked'
        ? 'walkable'
        : 'wall'
  MOCR_GRID[cy][cx] = next
  saveGridOverrides()
  return next
}

/** Export compact ASCII map of walkable vs blocked/wall cells for pasting into chat */
export function exportGridAscii(): string {
  const charMap: Record<TileKind, string> = {
    wall: '#',
    blocked: 'X',
    walkable: '.',
    seat: 'S',
    interact: 'I',
    standby: 'P'
  }
  return MOCR_GRID.map((row, cy) => `${String(cy).padStart(2, '0')}: ${row.map((k) => charMap[k]).join('')}`).join('\n')
}

/** Convert 1600x900 world pixel coordinates -> fine grid cell (cx, cy) */
export function worldToGrid(x: number, y: number): GridPoint {
  const dx = x - ISO_ORIGIN_X
  const dy = y - ISO_ORIGIN_Y
  const det = ISO_UX * ISO_VY - ISO_VX * ISO_UY
  const tx = (dx * ISO_VY - dy * ISO_VX) / det
  const ty = (ISO_UX * dy - ISO_UY * dx) / det
  return {
    gx: Math.floor(tx * SUB),
    gy: Math.floor(ty * SUB)
  }
}

/**
 * Dynamic lighting factor (0.48 in dimmed NASA corridors -> 1.0 in lit MOCR-2).
 */
export function getZoneLightLevel(cx: number, cy: number): number {
  if (cx <= 19.5 && cy <= 17.5) return 1.0
  if (cx > 19.5 && cy <= 17.5) {
    const t = Math.min(1, Math.max(0, (cx - 19.5) / 1.8))
    return 1.0 - t * 0.48
  }
  if (cy > 17.5) {
    const t = Math.min(1, Math.max(0, (cy - 17.5) / 1.8))
    return 1.0 - t * 0.48
  }
  return 0.52
}

/**
 * 4-connected A* pathfinder over the 2x fine grid (MOCR_GRID).
 * Strictly avoids walls, blocked furniture, occupied seats, AND other actors' reserved cells!
 */
export function findPathAStar(
  start: GridPoint,
  goal: GridPoint,
  blockedSeats?: Set<string>,
  blockedActors?: Set<string>
): GridPoint[] {
  const sx = Math.round(start.gx)
  const sy = Math.round(start.gy)
  const gx = Math.round(goal.gx)
  const gy = Math.round(goal.gy)

  if (sx === gx && sy === gy) return []
  if (gy < 0 || gy >= GRID_ROWS || gx < 0 || gx >= GRID_COLS) return []

  const key = (x: number, y: number): string => `${x},${y}`
  const isPassable = (x: number, y: number): boolean => {
    if (y < 0 || y >= GRID_ROWS || x < 0 || x >= GRID_COLS) return false
    const kind = MOCR_GRID[y][x]
    if (kind === 'wall' || kind === 'blocked') return false
    if (x === sx && y === sy) return true
    if (blockedActors?.has(key(x, y))) return false
    if (x === gx && y === gy) return true
    if (kind === 'seat' && blockedSeats?.has(key(x, y))) return false
    return true
  }

  if (!isPassable(gx, gy)) return []

  const open: Array<{ x: number; y: number; g: number; f: number }> = [
    { x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) }
  ]
  const cameFrom = new Map<string, GridPoint>()
  const gScore = new Map<string, number>([[key(sx, sy), 0]])
  const closed = new Set<string>()

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]

  while (open.length > 0) {
    let bestIdx = 0
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i
    }
    const cur = open.splice(bestIdx, 1)[0]
    const ck = key(cur.x, cur.y)
    if (cur.x === gx && cur.y === gy) {
      const path: GridPoint[] = []
      let p: GridPoint | undefined = { gx: cur.x, gy: cur.y }
      while (p && !(p.gx === sx && p.gy === sy)) {
        path.push(p)
        p = cameFrom.get(key(p.gx, p.gy))
      }
      path.reverse()
      return path
    }
    closed.add(ck)

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx
      const ny = cur.y + dy
      const nk = key(nx, ny)
      if (closed.has(nk) || !isPassable(nx, ny)) continue
      const stepCost = MOCR_GRID[ny][nx] === 'seat' && !(nx === gx && ny === gy) ? 2.5 : 1.0
      const tentativeG = cur.g + stepCost
      const prevG = gScore.get(nk)
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nk, { gx: cur.x, gy: cur.y })
        gScore.set(nk, tentativeG)
        const h = Math.abs(gx - nx) + Math.abs(gy - ny)
        const existing = open.find((o) => o.x === nx && o.y === ny)
        if (existing) {
          existing.g = tentativeG
          existing.f = tentativeG + h
        } else {
          open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + h })
        }
      }
    }
  }

  return []
}

/** Collect all walkable lounge/aisle cells for casual wandering */
export function getWanderTiles(): GridPoint[] {
  const tiles: GridPoint[] = []
  for (let cy = 0; cy < GRID_ROWS; cy++) {
    for (let cx = 0; cx < GRID_COLS; cx++) {
      const k = MOCR_GRID[cy][cx]
      if (k === 'walkable' || k === 'interact') {
        tiles.push({ gx: cx, gy: cy })
      }
    }
  }
  return tiles
}
