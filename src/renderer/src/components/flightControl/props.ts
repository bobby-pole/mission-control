import {
  PROPS_BACK_RECTS,
  PROPS_FRONT_RECTS,
  type SpriteRect
} from './spriteManifest'
import { gridToWorld, isoDepth, WORKSTATIONS } from './grid'

export type PropSheetKey = 'front' | 'back'

export interface PropRenderSpec {
  id: string
  sheet: PropSheetKey
  rect: SpriteRect
  /** World coordinates in 1600x900 room-shell space (bottom-center base anchor) */
  worldX: number
  worldY: number
  /** Desired rendered width in 1600x900 world pixels */
  drawW: number
  /** Painter's algorithm sort depth */
  depth: number
  /** Lighting zone multiplier (0.45 in dark side rooms -> 1.0 in lit MOCR-2) */
  lightLevel: number
  /** Optional flip horizontally */
  flipX?: boolean
  /** Optional workstation index if this prop is a console or chair */
  workstationId?: number
  kind: 'console' | 'chair' | 'water' | 'coffee' | 'cabinet' | 'ibm'
}

export const PROP_DRAW_WIDTHS = {
  console: 114,
  chair: 42,
  water: 36,
  coffee: 58,
  cabinet: 44,
  ibm: 58
} as const

/**
 * Build static room props (water cooler, coffee cart, filing cabinets, dimmed IBM mainframes).
 * Workstations (consoles + dynamic swivel chairs) are generated per frame so chairs can rotate
 * when an agent turns toward the viewer!
 */
export function buildStaticRoomProps(): PropRenderSpec[] {
  const props: PropRenderSpec[] = []

  // 1. Coffee cart shifted 1 cell NE (-1 cy) and 2 cells NW (-2 cx) from (1.2, 16.0)
  {
    const p = gridToWorld(-0.8, 15.0)
    props.push({
      id: 'prop-coffee',
      sheet: 'front',
      rect: PROPS_FRONT_RECTS.coffeeFront,
      worldX: p.x,
      worldY: p.y + 10,
      drawW: PROP_DRAW_WIDTHS.coffee,
      depth: isoDepth(-0.8, 15.0),
      lightLevel: 1.0,
      kind: 'coffee'
    })
  }

  // 2. Dimmed left IBM Server Room — 2 mainframe tape drives shifted 1 tile SW + 1 tile SE (0, +44px)
  const ibmSpots: Array<{ x: number; y: number; depth: number }> = [
    { x: 146, y: 474, depth: -10 },
    { x: 200, y: 444, depth: -9 }
  ]
  ibmSpots.forEach((spot, i) => {
    props.push({
      id: `prop-ibm-${i}`,
      sheet: 'front',
      rect: PROPS_FRONT_RECTS.ibmFront,
      worldX: spot.x,
      worldY: spot.y,
      drawW: PROP_DRAW_WIDTHS.ibm,
      depth: spot.depth,
      lightLevel: 0.45,
      flipX: true,
      kind: 'ibm'
    })
  })

  return props
}

/**
 * Build workstation console + swivel chair props for the current frame.
 * `turnedChairs` contains workstation IDs whose seated agent is currently turned toward the viewer
 * (thinking / needs_input / error), which swaps the chair sprite from `chairBack` to `chairFront`!
 */
export function buildWorkstationProps(
  turnedChairs: Set<number>,
  hiddenChairs?: Set<number>
): PropRenderSpec[] {
  const props: PropRenderSpec[] = []

  for (const ws of WORKSTATIONS) {
    // Console spans consoleW x consoleH in fine grid coords
    const cp = gridToWorld(ws.consoleCx + 2.0, ws.consoleCy + 1.1)
    props.push({
      id: `ws-console-${ws.id}`,
      sheet: 'front',
      rect: PROPS_FRONT_RECTS.console,
      worldX: cp.x,
      worldY: cp.y + 16,
      drawW: PROP_DRAW_WIDTHS.console,
      // Anchor depth near the console center-back so characters walking/standing below its front-left corner stay in front
      depth: isoDepth(ws.consoleCx + 1.1, ws.consoleCy + 0.8),
      lightLevel: 1.0,
      workstationId: ws.id,
      kind: 'console'
    })

    // Skip drawing standalone chair when a 4x8 integrated-chair actor is seated here
    if (hiddenChairs?.has(ws.id)) continue

    // Swivel chair directly in front of console
    const chp = gridToWorld(ws.chairRenderCx, ws.chairRenderCy)
    const isTurned = turnedChairs.has(ws.id)
    props.push({
      id: `ws-chair-${ws.id}`,
      sheet: isTurned ? 'front' : 'back',
      rect: isTurned ? PROPS_FRONT_RECTS.chairFront : PROPS_BACK_RECTS.chairBack,
      worldX: chp.x,
      worldY: chp.y + 10,
      drawW: PROP_DRAW_WIDTHS.chair,
      // Slightly behind the seated actor at the same tile so the actor sits cleanly ON the chair
      depth: isoDepth(ws.chairRenderCx, ws.chairRenderCy) - 0.04,
      lightLevel: 1.0,
      workstationId: ws.id,
      kind: 'chair'
    })
  }

  return props
}

/**
 * Draw live CRT monitor glow & status beacon directly on top of a console sprite.
 * Coordinates are relative to the console's drawn top-left corner (dx, dy, drawW, drawH).
 */
export function drawConsoleLiveOverlay(
  ctx: CanvasRenderingContext2D,
  dx: number,
  dy: number,
  drawW: number,
  drawH: number,
  state: 'off' | 'working' | 'needs_input' | 'error' | 'idle',
  timeSec: number
): void {
  if (state === 'off') return

  const pulse = 0.5 + 0.5 * Math.sin(timeSec * (state === 'error' ? 9 : state === 'needs_input' ? 6 : 3.5))

  // Exact 4-corner glass quads measured directly on props-front.png console sprite (normalized 0..1)
  const screens: Array<[number, number, number, number, number, number, number, number]> = [
    // Left CRT glass: TL, TR, BR, BL
    [0.445, 0.215, 0.562, 0.275, 0.556, 0.355, 0.438, 0.295],
    // Right CRT glass: TL, TR, BR, BL
    [0.680, 0.325, 0.805, 0.388, 0.798, 0.468, 0.674, 0.405]
  ]

  let glowColor = 'rgba(34, 197, 94, 0.32)'
  let lineColor = '#86efac'
  if (state === 'needs_input') {
    glowColor = `rgba(251, 191, 36, ${0.28 + pulse * 0.28})`
    lineColor = '#fde68a'
  } else if (state === 'error') {
    glowColor = `rgba(248, 113, 113, ${0.34 + pulse * 0.32})`
    lineColor = '#fca5a5'
  } else if (state === 'idle') {
    glowColor = 'rgba(56, 189, 248, 0.16)'
    lineColor = '#7dd3fc'
  }

  ctx.save()
  for (let i = 0; i < screens.length; i++) {
    const [tlx, tly, trx, try_, brx, bry, blx, bly] = screens[i]
    const pTL = { x: dx + drawW * tlx, y: dy + drawH * tly }
    const pTR = { x: dx + drawW * trx, y: dy + drawH * try_ }
    const pBR = { x: dx + drawW * brx, y: dy + drawH * bry }
    const pBL = { x: dx + drawW * blx, y: dy + drawH * bly }

    // Clip strictly to the CRT glass quad so glow/telemetry never spills outside the bezel
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(pTL.x, pTL.y)
    ctx.lineTo(pTR.x, pTR.y)
    ctx.lineTo(pBR.x, pBR.y)
    ctx.lineTo(pBL.x, pBL.y)
    ctx.closePath()
    ctx.clip()

    ctx.fillStyle = glowColor
    ctx.fill()

    if (state === 'working') {
      // Animated isometric telemetry scanline + mini data bars inside the CRT
      const scroll = (timeSec * 1.8 + i * 0.45) % 1
      const lx0 = pTL.x + (pBL.x - pTL.x) * scroll
      const ly0 = pTL.y + (pBL.y - pTL.y) * scroll
      const lx1 = pTR.x + (pBR.x - pTR.x) * scroll
      const ly1 = pTR.y + (pBR.y - pTR.y) * scroll
      ctx.strokeStyle = lineColor
      ctx.lineWidth = 1.1
      ctx.beginPath()
      ctx.moveTo(lx0, ly0)
      ctx.lineTo(lx1, ly1)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Tiny status LED on right console gauge panel (beside right CRT)
  const ledX = dx + drawW * 0.865
  const ledY = dy + drawH * 0.375
  ctx.fillStyle =
    state === 'error'
      ? `rgba(239, 68, 68, ${0.5 + pulse * 0.5})`
      : state === 'needs_input'
        ? `rgba(245, 158, 11, ${0.5 + pulse * 0.5})`
        : state === 'working'
          ? '#22c55e'
          : '#64748b'
  ctx.beginPath()
  ctx.arc(ledX, ledY, 2.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
