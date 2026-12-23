import * as Dialog from '@radix-ui/react-dialog'
import { X, FolderOpen, Folder, MousePointerClick } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { pickSystemPaths, runOpenPaths, type OpenActionResult } from '../lib/openPathActions'
import { normalizeInputPath } from '../lib/pathNormalization'
import { loadOpenHistory, readOpenHistory, type OpenHistoryKind } from '../lib/openHistory'
import type { HistoryData } from '../lib/openHistory'

const EMPTY: HistoryData = { file: [], directory: [] }

export interface OpenPathDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: OpenHistoryKind
}

const inputClass =
  'w-full px-3 py-2 text-sm bg-[color:var(--color-bg-secondary)] border border-[color:var(--color-border-base)] rounded-md text-[color:var(--color-text-primary)] focus:outline-none focus:border-[color:var(--color-primary)] placeholder:text-[color:var(--color-text-tertiary)]'

const btnBase = 'px-4 py-2 text-sm font-medium rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

/**
 * 内置的文件/目录打开组件：只留一个路径输入、最近 5 条历史下拉、
 * 「打开」按钮与调用系统选择器的「选择」按钮；不实现文件浏览等复杂功能。
 */
export default function OpenPathDialog({ open, onOpenChange, kind }: OpenPathDialogProps) {
  const [path, setPath] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<HistoryData>(EMPTY)
  const inputRef = useRef<HTMLInputElement>(null)
  const historyRef = useRef<HistoryData>(EMPTY)
  historyRef.current = history

  useEffect(() => {
    if (!open) return
    setPath('')
    setError(null)
    setBusy(false)
    void loadOpenHistory().then(setHistory)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [open])

  const finish = useCallback((result: OpenActionResult) => {
    setBusy(false)
    setHistory(result.history)
    if (result.ok) {
      setError(null)
      onOpenChange(false)
    } else {
      setError(result.error ?? '打开失败')
    }
  }, [onOpenChange])

  const handleOpen = useCallback(async () => {
    if (busy) return
    const normalized = normalizeInputPath(path)
    if (!normalized) { setError('请输入有效的文件或目录路径'); return }
    setBusy(true)
    setError(null)
    try {
      finish(await runOpenPaths([normalized], kind, historyRef.current))
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [busy, path, kind, finish])

  const handlePick = useCallback(async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const picked = await pickSystemPaths(kind)
      if (!picked.length) { setBusy(false); return }
      finish(await runOpenPaths(picked, kind, historyRef.current))
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [busy, kind, finish])

  const items = readOpenHistory(kind, history)
  const title = kind === 'directory' ? '打开目录' : '打开文件'
  const Icon = kind === 'directory' ? Folder : FolderOpen
  const placeholder = kind === 'directory'
    ? '输入目录路径，例如 D:\\notes 或 /Users/me/notes'
    : '输入文件路径，例如 D:\\notes\\README.md'

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-[2000] animate-fade-in" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[2001] w-[90%] max-w-[560px] bg-[color:var(--color-bg-primary)] rounded-lg shadow-xl border border-[color:var(--color-border-base)] animate-fade-in"
          onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus() }}
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-[color:var(--color-border-base)] bg-[color:var(--color-sidebar-header)]">
            <Dialog.Title className="flex items-center gap-2 text-lg font-semibold text-[color:var(--color-text-primary)]">
              <Icon size={18} className="text-[color:var(--color-accent)]" />
              {title}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button aria-label="关闭" className="w-8 h-8 flex items-center justify-center rounded-md text-[color:var(--color-text-secondary)] hover:bg-[color:var(--color-bg-hover)] transition-colors">
                <X size={18} />
              </button>
            </Dialog.Close>
          </div>

          <div className="p-5">
            <label htmlFor="open-path-input" className="block text-sm text-[color:var(--color-text-primary)] mb-1.5">路径</label>
            <input
              id="open-path-input"
              ref={inputRef}
              className={inputClass}
              value={path}
              onChange={(e) => { setPath(e.target.value); if (error) setError(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleOpen() } }}
              placeholder={placeholder}
              spellCheck={false}
              disabled={busy}
            />

            <label htmlFor="open-path-history" className="block text-xs text-[color:var(--color-text-secondary)] mt-3 mb-1.5">最近打开</label>
            <select
              id="open-path-history"
              className={inputClass}
              value=""
              onChange={(e) => { if (e.target.value) { setPath(e.target.value); setError(null) } }}
              disabled={busy || items.length === 0}
            >
              <option value="">{items.length ? '选择一条最近记录…' : '暂无历史记录'}</option>
              {items.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>

            {error && (
              <p role="alert" className="mt-3 whitespace-pre-wrap break-all max-h-28 overflow-auto text-xs text-[color:var(--color-danger)]">{error}</p>
            )}

            <div className="flex gap-3 pt-5 mt-5 border-t border-[color:var(--color-border-base)]">
              <button
                className={`${btnBase} bg-[color:var(--color-primary)] text-white hover:bg-[color:var(--color-primary-hover)]`}
                onClick={() => void handleOpen()}
                disabled={busy}
              >
                {busy ? '正在打开…' : '打开'}
              </button>
              <button
                className={`${btnBase} flex items-center gap-1.5 bg-[color:var(--color-bg-secondary)] border border-[color:var(--color-border-base)] text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-bg-hover)]`}
                onClick={() => void handlePick()}
                disabled={busy}
                title="调用系统文件/目录选择器"
              >
                <MousePointerClick size={15} />
                选择
              </button>
              <div className="flex-1" />
              <Dialog.Close asChild>
                <button className={`${btnBase} bg-[color:var(--color-bg-secondary)] border border-[color:var(--color-border-base)] text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-bg-hover)]`}>
                  取消
                </button>
              </Dialog.Close>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
