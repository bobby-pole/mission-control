// Synthesized Retro NASA / Apollo Mission Control sound effects via Web Audio API

let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return null
    audioCtx = new Ctx()
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume()
  }
  return audioCtx
}

/**
 * Iconic Apollo Quindar tone (2525 Hz short radio beep) — used for "Czeka na decyzję"
 */
export function playQuindarBeep(): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(2525, now)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.01)
  gain.gain.setValueAtTime(0.11, now + 0.19)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + 0.24)
}

/**
 * Soft dual-tone telemetry ping — used for "Zakończono"
 */
export function playTelemetryPing(): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const notes = [1174.66, 1567.98] // D6 -> G6 clean telemetry interval

  notes.forEach((freq, i) => {
    const start = now + i * 0.085
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, start)

    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.065, start + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(start)
    osc.stop(start + 0.13)
  })
}

/**
 * Subtle tactile retro console click — used when opening, collapsing, or switching terminals
 */
export function playUiClick(kind: 'open' | 'collapse' | 'switch' = 'switch'): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'square'
  const startFreq = kind === 'open' ? 760 : kind === 'collapse' ? 420 : 580
  const endFreq = kind === 'open' ? 980 : kind === 'collapse' ? 280 : 620

  osc.frequency.setValueAtTime(startFreq, now)
  osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.022)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.028, now + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + 0.03)
}
