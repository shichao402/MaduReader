// 文件/目录打开对话框的最近 5 条历史记录。
// 与会话（session.json）、设置（config.json）分开存放，避免污染恢复逻辑与设置结构。
// Tauri 下走 Rust 的 read_data_file / write_data_file；浏览器预览用 localStorage。

export type OpenHistoryKind = 'file' | 'directory'

const HISTORY_LIMIT = 5
const HISTORY_FILE = 'open-history.json'
const STORAGE_KEY = 'madureader-open-history'

export interface HistoryData {
  file: string[]
  directory: string[]
}

const EMPTY_HISTORY: HistoryData = { file: [], directory: [] }

const inTauri =
  typeof window !== 'undefined' &&
  '__TAURI_INTERNALS__' in window &&
  typeof (window as { __TAURI_INTERNALS__?: { invoke?: unknown } }).__TAURI_INTERNALS__?.invoke === 'function'

/** 同类去重（不区分 Windows 路径大小写）、只保留最近 5 条、过滤空串。 */
export function mergeHistory(existing: readonly string[], path: string): string[] {
  const value = path.trim()
  if (!value) return existing.slice(0, HISTORY_LIMIT)
  const key = (item: string) => item.replace(/\\/g, '/').toLowerCase()
  const next = [value, ...existing.filter((item) => key(item) !== key(value))]
  return next.slice(0, HISTORY_LIMIT)
}

function sanitize(data: unknown): HistoryData {
  if (!data || typeof data !== 'object') return { ...EMPTY_HISTORY }
  const raw = data as Partial<HistoryData>
  const list = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).slice(0, HISTORY_LIMIT)
      : []
  return { file: list(raw.file), directory: list(raw.directory) }
}

export async function loadOpenHistory(): Promise<HistoryData> {
  try {
    const data = inTauri
      ? await (await import('@tauri-apps/api/core')).invoke<string>('read_data_file', { fileName: HISTORY_FILE })
      : window.localStorage.getItem(STORAGE_KEY)
    return data ? sanitize(JSON.parse(data)) : { ...EMPTY_HISTORY }
  } catch {
    return { ...EMPTY_HISTORY }
  }
}

export function readOpenHistory(kind: OpenHistoryKind, data: HistoryData): string[] {
  return data[kind] ?? []
}

/** 记录一次成功打开的路径；返回更新后的历史数据便于调用方同步内存状态。 */
export function recordOpenHistory(data: HistoryData, kind: OpenHistoryKind, path: string): HistoryData {
  const next: HistoryData = { ...data, [kind]: mergeHistory(data[kind] ?? [], path) }
  return next
}

let writes: Promise<void> = Promise.resolve()

export function saveOpenHistory(data: HistoryData): Promise<void> {
  const snapshot = JSON.stringify(data)
  writes = writes.then(async () => {
    try {
      if (inTauri) {
        await (await import('@tauri-apps/api/core')).invoke('write_data_file', {
          fileName: HISTORY_FILE,
          content: snapshot,
        })
      } else {
        window.localStorage.setItem(STORAGE_KEY, snapshot)
      }
    } catch (error) {
      console.error('[OpenHistory] Failed to save:', error)
    }
  })
  return writes
}
