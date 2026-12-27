import { AlertTriangle, FileText } from 'lucide-react'

interface ConfirmCloseModalProps {
  title: string | null
  onCancel: () => void
  onHandoffAndClose: () => void
  onConfirm: () => void
}

export function ConfirmCloseModal({
  title,
  onCancel,
  onHandoffAndClose,
  onConfirm
}: ConfirmCloseModalProps): React.JSX.Element | null {
  if (!title) return null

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
          className="flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-bold uppercase tracking-wider"
          style={{
            backgroundColor: 'var(--mc-title-active-bg)',
            borderColor: 'var(--mc-border)',
            color: 'var(--mc-title-active-fg)'
          }}
        >
          <AlertTriangle className="h-3.5 w-3.5" style={{ color: 'var(--mc-warn)' }} />
          <span>Potwierdzenie zamknięcia</span>
        </div>

        <div className="p-4">
          <h3 className="text-xs font-bold">Zamknąć aktywny terminal?</h3>
          <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--mc-text-muted)' }}>
            W oknie <span className="font-bold" style={{ color: 'var(--mc-text)' }}>{title}</span> nadal działa
            aktywny proces (np. agent, serwer lub SSH). Możesz najpierw zapisać notatkę Handoff do
            Obsidiana.
          </p>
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
            Zostaw otwarty
          </button>
          <button
            type="button"
            onClick={onHandoffAndClose}
            className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-accent-2)',
              backgroundColor: 'var(--mc-surface)',
              color: 'var(--mc-accent-2)'
            }}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Handoff i zamknij</span>
          </button>
          <button
            type="button"
            onClick={onConfirm}
            autoFocus
            className="mc-pixel-btn border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-danger)',
              backgroundColor: 'var(--mc-danger)',
              color: '#ffffff'
            }}
          >
            Zamknij
          </button>
        </div>
      </div>
    </div>
  )
}
