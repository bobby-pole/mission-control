import roomShellUrl from '../../assets/mocr/room-shell.jpg'
import propsFrontUrl from '../../assets/mocr/props-front.png'
import propsBackUrl from '../../assets/mocr/props-back.png'
import char0Url from '../../assets/mocr/char-0.png'
import char1Url from '../../assets/mocr/char-1.png'
import char2Url from '../../assets/mocr/char-2.png'
import char3Url from '../../assets/mocr/char-3.png'
import char4Url from '../../assets/mocr/char-4.png'
import char5Url from '../../assets/mocr/char-5.png'

import {
  CHARACTER_MANIFESTS,
  ROOM_SHELL_SIZE,
  type SpriteRect
} from './spriteManifest'
import {
  getZoneLightLevel,
  GRID_COLS,
  GRID_ROWS,
  gridToWorld,
  loadSavedGridOverrides,
  MOCR_GRID,
  worldToGrid,
  type GridPoint
} from './grid'
import {
  buildStaticRoomProps,
  buildWorkstationProps,
  drawConsoleLiveOverlay,
  type PropRenderSpec
} from './props'
import {
  hasActorIntegratedChair,
  isChairSwiveledForward,
  isSeatedBehavior,
  selectActorFrame,
  syncAndStepActors,
  type FlightStationData,
  type IsoActor,
  type PaperAirplane,
  type StationHitbox
} from './actors'

export type { FlightStationData, IsoActor, PaperAirplane, StationHitbox }

// Fixed world-to-CSS pixel scale: NEVER scales with window resize!
// Expanding the panel reveals the surrounding dimmed IBM server room, VIP gallery & archive corridors.
export const CAMERA_WORLD_SCALE = 0.72
const WORLD_SCALE = CAMERA_WORLD_SCALE
// Camera centers on the lit main MOCR-2 arena in 1600x900 room-shell space
export const CAMERA_CENTER_X = 790
export const CAMERA_CENTER_Y = 468
// Target rendered character height in 1600x900 world pixels (proportioned cleanly to 114px consoles & 42px chairs)
const ACTOR_WORLD_HEIGHT = 80

interface LoadedAssets {
  room: HTMLImageElement | null
  propsFront: HTMLImageElement | null
  propsBack: HTMLImageElement | null
  chars: Array<HTMLImageElement | null>
  started: boolean
}

const assets: LoadedAssets = {
  room: null,
  propsFront: null,
  propsBack: null,
  chars: [null, null, null, null, null, null],
  started: false
}

const STATIC_PROPS = buildStaticRoomProps()

// Reusable offscreen buffer for shadow-tinting sprites in dimmed corridors/rooms
let tintCanvas: HTMLCanvasElement | null = null
let tintCtx: CanvasRenderingContext2D | null = null

function getTintBuffer(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null
  if (!tintCanvas) {
    tintCanvas = document.createElement('canvas')
    tintCtx = tintCanvas.getContext('2d')
  }
  if (!tintCtx) return null
  const cw = Math.max(1, Math.ceil(w))
  const ch = Math.max(1, Math.ceil(h))
  if (tintCanvas.width < cw || tintCanvas.height < ch) {
    tintCanvas.width = Math.max(tintCanvas.width, cw)
    tintCanvas.height = Math.max(tintCanvas.height, ch)
  }
  tintCtx.clearRect(0, 0, cw, ch)
  return { canvas: tintCanvas, ctx: tintCtx }
}

function loadImage(url: string, onDone: (img: HTMLImageElement) => void, attempt = 0): void {
  const img = new Image()
  img.onload = () => {
    if (typeof img.decode === 'function') {
      img.decode().catch(() => {}).finally(() => onDone(img))
    } else {
      onDone(img)
    }
  }
  img.onerror = () => {
    if (attempt < 3) {
      setTimeout(() => loadImage(url, onDone, attempt + 1), 400 * (attempt + 1))
    }
  }
  img.src = url
}

function ensureAssetsLoaded(onReady: () => void): void {
  if (assets.started) return
  assets.started = true

  loadImage(roomShellUrl, (img) => {
    assets.room = img
    onReady()
  })
  loadImage(propsFrontUrl, (img) => {
    assets.propsFront = img
    onReady()
  })
  loadImage(propsBackUrl, (img) => {
    assets.propsBack = img
    onReady()
  })

  const charUrls = [char0Url, char1Url, char2Url, char3Url, char4Url, char5Url]
  charUrls.forEach((url, idx) => {
    loadImage(url, (img) => {
      assets.chars[idx] = img
      onReady()
    })
  })
}

function drawSpriteWithLighting(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  rect: SpriteRect,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  flipX: boolean,
  lightLevel: number
): void {
  if (lightLevel >= 0.99) {
    ctx.save()
    if (flipX) {
      ctx.translate(dx + dw, dy)
      ctx.scale(-1, 1)
      ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, dw, dh)
    } else {
      ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, dx, dy, dw, dh)
    }
    ctx.restore()
    return
  }

  // Render into offscreen buffer, tint with cool dark shadow using source-atop, then blit
  const buf = getTintBuffer(dw + 2, dh + 2)
  if (!buf) return
  const { canvas: tc, ctx: tctx } = buf
  const bw = Math.ceil(dw)
  const bh = Math.ceil(dh)

  tctx.save()
  tctx.imageSmoothingEnabled = false
  tctx.globalCompositeOperation = 'source-over'
  if (flipX) {
    tctx.translate(dw, 0)
    tctx.scale(-1, 1)
  }
  tctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, dw, dh)
  tctx.restore()

  tctx.save()
  tctx.globalCompositeOperation = 'source-atop'
  const shadowAlpha = Math.min(0.75, Math.max(0, (1 - lightLevel) * 1.05))
  tctx.fillStyle = `rgba(14, 24, 44, ${shadowAlpha.toFixed(3)})`
  tctx.fillRect(0, 0, bw, bh)
  tctx.restore()

  ctx.drawImage(tc, 0, 0, bw, bh, dx, dy, bw, bh)
}

interface DepthItem {
  depth: number
  draw: () => void
}

export interface EngineState {
  actors: Map<string, IsoActor>
  airplanes: PaperAirplane[]
  timeSec: number
  showDebugGrid: boolean
}

export function createEngineState(): EngineState {
  loadSavedGridOverrides()
  return {
    actors: new Map(),
    airplanes: [],
    timeSec: 0,
    showDebugGrid: false
  }
}

/** Convert canvas-local CSS coordinates (mouse X, Y) -> fine grid cell (cx, cy) */
export function screenToGridCell(
  canvas: HTMLCanvasElement,
  cssX: number,
  cssY: number
): GridPoint {
  const cssW = canvas.clientWidth
  const cssH = canvas.clientHeight
  const offsetX = Math.round(cssW / 2 - CAMERA_CENTER_X * WORLD_SCALE)
  const offsetY = Math.round(cssH / 2 - CAMERA_CENTER_Y * WORLD_SCALE)
  const worldX = (cssX - offsetX) / WORLD_SCALE
  const worldY = (cssY - offsetY) / WORLD_SCALE
  return worldToGrid(worldX, worldY)
}

export function renderIsometricFlightControl(
  canvas: HTMLCanvasElement,
  stations: FlightStationData[],
  state: EngineState,
  dt: number,
  hoveredId: string | null,
  onAssetReady: () => void
): StationHitbox[] {
  ensureAssetsLoaded(onAssetReady)

  state.timeSec += Math.min(0.1, Math.max(0.001, dt))
  syncAndStepActors(stations, state.actors, state.airplanes, dt)

  const cssW = canvas.clientWidth
  const cssH = canvas.clientHeight
  if (cssW <= 0 || cssH <= 0) return []

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const targetW = Math.round(cssW * dpr)
  const targetH = Math.round(cssH * dpr)
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) return []

  ctx.save()
  ctx.scale(dpr, dpr)
  ctx.imageSmoothingEnabled = false

  // Deep midnight NASA blueprint backdrop outside room-shell bounds
  ctx.fillStyle = '#0c121b'
  ctx.fillRect(0, 0, cssW, cssH)

  // Fixed-scale camera centered on main MOCR-2 room
  const offsetX = Math.round(cssW / 2 - CAMERA_CENTER_X * WORLD_SCALE)
  const offsetY = Math.round(cssH / 2 - CAMERA_CENTER_Y * WORLD_SCALE)

  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(WORLD_SCALE, WORLD_SCALE)

  // Layer 0: Empty architectural MOCR-2 shell
  if (assets.room && assets.room.complete && assets.room.naturalWidth > 0) {
    ctx.drawImage(assets.room, 0, 0, ROOM_SHELL_SIZE.width, ROOM_SHELL_SIZE.height)
  }

  // Live Big Board telemetry overlays (GMT clock + moving orbital blip)
  drawBigBoardTelemetry(ctx, state.timeSec)

  // Optional Shift+G isometric debug grid & A* path visualization
  if (state.showDebugGrid) {
    drawDebugGrid(ctx, state.actors)
  }

  // Build map from workstationId -> station data & determine turned swivel chairs
  const stationById = new Map<string, FlightStationData>()
  for (const s of stations) stationById.set(s.id, s)

  const stationByWorkstation = new Map<number, FlightStationData>()
  const turnedChairs = new Set<number>()
  const hiddenChairs = new Set<number>()
  for (const actor of state.actors.values()) {
    if (actor.workstationId === null) continue
    const st = stationById.get(actor.id)
    if (st) {
      stationByWorkstation.set(actor.workstationId, st)
    }
    const isTransitioningSeat =
      actor.behavior === 'standing_up' || actor.behavior === 'sitting_down'
    if (isChairSwiveledForward(actor.behavior) && !isTransitioningSeat) {
      turnedChairs.add(actor.workstationId)
    }
    if (isSeatedBehavior(actor.behavior) && hasActorIntegratedChair(actor)) {
      hiddenChairs.add(actor.workstationId)
    }
  }

  const hitboxes: StationHitbox[] = []
  const queue: DepthItem[] = []

  // Queue all static + workstation props
  const allProps: PropRenderSpec[] = [
    ...STATIC_PROPS,
    ...buildWorkstationProps(turnedChairs, hiddenChairs)
  ]

  for (const prop of allProps) {
    const img = prop.sheet === 'front' ? assets.propsFront : assets.propsBack
    if (!img) continue

    const aspect = prop.rect.h / prop.rect.w
    const drawW = prop.drawW
    const drawH = drawW * aspect
    const dx = prop.worldX - drawW * prop.rect.footX
    const dy = prop.worldY - drawH

    // Register console hitbox so clicking either the desk OR the agent focuses that terminal!
    if (prop.kind === 'console' && prop.workstationId !== undefined) {
      const assignedStation = stationByWorkstation.get(prop.workstationId)
      if (assignedStation) {
        hitboxes.push({
          id: assignedStation.id,
          x: offsetX + dx * WORLD_SCALE,
          y: offsetY + dy * WORLD_SCALE,
          w: drawW * WORLD_SCALE,
          h: drawH * WORLD_SCALE
        })
      }
    }

    queue.push({
      depth: prop.depth,
      draw: () => {
        drawSpriteWithLighting(
          ctx,
          img,
          prop.rect,
          dx,
          dy,
          drawW,
          drawH,
          Boolean(prop.flipX),
          prop.lightLevel
        )

        if (prop.kind === 'console' && prop.workstationId !== undefined) {
          const st = stationByWorkstation.get(prop.workstationId)
          let consoleState: 'off' | 'working' | 'needs_input' | 'error' | 'idle' = 'off'
          if (st && !st.exited) {
            if (st.status === 'error') consoleState = 'error'
            else if (st.status === 'needs_input') consoleState = 'needs_input'
            else if (st.status === 'working' || st.isActiveOutput) consoleState = 'working'
            else consoleState = 'idle'
          }
          drawConsoleLiveOverlay(ctx, dx, dy, drawW, drawH, consoleState, state.timeSec)
        }
      }
    })
  }

  // Queue all active actors
  const floatingLabels: Array<() => void> = []

  for (const actor of state.actors.values()) {
    const st = stationById.get(actor.id)
    if (!st) continue

    const charImg = assets.chars[actor.charIndex]
    const manifest = CHARACTER_MANIFESTS[actor.charIndex]
    if (!charImg || !manifest) continue

    const sel = selectActorFrame(actor)
    const rect = manifest.frames[sel.row]?.[sel.col] ?? manifest.frames[0][0]
    const drawH = ACTOR_WORLD_HEIGHT
    const drawW = drawH * (rect.w / rect.h)

    // World position from continuous isometric grid coords
    const wp = isSeatedBehavior(actor.behavior)
      ? gridToWorld(actor.gx, actor.gy)
      : gridToWorld(actor.gx + 0.5, actor.gy + 0.5)

    const anchorX = sel.centerAnchorX ? 0.5 : sel.flipX ? 1 - rect.footX : rect.footX
    const dx = wp.x + sel.seatOffsetX - drawW * anchorX
    const dy = wp.y + 8 + sel.seatOffsetY - drawH
    const light = getZoneLightLevel(actor.gx, actor.gy)
    const isHovered = hoveredId === st.id

    // Actor hitbox (always takes precedence over console hitbox by unshifting)
    hitboxes.unshift({
      id: st.id,
      x: offsetX + (dx - 6) * WORLD_SCALE,
      y: offsetY + (dy - 6) * WORLD_SCALE,
      w: (drawW + 12) * WORLD_SCALE,
      h: (drawH + 12) * WORLD_SCALE
    })

    queue.push({
      depth: sel.depth,
      draw: () => {
        // Subtle ground contact shadow when standing/walking
        if (!isSeatedBehavior(actor.behavior)) {
          ctx.fillStyle = `rgba(0, 0, 0, ${(0.28 * light).toFixed(2)})`
          ctx.beginPath()
          ctx.ellipse(wp.x, wp.y + 6, 13, 6, 0, 0, Math.PI * 2)
          ctx.fill()
        }

        // Hover / selected glowing ring around feet
        if (isHovered || st.isSelected) {
          ctx.strokeStyle = isHovered ? '#38bdf8' : 'rgba(56, 189, 248, 0.55)'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.ellipse(wp.x, wp.y + 6, 18, 9, 0, 0, Math.PI * 2)
          ctx.stroke()
        }

        drawSpriteWithLighting(ctx, charImg, rect, dx, dy, drawW, drawH, sel.flipX, light)

        // Rising pixel steam when sipping coffee
        if (actor.behavior === 'idle_coffee') {
          drawCoffeeSteam(ctx, wp.x + (sel.flipX ? -7 : 7), dy + drawH * 0.32, state.timeSec)
        }

        // Paper airplane held in hand just before launch (first 0.35s of idle_plane)
        if (actor.behavior === 'idle_plane' && !actor.planeLaunched && actor.animTime < 0.35) {
          const dir = sel.flipX ? -1 : 1
          drawPaperAirplane(ctx, {
            x: wp.x + dir * 20,
            y: wp.y - 44,
            vx: dir * 80,
            vy: -16,
            life: 0,
            maxLife: 2
          })
        }
      }
    })

    // Queue speech bubble & hover/status nameplate above all sprites
    floatingLabels.push(() => {
      if (actor.bubbleText) {
        const isAlert = actor.behavior === 'seated_alert' || actor.bubbleText === '?'
        const isErr = actor.behavior === 'seated_error' || actor.bubbleText === 'ERR'
        drawSpeechBubble(
          ctx,
          wp.x,
          dy - 8,
          actor.bubbleText,
          isErr ? '#ef4444' : isAlert ? '#f59e0b' : '#f8fafc',
          isErr || isAlert ? '#111827' : '#0f172a'
        )
      }

      if (isHovered || st.isSelected) {
        drawAgentNameplate(ctx, wp.x, dy - (actor.bubbleText ? 30 : 10), st)
      }
    })
  }

  // Painter's algorithm sort: strictly back-to-front by isometric depth!
  queue.sort((a, b) => a.depth - b.depth)
  for (const item of queue) {
    item.draw()
  }

  // Flying paper airplanes (above furniture & characters)
  for (const plane of state.airplanes) {
    drawPaperAirplane(ctx, plane)
  }

  // Speech bubbles & hover callout nameplates (always crisp on top)
  for (const fn of floatingLabels) {
    fn()
  }

  ctx.restore() // end world transform

  // Subtle corner legend when no terminals are open
  if (stations.length === 0) {
    ctx.fillStyle = 'rgba(12, 18, 27, 0.82)'
    ctx.fillRect(cssW / 2 - 140, cssH - 34, 280, 24)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)'
    ctx.lineWidth = 1
    ctx.strokeRect(cssW / 2 - 140, cssH - 34, 280, 24)
    ctx.fillStyle = '#cbd5e1'
    ctx.font = 'bold 11px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('MOCR-2 STANDBY — URUCHOM TERMINALE', cssW / 2, cssH - 22)
  }

  ctx.restore()
  return hitboxes
}

function drawBigBoardTelemetry(ctx: CanvasRenderingContext2D, timeSec: number): void {
  // Subtle animated green orbital tracking dot on the Big Board world map (around x: 920, y: 255)
  const t = (timeSec * 0.14) % 1
  const orbX = 888 + t * 72
  const orbY = 252 + Math.sin(t * Math.PI * 2) * 14
  ctx.save()
  ctx.fillStyle = '#22c55e'
  ctx.beginPath()
  ctx.arc(orbX, orbY, 2.8, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(34, 197, 94, 0.5)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(orbX, orbY, 5 + (timeSec * 4) % 4, 0, Math.PI * 2)
  ctx.stroke()

  // Live GMT clock readout on top-center Big Board LED strip (around x: 930, y: 205)
  const now = new Date()
  const hh = String(now.getUTCHours()).padStart(2, '0')
  const mm = String(now.getUTCMinutes()).padStart(2, '0')
  const ss = String(now.getUTCSeconds()).padStart(2, '0')
  ctx.translate(908, 198)
  ctx.rotate(0.11)
  ctx.fillStyle = '#111612'
  ctx.fillRect(0, 0, 52, 11)
  ctx.fillStyle = '#fbbf24'
  ctx.font = 'bold 8px monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(`${hh}:${mm}:${ss}`, 3, 2)
  ctx.restore()
}

function drawCoffeeSteam(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  timeSec: number
): void {
  ctx.save()
  for (let i = 0; i < 3; i++) {
    const phase = (timeSec * 1.4 + i * 0.33) % 1
    const sx = x + Math.sin(phase * Math.PI * 2 + i) * 3
    const sy = y - phase * 14
    const alpha = Math.sin(phase * Math.PI) * 0.65
    ctx.fillStyle = `rgba(241, 245, 249, ${alpha.toFixed(2)})`
    ctx.fillRect(Math.round(sx), Math.round(sy), 2.5, 2.5)
  }
  ctx.restore()
}

function drawPaperAirplane(ctx: CanvasRenderingContext2D, plane: PaperAirplane): void {
  const alpha = Math.min(1, (plane.maxLife - plane.life) * 2.5)
  const angle = Math.atan2(plane.vy, plane.vx)
  ctx.save()
  ctx.translate(plane.x, plane.y)
  ctx.rotate(angle)
  ctx.globalAlpha = alpha
  ctx.fillStyle = '#f8fafc'
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(9, 0)
  ctx.lineTo(-7, -5)
  ctx.lineTo(-4, 0)
  ctx.lineTo(-7, 5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  text: string,
  bg: string,
  fg: string
): void {
  ctx.save()
  ctx.font = 'bold 11px monospace'
  const tw = ctx.measureText(text).width
  const bw = Math.max(22, tw + 12)
  const bh = 18
  const x = Math.round(cx - bw / 2)
  const y = Math.round(bottomY - bh)

  ctx.fillStyle = bg
  ctx.fillRect(x, y, bw, bh)
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.6
  ctx.strokeRect(x, y, bw, bh)

  // Tiny pixel pointer triangle
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.moveTo(cx - 4, y + bh)
  ctx.lineTo(cx + 4, y + bh)
  ctx.lineTo(cx, y + bh + 5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, cx, y + bh / 2 + 0.5)
  ctx.restore()
}

function drawAgentNameplate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  st: FlightStationData
): void {
  const label = st.title.length > 18 ? `${st.title.slice(0, 17)}…` : st.title
  ctx.save()
  ctx.font = 'bold 11px monospace'
  const tw = ctx.measureText(label).width
  const bw = tw + 22
  const bh = 18
  const x = Math.round(cx - bw / 2)
  const y = Math.round(bottomY - bh)

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)'
  ctx.fillRect(x, y, bw, bh)
  ctx.strokeStyle = st.status === 'needs_input' ? '#f59e0b' : st.status === 'error' ? '#ef4444' : '#38bdf8'
  ctx.lineWidth = 1.5
  ctx.strokeRect(x, y, bw, bh)

  // Status dot
  const dotColor = st.exited
    ? '#64748b'
    : st.status === 'error'
      ? '#ef4444'
      : st.status === 'needs_input'
        ? '#f59e0b'
        : st.status === 'working' || st.isActiveOutput
          ? '#22c55e'
          : '#38bdf8'
  ctx.fillStyle = dotColor
  ctx.beginPath()
  ctx.arc(x + 8, y + bh / 2, 3.2, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#f8fafc'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + 15, y + bh / 2 + 0.5)
  ctx.restore()
}

function drawDebugGrid(ctx: CanvasRenderingContext2D, actors: Map<string, IsoActor>): void {
  ctx.save()
  for (let gy = 0; gy < GRID_ROWS; gy++) {
    for (let gx = 0; gx < GRID_COLS; gx++) {
      const k = MOCR_GRID[gy][gx]
      const p0 = gridToWorld(gx, gy)
      const p1 = gridToWorld(gx + 1, gy)
      const p2 = gridToWorld(gx + 1, gy + 1)
      const p3 = gridToWorld(gx, gy + 1)

      ctx.beginPath()
      ctx.moveTo(p0.x, p0.y)
      ctx.lineTo(p1.x, p1.y)
      ctx.lineTo(p2.x, p2.y)
      ctx.lineTo(p3.x, p3.y)
      ctx.closePath()

      ctx.fillStyle =
        k === 'wall'
          ? 'rgba(220, 38, 38, 0.16)'
          : k === 'blocked'
            ? 'rgba(239, 68, 68, 0.34)'
            : k === 'seat'
              ? 'rgba(56, 189, 248, 0.30)'
              : k === 'interact'
                ? 'rgba(250, 204, 21, 0.25)'
                : k === 'standby'
                  ? 'rgba(192, 132, 252, 0.25)'
                  : 'rgba(34, 197, 94, 0.22)'
      ctx.fill()
      ctx.strokeStyle = k === 'wall' ? 'rgba(248, 113, 113, 0.2)' : 'rgba(255, 255, 255, 0.28)'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }

  // Draw active A* paths
  for (const a of actors.values()) {
    if (a.path.length === 0) continue
    ctx.strokeStyle = '#fbbf24'
    ctx.lineWidth = 2
    ctx.beginPath()
    const start = gridToWorld(a.gx + 0.5, a.gy + 0.5)
    ctx.moveTo(start.x, start.y)
    for (const pt of a.path) {
      const wp = gridToWorld(pt.gx + 0.5, pt.gy + 0.5)
      ctx.lineTo(wp.x, wp.y)
    }
    ctx.stroke()
  }
  ctx.restore()
}
