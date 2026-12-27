import { Layers, Replace, X } from 'lucide-react'
import type { WorkspacePreset } from '../presets'

interface ApplyPresetModalProps {
  preset: WorkspacePreset | null
  onCancel: () => void
  onAppend: (preset: WorkspacePreset) => void
  onReplace: (preset: WorkspacePreset) => void
}

export function ApplyPresetModal({
  preset,
  onCancel,
  onAppend,
  onReplace
}: ApplyPresetModalProps): React.JSX.Element | null {
  if (!preset) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div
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
          <h3 className="text-xs font-bold uppercase tracking-wider">
            Otwórz preset „{preset.name}”
          </h3>
          <button
            type="button"
            onClick={onCancel}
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

        <div className="p-4 text-xs leading-relaxed" style={{ color: 'var(--mc-text-muted)' }}>
          Masz już otwarte terminale. Czy chcesz dołożyć {preset.sessions.length} terminale z presetu
          obok obecnych, czy zamienić cały aktualny układ?
        </div>

        <div
          className="flex items-center justify-end gap-2 border-t-2 px-4 py-2.5"
          style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
        >
          <button
            type="button"
            onClick={onCancel}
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
            type="button"
            onClick={() => onAppend(preset)}
            className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-accent)',
              backgroundColor: 'var(--mc-accent)',
              color: 'var(--mc-accent-fg)'
            }}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Dołóż obok</span>
          </button>
          <button
            type="button"
            onClick={() => onReplace(preset)}
            className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-danger)',
              backgroundColor: 'var(--mc-danger)',
              color: '#ffffff'
            }}
          >
            <Replace className="h-3.5 w-3.5" />
            <span>Zamień układ</span>
          </button>
        </div>
      </div>
    </div>
  )
}
