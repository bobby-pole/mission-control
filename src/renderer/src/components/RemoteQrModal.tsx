import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, QrCode, X } from 'lucide-react'
import QRCode from 'qrcode'

interface RemoteQrModalProps {
  title: string | null
  url: string | null
  onClose: () => void
}

export function RemoteQrModal({
  title,
  url,
  onClose
}: RemoteQrModalProps): React.JSX.Element | null {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!url) {
      setQrDataUrl('')
      return
    }
    setCopied(false)
    void QRCode.toDataURL(url, {
      width: 240,
      margin: 2,
      color: {
        dark: '#15161e',
        light: '#ffffff'
      }
    }).then((dataUrl) => setQrDataUrl(dataUrl))
  }, [url])

  if (!url || !title) return null

  const handleCopy = async (): Promise<void> => {
    await window.missionControl.writeClipboardText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="mc-pixel-card w-full max-w-sm overflow-hidden border-2 p-[2px]"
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
            <QrCode className="h-3.5 w-3.5" />
            <h3 className="truncate text-xs font-bold uppercase tracking-wider">
              Remote — {title}
            </h3>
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

        <div className="flex flex-col items-center gap-3 p-5">
          {qrDataUrl ? (
            <div className="mc-pixel-inset border-2 bg-white p-2.5" style={{ borderColor: 'var(--mc-border-strong)' }}>
              <img src={qrDataUrl} alt="Remote Control QR" className="mc-pixelated h-52 w-52" />
            </div>
          ) : (
            <div
              className="mc-pixel-inset flex h-52 w-52 items-center justify-center border text-xs"
              style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-bg)', color: 'var(--mc-text-muted)' }}
            >
              Generowanie QR…
            </div>
          )}

          <p className="text-center text-xs" style={{ color: 'var(--mc-text-muted)' }}>
            Zeskanuj aparatem iPhone’a, aby połączyć się bezpośrednio z tą sesją na Mac Studio.
          </p>

          <div
            className="mc-pixel-inset w-full truncate border px-2.5 py-1.5 font-mono text-[11px]"
            style={{
              borderColor: 'var(--mc-border)',
              backgroundColor: 'var(--mc-bg)',
              color: 'var(--mc-text)'
            }}
          >
            {url}
          </div>
        </div>

        <div
          className="flex items-center justify-end gap-2 border-t-2 px-4 py-2.5"
          style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
        >
          <button
            type="button"
            onClick={() => void window.missionControl.openExternal(url)}
            className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-border-strong)',
              backgroundColor: 'var(--mc-surface)',
              color: 'var(--mc-text)'
            }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Otwórz</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold"
            style={{
              borderColor: 'var(--mc-accent)',
              backgroundColor: 'var(--mc-accent)',
              color: 'var(--mc-accent-fg)'
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Skopiowano' : 'Kopiuj link'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
