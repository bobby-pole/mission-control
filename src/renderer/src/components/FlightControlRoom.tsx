import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Copy,
  LayoutGrid,
  Maximize2,
  Minus,
  PanelBottom,
  PictureInPicture2,
  Radio,
  RotateCcw,
  X
} from 'lucide-react'
import {
  createEngineState,
  renderIsometricFlightControl,
  screenToGridCell,
  type EngineState,
  type FlightStationData,
  type StationHitbox
} from './flightControl/engine'
import {
  exportGridAscii,
  resetGridToDefault,
  toggleGridCellWalkable
} from './flightControl/grid'
import { useI18n } from '../i18n'

export type FlightRoomPlacement = 'hidden' | 'floating' | 'dock' | 'grid'

interface FloatingRect {
  x: number
  y: number
  width: number
  height: number
}

const FLOATING_RECT_KEY = 'mc-flight-floating-rect-v1'

function loadFloatingRect(): FloatingRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900
  const defW = Math.min(580, Math.max(360, Math.round(vw * 0.4)))
  const defH = Math.min(340, Math.max(220, Math.round(vh * 0.36)))
  const fallback: FloatingRect = {
    x: Math.max(16, vw - defW - 20),
    y: Math.max(60, vh - defH - 20),
    width: defW,
    height: defH
  }
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(FLOATING_RECT_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<FloatingRect>
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number'
    ) {
      return {
        x: Math.max(8, Math.min(vw - 240, parsed.x)),
        y: Math.max(48, Math.min(vh - 80, parsed.y)),
        width: Math.max(280, Math.min(vw - 24, parsed.width)),
        height: Math.max(180, Math.min(vh - 80, parsed.height))
      }
    }
  } catch {
    // ignore corrupt saved rect
  }
  return fallback
}

interface FlightControlRoomProps {
  stations: FlightStationData[]
  placement: 'floating' | 'dock' | 'grid'
  dockHeight: number
  onResizeDock: (height: number) => void
  onChangePlacement: (next: FlightRoomPlacement) => void
  onFocusStation: (id: string) => void
}

function statusLabelPl(st: FlightStationData): string {
  if (st.exited) return 'Zakończony'
  if (st.status === 'needs_input') return 'Czeka na decyzję'
  if (st.status === 'error') return 'Błąd'
  if (st.status === 'working' || st.isActiveOutput) return 'Pracuje'
  return 'Czuwanie (kawa / yo-yo)'
}

export function FlightControlRoom({
  stations,
  placement,
  dockHeight,
  onResizeDock,
  onChangePlacement,
  onFocusStation
}: FlightControlRoomProps): React.JSX.Element {
  const { t } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const hitboxesRef = useRef<StationHitbox[]>([])
  const engineStateRef = useRef<EngineState>(createEngineState())
  const stationsRef = useRef<FlightStationData[]>(stations)
  const hoveredIdRef = useRef<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [editGridMode, setEditGridMode] = useState(false)
  const [copiedMap, setCopiedMap] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [floatingRect, setFloatingRect] = useState<FloatingRect>(loadFloatingRect)
  const paintTargetWalkableRef = useRef<boolean | null>(null)
  const lastPaintedCellRef = useRef<string | null>(null)

  const saveRect = (next: FloatingRect): void => {
    try {
      localStorage.setItem(FLOATING_RECT_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  // Keep floating window inside viewport if the main Electron window is resized smaller
  useEffect(() => {
    if (placement !== 'floating') return
    const clampToViewport = (): void => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      setFloatingRect((prev) => {
        const nextW = Math.min(prev.width, Math.max(280, vw - 16))
        const nextH = Math.min(prev.height, Math.max(180, vh - 64))
        const nextX = Math.max(4, Math.min(vw - 200, prev.x))
        const nextY = Math.max(44, Math.min(vh - 36, prev.y))
        if (
          nextW === prev.width &&
          nextH === prev.height &&
          nextX === prev.x &&
          nextY === prev.y
        ) {
          return prev
        }
        return { x: nextX, y: nextY, width: nextW, height: nextH }
      })
    }
    window.addEventListener('resize', clampToViewport)
    return () => window.removeEventListener('resize', clampToViewport)
  }, [placement])

  stationsRef.current = stations
  hoveredIdRef.current = hoveredId
  engineStateRef.current.showDebugGrid = editGridMode

  useEffect(() => {
    let rafId = 0
    let lastTime = performance.now()
    let lastRender = 0

    const drawFrame = (now: number, force = false): void => {
      const canvas = canvasRef.current
      if (!canvas) return
      // Cap at ~30 FPS for crisp retro motion with minimal CPU/GPU draw
      if (!force && now - lastRender < 32) return
      const dt = Math.min(0.1, (now - lastTime) / 1000)
      lastTime = now
      lastRender = now

      hitboxesRef.current = renderIsometricFlightControl(
        canvas,
        stationsRef.current,
        engineStateRef.current,
        dt,
        hoveredIdRef.current,
        () => drawFrame(performance.now(), true)
      )
    }

    const loop = (now: number): void => {
      drawFrame(now)
      rafId = requestAnimationFrame(loop)
    }

    drawFrame(performance.now(), true)
    rafId = requestAnimationFrame(loop)

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.shiftKey && (e.key === 'G' || e.key === 'g')) {
        // Ignore when typing inside terminal/input
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA') return
        setEditGridMode((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  // Re-attach ResizeObserver whenever canvas mounts/unmounts (e.g. minimize toggle or placement switch)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ro = new ResizeObserver(() => {
      hitboxesRef.current = renderIsometricFlightControl(
        canvas,
        stationsRef.current,
        engineStateRef.current,
        0,
        hoveredIdRef.current,
        () => {}
      )
    })
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [placement, minimized])

  const paintCellAtEvent = (e: React.MouseEvent<HTMLCanvasElement>, isStart: boolean): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const cell = screenToGridCell(canvas, e.clientX - rect.left, e.clientY - rect.top)
    const key = `${cell.gx},${cell.gy}`
    if (!isStart && lastPaintedCellRef.current === key) return
    lastPaintedCellRef.current = key

    if (isStart) {
      const nextKind = toggleGridCellWalkable(cell.gx, cell.gy)
      paintTargetWalkableRef.current = nextKind === 'walkable'
    } else if (paintTargetWalkableRef.current !== null) {
      toggleGridCellWalkable(cell.gx, cell.gy, paintTargetWalkableRef.current)
    }
  }

  const handleCopyGrid = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(exportGridAscii())
      setCopiedMap(true)
      setTimeout(() => setCopiedMap(false), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  const findStationAt = (e: React.MouseEvent<HTMLCanvasElement>): string | null => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    for (const box of hitboxesRef.current) {
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        return box.id
      }
    }
    return null
  }

  const startDockResize = (e: React.MouseEvent): void => {
    e.preventDefault()
    const startY = e.clientY
    const startH = dockHeight

    const onMove = (ev: MouseEvent): void => {
      const nextH = Math.min(460, Math.max(150, startH + (startY - ev.clientY)))
      onResizeDock(nextH)
    }
    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const hoveredStation = hoveredId ? stations.find((s) => s.id === hoveredId) ?? null : null
  const isDock = placement === 'dock'
  const isFloating = placement === 'floating'

  const startFloatingDrag = (e: React.MouseEvent): void => {
    if (!isFloating) return
    if ((e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const origin = { ...floatingRect }

    const onMove = (ev: MouseEvent): void => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const next: FloatingRect = {
        ...origin,
        x: Math.max(4, Math.min(vw - 200, origin.x + (ev.clientX - startX))),
        y: Math.max(44, Math.min(vh - 36, origin.y + (ev.clientY - startY)))
      }
      setFloatingRect(next)
    }
    const onUp = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const vw = window.innerWidth
      const vh = window.innerHeight
      saveRect({
        ...origin,
        x: Math.max(4, Math.min(vw - 200, origin.x + (ev.clientX - startX))),
        y: Math.max(44, Math.min(vh - 36, origin.y + (ev.clientY - startY)))
      })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const startFloatingResize = (
    e: React.MouseEvent,
    edges: { left?: boolean; right?: boolean; top?: boolean; bottom?: boolean }
  ): void => {
    if (!isFloating) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startY = e.clientY
    const origin = { ...floatingRect }

    const computeNext = (ev: MouseEvent): FloatingRect => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      let { x, y, width, height } = origin
      if (edges.right) width = Math.max(280, origin.width + dx)
      if (edges.bottom) height = Math.max(180, origin.height + dy)
      if (edges.left) {
        const nextW = Math.max(280, origin.width - dx)
        x = origin.x + (origin.width - nextW)
        width = nextW
      }
      if (edges.top) {
        const nextH = Math.max(180, origin.height - dy)
        y = Math.max(44, origin.y + (origin.height - nextH))
        height = nextH
      }
      return { x, y, width, height }
    }

    const onMove = (ev: MouseEvent): void => {
      setFloatingRect(computeNext(ev))
    }
    const onUp = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const finalRect = computeNext(ev)
      setFloatingRect(finalRect)
      saveRect(finalRect)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div
      className={[
        'mc-pixel-card flex flex-col overflow-hidden border-2 p-[2px]',
        isFloating
          ? 'fixed z-40 shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
          : isDock
            ? 'relative shrink-0'
            : 'relative h-full min-h-[240px]'
      ].join(' ')}
      style={{
        borderColor: 'var(--mc-border-strong)',
        backgroundColor: 'var(--mc-surface-solid)',
        ...(isFloating
          ? {
              left: `${floatingRect.x}px`,
              top: `${floatingRect.y}px`,
              width: `${floatingRect.width}px`,
              height: minimized ? '32px' : `${floatingRect.height}px`
            }
          : isDock
            ? { height: `${dockHeight}px` }
            : {})
      }}
    >
      {/* Floating resize handles */}
      {isFloating && !minimized && (
        <>
          <div
            onMouseDown={(e) => startFloatingResize(e, { left: true })}
            className="absolute top-2 bottom-2 left-0 z-30 w-1.5 cursor-ew-resize"
          />
          <div
            onMouseDown={(e) => startFloatingResize(e, { right: true })}
            className="absolute top-2 right-0 bottom-2 z-30 w-1.5 cursor-ew-resize"
          />
          <div
            onMouseDown={(e) => startFloatingResize(e, { top: true })}
            className="absolute top-0 right-2 left-2 z-30 h-1.5 cursor-ns-resize"
          />
          <div
            onMouseDown={(e) => startFloatingResize(e, { bottom: true })}
            className="absolute right-2 bottom-0 left-2 z-30 h-1.5 cursor-ns-resize"
          />
          <div
            onMouseDown={(e) => startFloatingResize(e, { right: true, bottom: true })}
            title="Zmień rozmiar Sali Kontroli"
            className="absolute right-0 bottom-0 z-40 h-3.5 w-3.5 cursor-nwse-resize"
          />
          <div
            onMouseDown={(e) => startFloatingResize(e, { left: true, bottom: true })}
            className="absolute bottom-0 left-0 z-40 h-3.5 w-3.5 cursor-nesw-resize"
          />
        </>
      )}

      {/* Top resize handle when docked at the bottom */}
      {isDock && (
        <div
          onMouseDown={startDockResize}
          title="Przeciągnij, aby zmienić wysokość Sali Kontroli"
          className="absolute top-0 right-0 left-0 z-30 h-1.5 cursor-ns-resize bg-transparent transition-colors hover:bg-[var(--mc-accent)]/50"
        />
      )}

      {/* Win95 / Apollo Title Bar */}
      <div
        onMouseDown={startFloatingDrag}
        className={[
          'flex h-7 shrink-0 items-center justify-between gap-2 border-b-2 px-2.5 select-none',
          isFloating ? 'cursor-move' : ''
        ].join(' ')}
        style={{
          backgroundColor: 'var(--mc-title-active-bg)',
          borderColor: 'var(--mc-border)',
          color: 'var(--mc-title-active-fg)'
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Radio className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--mc-accent)' }} />
          <span className="truncate text-[11px] font-bold uppercase tracking-wider">
            Flight Control • MOCR-2
          </span>
          {hoveredStation && (
            <span
              className="hidden truncate border px-1.5 py-0.5 text-[10px] font-bold sm:inline"
              style={{
                borderColor: 'var(--mc-border)',
                backgroundColor: 'var(--mc-surface)',
                color: 'var(--mc-text)'
              }}
            >
              {hoveredStation.title} —{' '}
              {hoveredStation.exited
                ? t('flightRoom.statusExited')
                : hoveredStation.status === 'needs_input'
                  ? t('flightRoom.statusNeedsInput')
                  : hoveredStation.status === 'error'
                    ? t('flightRoom.statusError')
                    : hoveredStation.status === 'working' || hoveredStation.isActiveOutput
                      ? t('flightRoom.statusWorking')
                      : t('flightRoom.statusIdle')}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!isFloating && (
            <button
              type="button"
              onClick={() => onChangePlacement('floating')}
              title="Odłącz jako pływające okno"
              className="mc-pixel-btn flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-border-strong)',
                color: 'var(--mc-text)'
              }}
            >
              <PictureInPicture2 className="h-3 w-3" />
              <span className="hidden sm:inline">{t('flightRoom.float')}</span>
            </button>
          )}

          {isFloating && (
            <button
              type="button"
              onClick={() => setMinimized((m) => !m)}
              title={minimized ? 'Rozwiń Salę Kontroli' : 'Zwiń do paska'}
              className="mc-pixel-btn border p-0.5"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-border-strong)',
                color: 'var(--mc-text)'
              }}
            >
              {minimized ? <Maximize2 className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
            </button>
          )}

          {isDock ? (
            <button
              type="button"
              onClick={() => onChangePlacement('grid')}
              title="Wstaw Salę Kontroli w wolne pole siatki (np. 4. róg)"
              className="mc-pixel-btn flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-border-strong)',
                color: 'var(--mc-text)'
              }}
            >
              <LayoutGrid className="h-3 w-3" />
              <span className="hidden sm:inline">{t('flightRoom.grid')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMinimized(false)
                onChangePlacement('dock')
              }}
              title="Zadokuj Salę Kontroli na dole okna"
              className="mc-pixel-btn flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-border-strong)',
                color: 'var(--mc-text)'
              }}
            >
              <PanelBottom className="h-3 w-3" />
              <span className="hidden sm:inline">{t('flightRoom.dock')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onChangePlacement('hidden')}
            title={t('flightRoom.hide')}
            className="mc-pixel-btn border p-0.5"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Live 16-bit Pixel-Art Apollo Canvas */}
      {(!isFloating || !minimized) && (
      <div className="mc-pixel-inset relative min-h-0 flex-1 overflow-hidden bg-[#1a1c19]">
        {editGridMode && (
          <div className="absolute top-2 left-2 z-20 flex flex-wrap items-center gap-1.5 border border-slate-600 bg-slate-950/90 px-2 py-1 text-[10px] text-slate-200 shadow-lg">
            <span className="font-bold text-emerald-400">Edytor siatki:</span>
            <span>Kliknij/przeciągnij: zielony = chodnik, czerwony = ściana</span>
            <button
              type="button"
              onClick={handleCopyGrid}
              className="ml-1 flex items-center gap-1 border border-emerald-500/60 bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-300 hover:bg-emerald-500/30"
            >
              {copiedMap ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copiedMap ? 'Skopiowano!' : 'Kopiuj mapę'}</span>
            </button>
            <button
              type="button"
              onClick={() => resetGridToDefault()}
              className="flex items-center gap-1 border border-slate-500/60 bg-slate-800 px-1.5 py-0.5 font-bold text-slate-300 hover:bg-slate-700"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        )}

        <canvas
          ref={canvasRef}
          onMouseDown={(e) => {
            if (!editGridMode || e.button !== 0) return
            paintCellAtEvent(e, true)
          }}
          onMouseMove={(e) => {
            if (editGridMode) {
              if (paintTargetWalkableRef.current !== null && (e.buttons & 1) === 1) {
                paintCellAtEvent(e, false)
              }
              return
            }
            const hit = findStationAt(e)
            if (hit !== hoveredIdRef.current) {
              setHoveredId(hit)
            }
          }}
          onMouseUp={() => {
            paintTargetWalkableRef.current = null
            lastPaintedCellRef.current = null
          }}
          onMouseLeave={() => {
            paintTargetWalkableRef.current = null
            lastPaintedCellRef.current = null
            setHoveredId(null)
          }}
          onClick={(e) => {
            if (editGridMode) return
            const hit = findStationAt(e)
            if (hit) onFocusStation(hit)
          }}
          className={[
            'mc-pixelated block h-full w-full',
            editGridMode ? 'cursor-crosshair' : hoveredId ? 'cursor-pointer' : 'cursor-default'
          ].join(' ')}
        />
      </div>
      )}
    </div>
  )
}
