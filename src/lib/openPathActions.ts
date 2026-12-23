// 内置「打开路径」对话框的底层动作：调用系统选择器、执行打开并维护最近历史。
import { getTabStore } from '../bridge'
import { openPaths, noticeForResult } from './openPaths'
import { normalizeInputPath } from './pathNormalization'
import { recordOpenHistory, saveOpenHistory, type OpenHistoryKind, type HistoryData } from './openHistory'

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export interface OpenActionResult {
  ok: boolean
  error: string | null
  history: HistoryData
}

/** 系统文件/目录选择器：只负责取路径，不直接打开。 */
export async function pickSystemPaths(kind: OpenHistoryKind): Promise<string[]> {
  if (!isTauri) {
    if (kind === 'directory') return []
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.md,.markdown,text/markdown,text/plain'
    const file = await new Promise<File | null>((resolve) => {
      input.onchange = () => resolve(input.files?.[0] ?? null)
      input.click()
    })
    if (!file) return []
    const content = await file.text()
    await getTabStore().setVirtualWorkspace('browser-files', [
      { path: `browser-files/${file.name}`, content },
    ])
    return []
  }
  const dialog = await import('@tauri-apps/plugin-dialog')
  if (kind === 'directory') {
    const picked = await dialog.open({ directory: true, multiple: true, title: '添加目录到工作区' })
    return (Array.isArray(picked) ? picked : picked ? [picked] : []).filter(Boolean) as string[]
  }
  const picked = await dialog.open({
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
    multiple: false,
  })
  return picked ? [picked as string] : []
}

/**
 * 执行打开：先标准化路径，再逐个交给统一的 openPaths。
 * 只有成功打开的路径才写入最近 5 条历史；失败信息原样返回给对话框内联展示。
 */
export async function runOpenPaths(
  paths: string[],
  kind: OpenHistoryKind,
  history: HistoryData,
): Promise<OpenActionResult> {
  const normalized = paths.map(normalizeInputPath).filter(Boolean)
  if (!normalized.length) return { ok: false, error: '请输入有效的文件或目录路径', history }
  // 虚拟工作区（浏览器预览）没有原生文件系统：非示例文件路径直接给出可读提示，
  // 不去探测 fs 而抛原始技术错误。以 store 状态为准，避免依赖模块级运行时常量。
  const store = getTabStore()
  if (store.isVirtualWorkspace) {
    if (kind === 'directory') {
      return { ok: false, error: '浏览器预览不支持添加目录，请在桌面版中使用系统目录选择器', history }
    }
    const outside = normalized.filter((path) => !store.hasVirtualFile(path))
    if (outside.length) {
      return {
        ok: false,
        error: `浏览器预览仅支持示例工作区内的路径：\n${outside.join('\n')}`,
        history,
      }
    }
  }
  const result = await openPaths(normalized)
  let next = history
  for (const outcome of result.outcomes) {
    if (!outcome.error) next = recordOpenHistory(next, kind, outcome.path)
  }
  if (next !== history) void saveOpenHistory(next)
  const notice = noticeForResult(result)
  return { ok: !notice, error: notice?.details ?? null, history: next }
}
