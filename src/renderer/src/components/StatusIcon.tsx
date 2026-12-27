import { useEffect, useState } from 'react'
import type { AgentStatus } from '@shared/types'

const BRAILLE_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

let sharedFrame = 0
const listeners = new Set<(frame: number) => void>()
let timerId: ReturnType<typeof setInterval> | null = null

function subscribeSpinner(cb: (frame: number) => void): () => void {
  listeners.add(cb)
  if (!timerId) {
    timerId = setInterval(() => {
      sharedFrame = (sharedFrame + 1) % BRAILLE_FRAMES.length
      for (const l of listeners) l(sharedFrame)
    }, 85)
  }
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0 && timerId) {
      clearInterval(timerId)
      timerId = null
    }
  }
}

interface StatusIconProps {
  status: AgentStatus
  isActiveOutput?: boolean
  isTyping?: boolean
  exited?: boolean
  dormant?: boolean
  size?: 'sm' | 'md'
  workingTitle?: string
}

export function StatusIcon({
  status,
  isActiveOutput = false,
  isTyping = false,
  exited = false,
  dormant = false,
  size = 'sm',
  workingTitle
}: StatusIconProps): React.JSX.Element {
  const isWorking =
    !exited &&
    !dormant &&
    (status === 'working' ||
      (status !== 'done' && status !== 'needs_input' && status !== 'error' && isActiveOutput))
  const [frame, setFrame] = useState(sharedFrame)

  useEffect(() => {
    if (!isWorking) return
    return subscribeSpinner(setFrame)
  }, [isWorking])

  const textSize = size === 'sm' ? 'text-[12px]' : 'text-[14px]'
  const pauseSize = size === 'sm' ? 'text-[9px]' : 'text-[10px]'
  const baseClass = `inline-flex w-3.5 shrink-0 items-center justify-center font-mono font-bold leading-none select-none`

  if (dormant) {
    return (
      <span
        title="Sesja uśpiona — kliknij Wznów"
        className={`${baseClass} ${textSize} opacity-75`}
        style={{ color: 'var(--mc-text-muted)' }}
      >
        ▪
      </span>
    )
  }

  if (exited) {
    return (
      <span
        title="Sesja zakończona"
        className={`${baseClass} ${textSize} opacity-70`}
        style={{ color: 'var(--mc-text-muted)' }}
      >
        ■
      </span>
    )
  }

  if (status === 'error') {
    return (
      <span
        title="Błąd"
        className={`${baseClass} ${textSize}`}
        style={{ color: 'var(--mc-danger)' }}
      >
        !
      </span>
    )
  }

  if (status === 'needs_input') {
    return (
      <span
        title="Czeka na odpowiedź"
        className={`${baseClass} animate-pulse font-extrabold ${textSize}`}
        style={{ color: 'var(--mc-warn)' }}
      >
        ?
      </span>
    )
  }

  if (status === 'done') {
    return (
      <span
        title="Zakończono — odczytaj lub kliknij terminal"
        className={`${baseClass} font-extrabold ${textSize}`}
        style={{ color: 'var(--mc-accent-2)' }}
      >
        ✓
      </span>
    )
  }

  if (isWorking) {
    return (
      <span
        title={workingTitle || 'Agent pracuje'}
        className={`${baseClass} ${textSize}`}
        style={{ color: 'var(--mc-ok)' }}
      >
        {BRAILLE_FRAMES[frame]}
      </span>
    )
  }

  if (isTyping) {
    return (
      <span
        title="Piszesz polecenie…"
        className={`${baseClass} animate-pulse ${textSize}`}
        style={{ color: 'var(--mc-accent)' }}
      >
        ✎
      </span>
    )
  }

  return (
    <span
      title="Bezczynny / Pauza"
      className={`${baseClass} tracking-[-0.12em] ${pauseSize}`}
      style={{ color: 'var(--mc-text-muted)' }}
    >
      ❚❚
    </span>
  )
}
