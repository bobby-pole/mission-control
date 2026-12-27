interface ContextBadgeProps {
  percent?: number
  size?: 'xs' | 'sm'
}

export function getContextColor(percent: number): string {
  if (percent <= 40) return '#22c55e' // green
  if (percent <= 60) return '#eab308' // yellow
  if (percent <= 80) return '#f97316' // orange
  return '#ef4444' // red
}

export function ContextBadge({ percent, size = 'xs' }: ContextBadgeProps): React.JSX.Element | null {
  if (percent === undefined || Number.isNaN(percent)) return null
  const clamped = Math.min(100, Math.max(0, Math.round(percent)))
  const color = getContextColor(clamped)
  const sizeClass =
    size === 'sm'
      ? 'h-5 min-w-[32px] px-1.5 text-[10px]'
      : 'h-[16px] min-w-[26px] px-1 text-[9px]'

  return (
    <span
      title={`Zapełnienie kontekstu: ${clamped}%`}
      className={`inline-flex shrink-0 items-center justify-center border font-mono font-bold leading-none select-none ${sizeClass}`}
      style={{
        borderColor: color,
        color,
        backgroundColor: `${color}1f`
      }}
    >
      {clamped}%
    </span>
  )
}
