import { beforeEach, describe, expect, it, vi } from 'vitest'

const { openPaths, getTabStore } = vi.hoisted(() => ({ openPaths: vi.fn(), getTabStore: vi.fn() }))
vi.mock('../../src/lib/openPaths', async () => {
  const actual = await vi.importActual<typeof import('../../src/lib/openPaths')>('../../src/lib/openPaths')
  return { ...actual, openPaths }
})
vi.mock('../../src/bridge', () => ({ getTabStore }))

import { runOpenPaths } from '../../src/lib/openPathActions'

const EMPTY = { file: [], directory: [] }
// 单测环境不是 Tauri：默认把 store 伪装成"原生桌面"以走通用断言路径。
const nativeStore = { isVirtualWorkspace: false, hasVirtualFile: (_p: string) => true }

describe('runOpenPaths', () => {
  beforeEach(() => {
    openPaths.mockReset()
    getTabStore.mockReturnValue(nativeStore)
  })

  it('normalizes typed paths before opening and records successful ones', async () => {
    openPaths.mockResolvedValue({ error: null, outcomes: [{ path: 'D:/notes/a.md', error: null }] })
    const result = await runOpenPaths(['  "D:\\notes\\.\\a.md"  '], 'file', EMPTY)
    expect(openPaths).toHaveBeenCalledWith(['D:/notes/a.md'])
    expect(result.ok).toBe(true)
    expect(result.history.file).toEqual(['D:/notes/a.md'])
  })
  it('rejects empty or invalid input without opening', async () => {
    const result = await runOpenPaths(['   ', '""'], 'file', EMPTY)
    expect(openPaths).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
    expect(result.error).toContain('请输入有效')
  })
  it('surfaces failures inline and only records succeeded outcomes', async () => {
    openPaths.mockResolvedValue({
      error: null,
      outcomes: [
        { path: '/bad.md', error: 'permission denied' },
        { path: '/ok.md', error: null },
      ],
    })
    const result = await runOpenPaths(['/bad.md', '/ok.md'], 'file', EMPTY)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('permission denied')
    expect(result.history.file).toEqual(['/ok.md'])
  })
  it('gives a readable hint instead of probing native fs in browser preview', async () => {
    getTabStore.mockReturnValue({ isVirtualWorkspace: true, hasVirtualFile: () => false })
    const result = await runOpenPaths(['/outside.md'], 'file', EMPTY)
    expect(openPaths).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
    expect(result.error).toContain('浏览器预览仅支持示例工作区内的路径')
  })
  it('rejects directory opening in browser preview with a clear hint', async () => {
    getTabStore.mockReturnValue({ isVirtualWorkspace: true, hasVirtualFile: () => true })
    const result = await runOpenPaths(['web-demo'], 'directory', EMPTY)
    expect(openPaths).not.toHaveBeenCalled()
    expect(result.error).toContain('浏览器预览不支持添加目录')
  })
})
