import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Cloud,
  Copy,
  Cpu,
  FileText,
  History,
  Loader2,
  Maximize2,
  MessageSquare,
  Minus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  X
} from 'lucide-react'
import type {
  HandoffChatMessage,
  HandoffHistoryItem,
  HandoffProgressEvent,
  OllamaModelInfo
} from '@shared/types'
import type { TerminalSession } from './TerminalCard'

interface HandoffModalProps {
  session: TerminalSession | null
  minimized: boolean
  closeAfterSaveDefault?: boolean
  onMinimize: () => void
  onRestore: () => void
  onClose: () => void
  onCloseTerminal: (id: string) => void
  onInjectPrompt: (id: string, text: string) => void
}

type TabMode = 'generate' | 'history'

const LAST_MODEL_STORAGE_KEY = 'mission-control:handoff-model-v1'

const QUICK_REFINE_PROMPTS = [
  'Rozwiń decyzje i dopisz uzasadnienia',
  'Dopisz konkretne ścieżki plików i komendy',
  'Doprecyzuj następny krok na start kolejnej sesji'
]

export function HandoffModal({
  session,
  minimized,
  closeAfterSaveDefault = false,
  onMinimize,
  onRestore,
  onClose,
  onCloseTerminal,
  onInjectPrompt
}: HandoffModalProps): React.JSX.Element | null {
  const [tab, setTab] = useState<TabMode>('generate')
  const [models, setModels] = useState<OllamaModelInfo[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [modelsNotice, setModelsNotice] = useState<string | null>(null)

  const [generating, setGenerating] = useState(false)
  const [refining, setRefining] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [progress, setProgress] = useState<HandoffProgressEvent | null>(null)
  const [sourceInfo, setSourceInfo] = useState<{
    type: 'transcript' | 'buffer'
    chars: number
  } | null>(null)
  const [draftMarkdown, setDraftMarkdown] = useState('')
  const [undoStack, setUndoStack] = useState<string[]>([])

  const [chatMessages, setChatMessages] = useState<HandoffChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const chatEndRef = useRef<HTMLDivElement | null>(null)

  const [saving, setSaving] = useState(false)
  const [savedPath, setSavedPath] = useState<string | null>(null)

  const [history, setHistory] = useState<HandoffHistoryItem[]>([])
  const [selectedHistoryPath, setSelectedHistoryPath] = useState<string | null>(null)
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null)
  const [deletingHandoff, setDeletingHandoff] = useState(false)
  const [copied, setCopied] = useState(false)

  const sessionId = session?.id ?? null

  useEffect(() => {
    if (!session) return
    setTab('generate')
    setDraftMarkdown('')
    setUndoStack([])
    setChatMessages([])
    setChatInput('')
    setGenerateError(null)
    setProgress(null)
    setSourceInfo(null)
    setSavedPath(null)
    setConfirmDeletePath(null)
    setCopied(false)
    setGenerating(false)
    setRefining(false)

    void window.missionControl.listOllamaModels().then((res) => {
      setModels(res.models)
      let savedModel: string | null = null
      try {
        savedModel = localStorage.getItem(LAST_MODEL_STORAGE_KEY)
      } catch {
        // ignore
      }
      const hasSaved = savedModel && res.models.some((m) => m.name === savedModel)
      setSelectedModel(hasSaved ? savedModel! : res.defaultModel || res.models[0]?.name || '')
      setModelsNotice(res.error || null)
    })

    void window.missionControl.listHandoffs(session.cwd).then((items) => {
      setHistory(items)
      setSelectedHistoryPath(items[0]?.path ?? null)
    })
  }, [sessionId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sessionId) return
    const unsub = window.missionControl.onHandoffProgress((ev) => {
      if (ev.sessionId !== sessionId) return
      setProgress(ev)
    })
    return unsub
  }, [sessionId])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages, refining])

  const cloudModels = useMemo(() => models.filter((m) => m.provider === 'cloud'), [models])
  const localModels = useMemo(() => models.filter((m) => m.provider !== 'cloud'), [models])

  const selectedModelMeta = useMemo(
    () => models.find((m) => m.name === selectedModel) ?? null,
    [models, selectedModel]
  )

  if (!session) return null

  const isBusy = generating || refining
  const activeHistoryItem =
    history.find((item) => item.path === selectedHistoryPath) ?? history[0] ?? null

  const handleModelChange = (nextModel: string): void => {
    setSelectedModel(nextModel)
    try {
      localStorage.setItem(LAST_MODEL_STORAGE_KEY, nextModel)
    } catch {
      // ignore
    }
  }

  const handleGenerate = async (): Promise<void> => {
    if (!selectedModel || isBusy) return
    setGenerating(true)
    setGenerateError(null)
    setSavedPath(null)
    setProgress({
      sessionId: session.id,
      phase: 'reading',
      charsGenerated: 0,
      percent: 5,
      message: 'Przygotowywanie kontekstu sesji…'
    })
    try {
      const result = await window.missionControl.generateHandoff({
        sessionId: session.id,
        title: session.title,
        cwd: session.cwd,
        model: selectedModel,
        transcriptPath: session.transcriptPath,
        resumeConversationId: session.resumeConversationId
      })
      if (draftMarkdown.trim()) {
        setUndoStack((prev) => [...prev.slice(-9), draftMarkdown])
      }
      setDraftMarkdown(result.markdown)
      setSourceInfo({ type: result.sourceType, chars: result.contextChars })
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Błąd generowania notatki')
    } finally {
      setGenerating(false)
    }
  }

  const handleSendChat = async (overrideText?: string): Promise<void> => {
    const instruction = (overrideText ?? chatInput).trim()
    if (!instruction || !selectedModel || isBusy) return

    const nextMessages: HandoffChatMessage[] = [
      ...chatMessages,
      { role: 'user', content: instruction }
    ]
    setChatMessages(nextMessages)
    if (!overrideText) setChatInput('')
    setRefining(true)
    setGenerateError(null)
    setSavedPath(null)
    setProgress({
      sessionId: session.id,
      phase: 'refining',
      charsGenerated: 0,
      percent: 10,
      message: 'Doprecyzowywanie notatki…'
    })

    try {
      const res = await window.missionControl.refineHandoff({
        sessionId: session.id,
        title: session.title,
        cwd: session.cwd,
        model: selectedModel,
        transcriptPath: session.transcriptPath,
        resumeConversationId: session.resumeConversationId,
        currentMarkdown: draftMarkdown,
        messages: chatMessages,
        instruction
      })

      if (res.didUpdateNote && res.updatedMarkdown !== draftMarkdown) {
        setUndoStack((prev) => [...prev.slice(-9), draftMarkdown])
        setDraftMarkdown(res.updatedMarkdown)
      }

      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.didUpdateNote ? `${res.reply} (notatka zaktualizowana ✓)` : res.reply
        }
      ])
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Błąd doprecyzowania notatki'
      setGenerateError(msg)
      setChatMessages((prev) => [...prev, { role: 'assistant', content: `Błąd: ${msg}` }])
    } finally {
      setRefining(false)
    }
  }

  const handleUndo = (): void => {
    if (undoStack.length === 0) return
    const previous = undoStack[undoStack.length - 1]
    setUndoStack((prev) => prev.slice(0, -1))
    setDraftMarkdown(previous)
    setSavedPath(null)
  }

  const handleSave = async (shouldCloseTerminal: boolean): Promise<void> => {
    if (!draftMarkdown.trim()) return
    setSaving(true)
    try {
      const res = await window.missionControl.saveHandoff({
        title: session.title,
        cwd: session.cwd,
        markdown: draftMarkdown
      })
      setSavedPath(res.archivePath)
      const refreshed = await window.missionControl.listHandoffs(session.cwd)
      setHistory(refreshed)
      setSelectedHistoryPath(refreshed[0]?.path ?? null)
      if (shouldCloseTerminal) {
        onClose()
        onCloseTerminal(session.id)
      }
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Nie udało się zapisać pliku')
    } finally {
      setSaving(false)
    }
  }

  const handleInject = (): void => {
    if (!activeHistoryItem?.content) return
    const prompt = `Kontynuujemy pracę nad projektem. Oto podsumowanie z wcześniejszej sesji (${activeHistoryItem.filename}):\n\n${activeHistoryItem.content}\n\nZapoznaj się z kontekstem — zaraz napiszę, czym się teraz zajmujemy.`
    onInjectPrompt(session.id, prompt)
    onClose()
  }

  const handleCopy = async (): Promise<void> => {
    if (!activeHistoryItem?.content) return
    await window.missionControl.writeClipboardText(activeHistoryItem.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const handleDeleteHistoryItem = async (filePath: string): Promise<void> => {
    setDeletingHandoff(true)
    try {
      const updated = await window.missionControl.deleteHandoff(filePath, session.cwd)
      setHistory(updated)
      setConfirmDeletePath(null)
      if (selectedHistoryPath === filePath) {
        setSelectedHistoryPath(updated[0]?.path ?? null)
      }
    } finally {
      setDeletingHandoff(false)
    }
  }

  // Minimized floating status/progress dock in bottom-right corner
  if (minimized) {
    const pct = Math.max(0, Math.min(100, progress?.percent ?? (isBusy ? 15 : 100)))
    const isError = Boolean(generateError) && !isBusy
    const isReady = !isBusy && !isError && Boolean(draftMarkdown.trim())
    const accentColor = isError
      ? 'var(--mc-danger)'
      : isReady
        ? 'var(--mc-success)'
        : 'var(--mc-accent)'

    return (
      <div
        className="mc-pixel-card fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-1.5 border-2 p-2.5 shadow-xl"
        style={{
          backgroundColor: 'var(--mc-surface-solid)',
          borderColor: accentColor,
          color: 'var(--mc-text)'
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {isBusy ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" style={{ color: accentColor }} />
            ) : isReady ? (
              <Check className="h-3.5 w-3.5 shrink-0" style={{ color: accentColor }} />
            ) : (
              <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: accentColor }} />
            )}
            <span className="truncate text-[11px] font-bold uppercase tracking-wide">
              {isBusy
                ? `Handoff: ${session.title}`
                : isReady
                  ? `Gotowy: ${session.title}`
                  : isError
                    ? `Błąd: ${session.title}`
                    : `Handoff: ${session.title}`}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onRestore}
              title="Przywróć okno Handoff"
              className="mc-pixel-btn flex h-6 items-center gap-1 border px-1.5 text-[10px] font-bold"
              style={{
                backgroundColor: 'var(--mc-accent)',
                borderColor: 'var(--mc-accent)',
                color: 'var(--mc-accent-fg)'
              }}
            >
              <Maximize2 className="h-3 w-3" />
              <span>Otwórz</span>
            </button>
            {!isBusy && (
              <button
                type="button"
                onClick={onClose}
                title="Zamknij Handoff"
                className="mc-pixel-btn flex h-6 w-6 items-center justify-center border"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-border-strong)',
                  color: 'var(--mc-text-muted)'
                }}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
          <span className="truncate" style={{ color: isError ? 'var(--mc-danger)' : 'var(--mc-text-muted)' }}>
            {isError
              ? generateError
              : isBusy
                ? progress?.message || 'Generowanie notatki…'
                : isReady
                  ? `Gotowe (${draftMarkdown.length.toLocaleString('pl-PL')} zn.) · kliknij Otwórz`
                  : selectedModelMeta?.label || selectedModel || 'Zminimalizowane'}
          </span>
          {isBusy && (
            <span className="shrink-0 font-bold" style={{ color: accentColor }}>
              {pct}%
            </span>
          )}
        </div>

        {(isBusy || isReady) && (
          <div
            className="h-1.5 w-full overflow-hidden border"
            style={{
              backgroundColor: 'var(--mc-chrome)',
              borderColor: 'var(--mc-border)'
            }}
          >
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${isReady ? 100 : pct}%`,
                backgroundColor: accentColor
              }}
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          if (isBusy) onMinimize()
          else onClose()
        }
      }}
    >
      <div
        className="mc-pixel-card flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden border-2 p-[2px]"
        style={{
          backgroundColor: 'var(--mc-surface-solid)',
          borderColor: 'var(--mc-border-strong)',
          color: 'var(--mc-text)'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b-2 px-3 py-2"
          style={{
            backgroundColor: 'var(--mc-title-active-bg)',
            borderColor: 'var(--mc-border)',
            color: 'var(--mc-title-active-fg)'
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <h2 className="truncate text-xs font-bold uppercase tracking-wider">
              Session Handoff — {session.title}
            </h2>
            {selectedModelMeta?.provider === 'cloud' ? (
              <span
                className="inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-accent)',
                  color: 'var(--mc-accent)'
                }}
              >
                <Cloud className="h-2.5 w-2.5" />
                Chmura
              </span>
            ) : selectedModel ? (
              <span
                className="inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-accent-2)',
                  color: 'var(--mc-accent-2)'
                }}
              >
                <Cpu className="h-2.5 w-2.5" />
                Lokalny
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onMinimize}
              title="Minimalizuj do paska postępu (możesz pracować dalej w terminalu)"
              className="mc-pixel-btn flex h-6 w-6 items-center justify-center border"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-border-strong)',
                color: 'var(--mc-text)'
              }}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Zamknij okno"
              className="mc-pixel-btn flex h-6 w-6 items-center justify-center border"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-border-strong)',
                color: 'var(--mc-text)'
              }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div
          className="flex items-center justify-between gap-2 border-b-2 px-4 py-2"
          style={{ borderColor: 'var(--mc-border)', backgroundColor: 'var(--mc-chrome)' }}
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('generate')}
              className="mc-pixel-btn border px-3 py-1 text-xs font-bold transition-colors"
              style={{
                borderColor: tab === 'generate' ? 'var(--mc-accent)' : 'var(--mc-border)',
                backgroundColor: tab === 'generate' ? 'var(--mc-accent)' : 'var(--mc-surface)',
                color: tab === 'generate' ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
              }}
            >
              Generuj i doprecyzuj
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className="mc-pixel-btn flex items-center gap-1.5 border px-3 py-1 text-xs font-bold transition-colors"
              style={{
                borderColor: tab === 'history' ? 'var(--mc-accent)' : 'var(--mc-border)',
                backgroundColor: tab === 'history' ? 'var(--mc-accent)' : 'var(--mc-surface)',
                color: tab === 'history' ? 'var(--mc-accent-fg)' : 'var(--mc-text)'
              }}
            >
              <History className="h-3.5 w-3.5" />
              <span>Historia Handoffów</span>
              {history.length > 0 && (
                <span className="border px-1 text-[10px] font-bold">{history.length}</span>
              )}
            </button>
          </div>

          {tab === 'generate' && undoStack.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              disabled={isBusy}
              className="mc-pixel-btn flex items-center gap-1 border px-2 py-1 text-[11px] font-bold disabled:opacity-50"
              style={{
                backgroundColor: 'var(--mc-surface)',
                borderColor: 'var(--mc-border-strong)',
                color: 'var(--mc-text)'
              }}
            >
              <Undo2 className="h-3 w-3" />
              <span>Cofnij zmianę ({undoStack.length})</span>
            </button>
          )}
        </div>

        {/* Body */}
        {tab === 'generate' ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4">
            {/* Top controls: model selector + generate */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold" style={{ color: 'var(--mc-text-muted)' }}>
                Model:
              </label>
              <select
                value={selectedModel}
                onChange={(e) => handleModelChange(e.target.value)}
                disabled={isBusy || models.length === 0}
                className="min-w-[260px] flex-1 border-2 px-2.5 py-1.5 font-mono text-xs outline-none"
                style={{
                  backgroundColor: 'var(--mc-chrome)',
                  borderColor: 'var(--mc-border-strong)',
                  color: 'var(--mc-text)'
                }}
              >
                {cloudModels.length > 0 && (
                  <optgroup label="⚡ Chmura (szybkie — agy)">
                    {cloudModels.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.label || m.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {localModels.length > 0 && (
                  <optgroup label="🖥 Lokalne (Ollama)">
                    {localModels.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.label || m.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={isBusy || !selectedModel}
                className="mc-pixel-btn flex items-center gap-1.5 border-2 px-3 py-1.5 text-xs font-bold disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--mc-accent)',
                  borderColor: 'var(--mc-accent)',
                  color: 'var(--mc-accent-fg)'
                }}
              >
                {generating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generuję…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{draftMarkdown ? 'Wygeneruj ponownie' : 'Generuj Handoff'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Live progress bar during generation / refinement */}
            {isBusy && (
              <div
                className="flex flex-col gap-1.5 border-2 px-3 py-2"
                style={{
                  backgroundColor: 'var(--mc-chrome)',
                  borderColor: 'var(--mc-accent)'
                }}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--mc-text)' }}>
                    <Loader2 className="h-3 w-3 animate-spin" style={{ color: 'var(--mc-accent)' }} />
                    {progress?.message || (refining ? 'Doprecyzowywanie notatki…' : 'Generowanie notatki…')}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold" style={{ color: 'var(--mc-accent)' }}>
                      {progress?.percent ?? 15}%
                    </span>
                    <button
                      type="button"
                      onClick={onMinimize}
                      className="underline opacity-85 hover:opacity-100"
                      style={{ color: 'var(--mc-accent)' }}
                    >
                      Minimalizuj w tle
                    </button>
                  </div>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden border"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-border)'
                  }}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${Math.max(6, Math.min(100, progress?.percent ?? 15))}%`,
                      backgroundColor: 'var(--mc-accent)'
                    }}
                  />
                </div>
              </div>
            )}

            {modelsNotice && (
              <div
                className="border px-3 py-1.5 text-[11px]"
                style={{
                  borderColor: 'var(--mc-border)',
                  backgroundColor: 'var(--mc-chrome)',
                  color: 'var(--mc-text-muted)'
                }}
              >
                {modelsNotice}
              </div>
            )}

            {generateError && (
              <div
                className="border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--mc-danger)',
                  backgroundColor: 'color-mix(in srgb, var(--mc-danger) 12%, transparent)',
                  color: 'var(--mc-danger)'
                }}
              >
                {generateError}
              </div>
            )}

            {/* Main split area: Markdown draft (left) + Refine Chat (right) */}
            <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
              {/* Left: Note editor */}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5">
                <div
                  className="flex items-center justify-between text-[11px]"
                  style={{ color: 'var(--mc-text-muted)' }}
                >
                  <span>
                    Źródło:{' '}
                    <span style={{ color: 'var(--mc-text)' }}>
                      {sourceInfo
                        ? `${sourceInfo.type === 'transcript' ? 'Transkrypt rozmowy (JSONL)' : 'Bufor terminala'} (${sourceInfo.chars.toLocaleString('pl-PL')} zn.) + Git`
                        : session.transcriptPath || session.resumeConversationId
                          ? 'Transkrypt JSONL + Git'
                          : 'Bufor terminala + Git'}
                    </span>
                  </span>
                  {savedPath && (
                    <span className="font-bold" style={{ color: 'var(--mc-success)' }}>
                      Zapisano do Obsidiana ✓
                    </span>
                  )}
                </div>

                <textarea
                  value={draftMarkdown}
                  onChange={(e) => setDraftMarkdown(e.target.value)}
                  placeholder="Kliknij „Generuj Handoff”, żeby model przygotował szczegółowe podsumowanie decyzji, zmian, pomysłów i następnych kroków. Możesz edytować treść ręcznie albo doprecyzować ją w czacie po prawej."
                  className="min-h-[280px] w-full flex-1 resize-none border-2 p-3 font-mono text-xs leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--mc-chrome)',
                    borderColor: 'var(--mc-border-strong)',
                    color: 'var(--mc-text)'
                  }}
                />

                {savedPath && (
                  <div
                    className="truncate font-mono text-[10px]"
                    style={{ color: 'var(--mc-success)' }}
                  >
                    Zapisano: {savedPath}
                  </div>
                )}
              </div>

              {/* Right: Note refinement chat */}
              <div
                className="flex w-80 shrink-0 flex-col overflow-hidden border-2"
                style={{
                  backgroundColor: 'var(--mc-chrome)',
                  borderColor: 'var(--mc-border-strong)'
                }}
              >
                <div
                  className="flex items-center gap-1.5 border-b-2 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-border)',
                    color: 'var(--mc-text)'
                  }}
                >
                  <MessageSquare className="h-3.5 w-3.5" style={{ color: 'var(--mc-accent)' }} />
                  <span>Czat z notatką</span>
                </div>

                <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2.5 text-xs">
                  {chatMessages.length === 0 ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--mc-text-muted)' }}>
                        Doprecyzuj notatkę rozmową — model ma wgląd w aktualny draft oraz oryginalny transkrypt sesji i sam uzupełni brakujące ustalenia.
                      </p>
                      <div className="flex flex-col gap-1">
                        {QUICK_REFINE_PROMPTS.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            disabled={isBusy || !selectedModel}
                            onClick={() => void handleSendChat(chip)}
                            className="mc-pixel-btn border px-2 py-1 text-left text-[10px] leading-snug transition-opacity hover:opacity-100 disabled:opacity-40"
                            style={{
                              backgroundColor: 'var(--mc-surface)',
                              borderColor: 'var(--mc-border)',
                              color: 'var(--mc-text)'
                            }}
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    chatMessages.map((msg, idx) => (
                      <div
                        key={idx}
                        className="border px-2.5 py-1.5 text-[11px] leading-relaxed whitespace-pre-wrap"
                        style={{
                          backgroundColor:
                            msg.role === 'user' ? 'var(--mc-tab-active-bg)' : 'var(--mc-surface)',
                          borderColor:
                            msg.role === 'user' ? 'var(--mc-accent)' : 'var(--mc-border)',
                          color: 'var(--mc-text)'
                        }}
                      >
                        <div
                          className="mb-0.5 font-mono text-[9px] font-bold uppercase"
                          style={{
                            color: msg.role === 'user' ? 'var(--mc-accent)' : 'var(--mc-text-muted)'
                          }}
                        >
                          {msg.role === 'user' ? 'Ty' : 'Asystent'}
                        </div>
                        {msg.content}
                      </div>
                    ))
                  )}
                  {refining && (
                    <div
                      className="flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[10px]"
                      style={{
                        backgroundColor: 'var(--mc-surface)',
                        borderColor: 'var(--mc-accent)',
                        color: 'var(--mc-text-muted)'
                      }}
                    >
                      <Loader2 className="h-3 w-3 animate-spin" style={{ color: 'var(--mc-accent)' }} />
                      <span>Analizuję i aktualizuję notatkę…</span>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                <div
                  className="flex items-end gap-1.5 border-t-2 p-2"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-border)'
                  }}
                >
                  <textarea
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleSendChat()
                      }
                    }}
                    disabled={isBusy}
                    rows={2}
                    placeholder="Np. dopisz decyzje o..."
                    className="min-w-0 flex-1 resize-none border px-2 py-1 font-mono text-[11px] outline-none disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--mc-chrome)',
                      borderColor: 'var(--mc-border-strong)',
                      color: 'var(--mc-text)'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleSendChat()}
                    disabled={isBusy || !chatInput.trim() || !selectedModel}
                    title="Wyślij polecenie (Enter)"
                    className="mc-pixel-btn flex h-8 w-8 shrink-0 items-center justify-center border-2 disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--mc-accent)',
                      borderColor: 'var(--mc-accent)',
                      color: 'var(--mc-accent-fg)'
                    }}
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 overflow-hidden p-4">
            {history.length > 0 && activeHistoryItem ? (
              <div className="flex min-h-[300px] w-full gap-3 overflow-hidden">
                {/* Session list sidebar */}
                <div
                  className="flex w-52 shrink-0 flex-col gap-1 overflow-y-auto border-2 p-1.5"
                  style={{
                    backgroundColor: 'var(--mc-chrome)',
                    borderColor: 'var(--mc-border-strong)'
                  }}
                >
                  {history.map((item) => {
                    const active = item.path === activeHistoryItem.path
                    return (
                      <div
                        key={item.path}
                        onClick={() => {
                          setSelectedHistoryPath(item.path)
                          setConfirmDeletePath(null)
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelectedHistoryPath(item.path)
                            setConfirmDeletePath(null)
                          }
                        }}
                        className="group flex cursor-pointer flex-col items-start border px-2.5 py-2 text-left transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--mc-tab-active-bg)' : 'var(--mc-surface)',
                          borderColor: active ? 'var(--mc-accent)' : 'var(--mc-border)',
                          color: 'var(--mc-text)'
                        }}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="truncate font-mono text-[11px] font-bold">
                            {new Date(item.updatedAt).toLocaleDateString('pl-PL', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {item.isLatest && (
                              <span
                                className="border px-1 py-0.5 text-[9px] font-bold"
                                style={{
                                  borderColor: 'var(--mc-success)',
                                  color: 'var(--mc-success)'
                                }}
                              >
                                NOWY
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedHistoryPath(item.path)
                                setConfirmDeletePath(item.path)
                              }}
                              title="Usuń ten plik Handoff z dysku"
                              className="opacity-0 transition-opacity group-hover:opacity-80 hover:!opacity-100"
                              style={{ color: 'var(--mc-danger)' }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <span
                          className="mt-0.5 w-full truncate font-mono text-[10px]"
                          style={{ color: 'var(--mc-text-muted)' }}
                        >
                          {item.filename}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {/* Selected session preview */}
                <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-hidden">
                  <div
                    className="flex items-center justify-between gap-2 text-[11px]"
                    style={{ color: 'var(--mc-text-muted)' }}
                  >
                    <span className="min-w-0 truncate font-mono">{activeHistoryItem.path}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span>{new Date(activeHistoryItem.updatedAt).toLocaleString('pl-PL')}</span>
                      {confirmDeletePath === activeHistoryItem.path ? (
                        <div className="flex items-center gap-1">
                          <span className="font-bold" style={{ color: 'var(--mc-danger)' }}>
                            Usunąć plik?
                          </span>
                          <button
                            type="button"
                            disabled={deletingHandoff}
                            onClick={() => void handleDeleteHistoryItem(activeHistoryItem.path)}
                            className="mc-pixel-btn border px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              borderColor: 'var(--mc-danger)',
                              backgroundColor: 'var(--mc-danger)',
                              color: '#ffffff'
                            }}
                          >
                            {deletingHandoff ? '...' : 'Tak'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingHandoff}
                            onClick={() => setConfirmDeletePath(null)}
                            className="mc-pixel-btn border px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              borderColor: 'var(--mc-border-strong)',
                              backgroundColor: 'var(--mc-surface)',
                              color: 'var(--mc-text)'
                            }}
                          >
                            Nie
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePath(activeHistoryItem.path)}
                          title="Usuń tę notatkę Handoff z dysku"
                          className="mc-pixel-btn inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            borderColor: 'var(--mc-danger)',
                            backgroundColor: 'var(--mc-surface)',
                            color: 'var(--mc-danger)'
                          }}
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Usuń</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <pre
                    className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap border-2 p-3 font-mono text-xs leading-relaxed"
                    style={{
                      backgroundColor: 'var(--mc-chrome)',
                      borderColor: 'var(--mc-border-strong)',
                      color: 'var(--mc-text)'
                    }}
                  >
                    {activeHistoryItem.content}
                  </pre>
                </div>
              </div>
            ) : (
              <div
                className="flex min-h-[220px] w-full flex-col items-center justify-center gap-2 text-center text-xs"
                style={{ color: 'var(--mc-text-muted)' }}
              >
                <p>Brak zapisanych notatek Handoff dla tego projektu.</p>
                <button
                  type="button"
                  onClick={() => setTab('generate')}
                  className="mc-pixel-btn border-2 px-3 py-1.5 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-border-strong)',
                    color: 'var(--mc-text)'
                  }}
                >
                  Wygeneruj pierwszy Handoff
                </button>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t-2 px-4 py-2.5"
          style={{
            backgroundColor: 'var(--mc-chrome)',
            borderColor: 'var(--mc-border)'
          }}
        >
          {tab === 'generate' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="mc-pixel-btn border-2 px-3 py-1.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-border-strong)',
                  color: 'var(--mc-text)'
                }}
              >
                Zamknij
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSave(false)}
                  disabled={saving || isBusy || !draftMarkdown.trim()}
                  className="mc-pixel-btn flex items-center gap-1.5 border-2 px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                  style={{
                    backgroundColor: closeAfterSaveDefault ? 'var(--mc-surface)' : 'var(--mc-accent)',
                    borderColor: closeAfterSaveDefault ? 'var(--mc-border-strong)' : 'var(--mc-accent)',
                    color: closeAfterSaveDefault ? 'var(--mc-text)' : 'var(--mc-accent-fg)'
                  }}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Zapisuję…' : 'Zapisz do Obsidiana'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(true)}
                  disabled={saving || isBusy || !draftMarkdown.trim()}
                  className="mc-pixel-btn flex items-center gap-1.5 border-2 px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                  style={{
                    backgroundColor: closeAfterSaveDefault ? 'var(--mc-success)' : 'var(--mc-surface)',
                    borderColor: closeAfterSaveDefault ? 'var(--mc-success)' : 'var(--mc-border-strong)',
                    color: closeAfterSaveDefault ? '#111110' : 'var(--mc-text)'
                  }}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Zapisz i zamknij terminal</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="mc-pixel-btn border-2 px-3 py-1.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--mc-surface)',
                  borderColor: 'var(--mc-border-strong)',
                  color: 'var(--mc-text)'
                }}
              >
                Zamknij
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  disabled={!activeHistoryItem}
                  className="mc-pixel-btn flex items-center gap-1.5 border-2 px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--mc-surface)',
                    borderColor: 'var(--mc-border-strong)',
                    color: 'var(--mc-text)'
                  }}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Skopiowano' : 'Kopiuj'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleInject}
                  disabled={!activeHistoryItem}
                  className="mc-pixel-btn flex items-center gap-1.5 border-2 px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--mc-accent)',
                    borderColor: 'var(--mc-accent)',
                    color: 'var(--mc-accent-fg)'
                  }}
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Wklej do terminala</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
