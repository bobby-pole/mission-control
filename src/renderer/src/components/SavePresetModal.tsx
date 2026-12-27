import { useEffect, useRef, useState } from 'react'
import { BookmarkPlus, X } from 'lucide-react'
import { PROFILE_META } from '../theme'
import type { TerminalSession } from './TerminalCard'

interface SavePresetModalProps {
  isOpen: boolean
  sessions: TerminalSession[]
  onClose: () => void
  onSave: (name: string) => void
}

export function SavePresetModal({
  isOpen,
  sessions,
  onClose,
  onSave
}: SavePresetModalProps): React.JSX.Element | null {
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setName('')
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [isOpen])

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    onSave(trimmed)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="mc-pixel-card w-full max-w-md overflow-hidden border-2 p-[2px]"
        style={{
          backgroundColor: 'var(--mc-surface-solid)',
          borderColor: 'var(--mc-border-strong)',
          color: 'var(--mc-text)'
        }}
      >
        <div
          className="flex items-center justify-between border-b-2 px-3 py-2"
          style={{
            backgroundColor: 'var(--mc-title-active-bg)',
            borderColor: 'var(--mc-border)',
            color: 'var(--mc-title-active-fg)'
          }}
        >
          <div className="flex items-center gap-2">
            <BookmarkPlus className="h-3.5 w-3.5" />
            <h2 className="text-xs font-bold uppercase tracking-wider">Zapisz układ jako preset</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mc-pixel-btn border p-0.5"
            style={{
              backgroundColor: 'var(--mc-surface)',
              borderColor: 'var(--mc-border-strong)',
              color: 'var(--mc-text)'
            }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-col gap-3 p-4">
          <div>
            <label
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              Nazwa presetu
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="np. Dev, Career Ops, Full Stack"
              className="mc-pixel-inset w-full border px-3 py-2 text-xs outline-none"
              style={{
                borderColor: 'var(--mc-border-strong)',
                backgroundColor: 'var(--mc-bg)',
                color: 'var(--mc-text)'
              }}
            />
          </div>

          <div>
            <div
              className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--mc-text-muted)' }}
            >
              Zapisywane terminale ({sessions.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sessions.map((s) => {
                const meta = PROFILE_META[s.profile]
                return (
                  <span
                    key={s.id}
                    className="mc-pixel-btn inline-flex items-center gap-1.5 border px-2 py-1 text-[11px]"
                    style={{
                      borderColor: 'var(--mc-border)',
                      backgroundColor: 'var(--mc-chrome)',
                      color: 'var(--mc-text)'
                    }}
                  >
                    <span className="max-w-[140px] truncate font-bold">{s.title}</span>
                    <span
                      className={[
                        'border px-1 py-0.5 font-mono text-[10px] leading-none',
                        meta.badgeClass
                      ].join(' ')}
                    >
                      {meta.label}
                    </span>
                  </span>
                )
              })}
            </div>
          </div>
        </div>

        <div
          className="flex items-center justify-end gap-2 border-t-2 px-4 py-2.5"
          style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="mc-pixel-btn border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-border-strong)',
              backgroundColor: 'var(--mc-surface)',
              color: 'var(--mc-text)'
            }}
          >
            Anuluj
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="mc-pixel-btn border px-3.5 py-1.5 text-xs font-bold disabled:opacity-40"
            style={{
              borderColor: 'var(--mc-accent)',
              backgroundColor: 'var(--mc-accent)',
              color: 'var(--mc-accent-fg)'
            }}
          >
            Zapisz preset
          </button>
        </div>
      </form>
    </div>
  )
}
