import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tabStore, type Tab } from '../../src/stores/tabs'
import { sanitizeSession } from '../../src/lib/session'
import { containingRoot, relativeToRoots, rootDisplayName, rootLabels, rootParentLabel } from '../../src/lib/workspaceRoots'

type Entry = { name: string; isDirectory: boolean }
const mocks = vi.hoisted(() => ({
  readDir: vi.fn<(path: string) => Promise<Entry[]>>(),
  readText: vi.fn<(path: string) => Promise<string>>(),
  exists: vi.fn<(path: string) => Promise<boolean>>(),
}))
vi.mock('../../src/lib/fsAccess', () => ({
  allowAndReadDir: mocks.readDir,
  allowAndReadTextFile: mocks.readText,
}))
vi.mock('@tauri-apps/plugin-fs', () => ({ readDir: mocks.readDir, readTextFile: mocks.readText, exists: mocks.exists }))
vi.mock('../../src/lib/perfLog', () => ({ perfLog: vi.fn().mockResolvedValue(undefined) }))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((yes) => { resolve = yes })
  return { promise, resolve }
}
const file = (name: string): Entry => ({ name, isDirectory: false })
const dir = (name: string): Entry => ({ name, isDirectory: true })
function tab(path: string): Tab {
  return { id: path, path, name: path.split('/').pop()!, content: `snapshot:${path}`, isModified: true, isUntitled: false }
}
let listing: Map<string, Entry[] | Error>
const rootNames = () => tabStore.roots.map((root) => root.path)
const treeNames = (path: string) => tabStore.roots.find((root) => root.path === path)?.tree.map((node) => node.name)
async function settle() {
  await tabStore.refreshFileTree()
}

beforeEach(() => {
  tabStore.reset()
  vi.resetAllMocks()
  listing = new Map()
  mocks.readDir.mockImplementation(async (path) => {
    const result = listing.get(path) ?? []
    if (result instanceof Error) throw result
    return result
  })
  mocks.readText.mockResolvedValue('# disk')
  mocks.exists.mockResolvedValue(true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('multi-root workspace store', () => {
  it('adding a root keeps the existing roots, trees and expansion', async () => {
    listing.set('/a', [dir('sub')])
    listing.set('/a/sub', [file('one.md')])
    listing.set('/b', [file('two.md')])
    tabStore.addWorkspaceRoot('/a')
    await settle()
    tabStore.toggleFileNode('/a/sub')
    const treeA = tabStore.roots[0].tree
    tabStore.addWorkspaceRoot('/b')
    await settle()
    expect(rootNames()).toEqual(['/a', '/b'])
    expect(tabStore.roots[0].tree).toBe(treeA)
    expect(tabStore.findNode('/a/sub')?.expanded).toBe(true)
    expect(treeNames('/b')).toEqual(['two.md'])
    expect(tabStore.workingDirectory).toBe('/a')
  })

  it('adding an existing root (case-insensitive on Windows) does not duplicate it and re-expands it', async () => {
    tabStore.addWorkspaceRoot('D:\\Docs')
    tabStore.toggleRootCollapsed('D:/Docs')
    expect(tabStore.roots[0].collapsed).toBe(true)
    tabStore.addWorkspaceRoot('d:/docs/')
    await settle()
    expect(rootNames()).toEqual(['D:/Docs'])
    expect(tabStore.roots[0].collapsed).toBe(false)
  })

  it('POSIX roots that differ only in case are distinct', () => {
    tabStore.addWorkspaceRoot('/Notes')
    tabStore.addWorkspaceRoot('/notes')
    expect(rootNames()).toEqual(['/Notes', '/notes'])
  })

  it('refreshing one root does not rescan the others', async () => {
    listing.set('/a', [file('a.md')])
    listing.set('/b', [file('b.md')])
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/b')
    await settle()
    mocks.readDir.mockClear()
    listing.set('/b', [file('b.md'), file('c.md')])
    await tabStore.refreshFileTree('/b')
    expect(mocks.readDir.mock.calls.map(([path]) => path)).toEqual(['/b'])
    expect(treeNames('/b')).toEqual(['b.md', 'c.md'])
  })

  it('a failing root keeps its last tree and error without affecting healthy roots', async () => {
    listing.set('/a', [file('a.md')])
    listing.set('/b', [file('b.md')])
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/b')
    await settle()
    const treeB = tabStore.roots[1].tree
    listing.set('/a', [file('a.md'), file('new.md')])
    listing.set('/b', new Error('disconnected'))
    await settle()
    expect(treeNames('/a')).toEqual(['a.md', 'new.md'])
    expect(tabStore.roots[0].error).toBeNull()
    expect(tabStore.roots[1].tree).toBe(treeB)
    expect(tabStore.roots[1].error).toContain('disconnected')
    expect(tabStore.directoryError).toContain('disconnected')
  })

  it('removing a root drops its tree but keeps opened files and other roots', async () => {
    listing.set('/a', [file('a.md')])
    listing.set('/b', [file('b.md')])
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/b')
    await settle()
    await tabStore.openFile('/b/b.md')
    tabStore.removeWorkspaceRoot('/b')
    expect(rootNames()).toEqual(['/a'])
    expect(tabStore.tabs.map((item) => item.path)).toEqual(['/b/b.md'])
    expect(tabStore.findNode('/b/b.md')).toBeUndefined()
    expect(tabStore.findNode('/a/a.md')).toBeDefined()
  })

  it('discards a scan result for a root removed while scanning, and does not abort pending opens', async () => {
    const gate = deferred<Entry[]>()
    mocks.readDir.mockImplementation(async (path) => path === '/b' ? gate.promise : [file('a.md')])
    tabStore.addWorkspaceRoot('/a')
    await settle()
    tabStore.addWorkspaceRoot('/b')
    const pending = tabStore.refreshFileTree('/b')
    const text = deferred<string>()
    mocks.readText.mockImplementationOnce(() => text.promise)
    const opening = tabStore.openFile('/a/a.md')
    tabStore.removeWorkspaceRoot('/b')
    gate.resolve([file('late.md')])
    text.resolve('# A')
    await Promise.all([pending, opening])
    expect(rootNames()).toEqual(['/a'])
    expect(tabStore.findNode('/b/late.md')).toBeUndefined()
    expect(tabStore.activeContent).toBe('# A')
  })

  it('opening a file outside every root does not add or replace roots', async () => {
    tabStore.addWorkspaceRoot('/a')
    await settle()
    await tabStore.openFile('/elsewhere/x.md')
    expect(rootNames()).toEqual(['/a'])
  })

  it('opening a file into an empty workspace still uses its folder as the first root', async () => {
    await tabStore.openFile('/docs/readme.md')
    expect(rootNames()).toEqual(['/docs'])
  })

  it('marks missing sources per owning root and only probes files outside every root', async () => {
    listing.set('/a', [file('keep.md')])
    listing.set('/b', [file('other.md')])
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/b')
    const gone = tab('/b/gone.md')
    const keep = tab('/a/keep.md')
    const outside = tab('/outside/x.md')
    tabStore.tabs = [gone, keep, outside]
    mocks.exists.mockResolvedValue(false)
    await settle()
    expect(gone.sourceMissing).toBe(true)
    expect(keep.sourceMissing).not.toBe(true)
    expect(outside.sourceMissing).toBe(true)
    expect(mocks.exists.mock.calls.map(([path]) => path)).toEqual(['/outside/x.md'])
  })

  it('nested roots use the deepest root as evidence', async () => {
    listing.set('/a', [dir('inner')])
    listing.set('/a/inner', [file('x.md')])
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/a/inner')
    const doc = tab('/a/inner/x.md')
    tabStore.tabs = [doc]
    await settle()
    listing.set('/a', new Error('outer offline'))
    listing.set('/a/inner', [])
    await settle()
    expect(doc.sourceMissing).toBe(true)
    expect(mocks.exists).not.toHaveBeenCalled()
  })

  it.each([
    ['/a/inner', '/a'],
    ['/a', '/a/inner'],
  ])('toggles only the clicked root tree with nested roots ordered %s, %s', async (first, second) => {
    listing.set('/a', [dir('inner'), dir('other')])
    listing.set('/a/inner', [dir('sub')])
    listing.set('/a/inner/sub', [file('x.md')])
    listing.set('/a/other', [file('y.md')])
    tabStore.addWorkspaceRoot(first)
    tabStore.addWorkspaceRoot(second)
    await settle()
    const outer = tabStore.roots.find(root => root.path === '/a')!
    const inner = tabStore.roots.find(root => root.path === '/a/inner')!
    const outerSub = outer.tree.find(node => node.path === '/a/inner')!.children[0]
    const innerSub = inner.tree[0]
    tabStore.toggleRootCollapsed('/a/inner')

    tabStore.toggleFileNode('/a/inner/sub', '/a')
    expect(outerSub.expanded).toBe(true)
    expect(innerSub.expanded).toBe(false)
    expect(inner.collapsed).toBe(true)
    await settle()
    expect(outer.tree.find(node => node.path === '/a/inner')!.children[0].expanded).toBe(true)
    expect(inner.tree[0].expanded).toBe(false)

    tabStore.toggleFileNode('/a/inner/sub', '/a/inner')
    tabStore.toggleFileNode('/a/inner/sub', '/a')
    expect(outer.tree.find(node => node.path === '/a/inner')!.children[0].expanded).toBe(false)
    expect(inner.tree[0].expanded).toBe(true)
  })

  it('does not fall back to another tree when the specified root or node is missing', async () => {
    listing.set('/a', [dir('sub')])
    listing.set('/a/sub', [file('x.md')])
    listing.set('/b', [file('y.md')])
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/b')
    await settle()
    const version = tabStore.version
    tabStore.toggleFileNode('/a/sub', '/removed')
    tabStore.toggleFileNode('/a/sub', '/b')
    expect(tabStore.findNode('/a/sub')?.expanded).toBe(false)
    expect(tabStore.version).toBe(version)
  })

  it('normalizes Windows root paths for scoped toggles', async () => {
    listing.set('D:/Docs', [dir('sub')])
    listing.set('D:/Docs/sub', [file('x.md')])
    tabStore.addWorkspaceRoot('D:/Docs')
    await settle()
    tabStore.toggleFileNode('D:\\Docs\\sub', 'd:\\docs\\')
    expect(tabStore.findNode('D:/Docs/sub')?.expanded).toBe(true)
  })

  it('a virtual workspace is replaced by a real root rather than mixed with it', async () => {
    await tabStore.setVirtualWorkspace('web-demo', [{ path: 'web-demo/a.md', content: '# demo' }])
    tabStore.addWorkspaceRoot('/real')
    expect(tabStore.isVirtualWorkspace).toBe(false)
    expect(rootNames()).toEqual(['/real'])
  })

  it('removing the last root leaves an empty, non-virtual workspace', async () => {
    tabStore.addWorkspaceRoot('/a')
    tabStore.removeWorkspaceRoot('/a')
    expect(rootNames()).toEqual([])
    expect(tabStore.workingDirectory).toBe('')
    expect(tabStore.fileTree).toEqual([])
  })

  it('the combined fileTree keeps its reference while root trees are unchanged', async () => {
    listing.set('/a', [file('a.md')])
    listing.set('/b', [file('b.md')])
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/b')
    await settle()
    const combined = tabStore.fileTree
    expect(combined.map((node) => node.name)).toEqual(['a.md', 'b.md'])
    await settle()
    expect(tabStore.fileTree).toBe(combined)
  })
})

describe('multi-root session persistence', () => {
  it('snapshots every root and keeps workingDirectory for older versions', () => {
    tabStore.addWorkspaceRoot('/a')
    tabStore.addWorkspaceRoot('/b')
    const snapshot = tabStore.snapshotSession()
    expect(snapshot.workspaceRoots).toEqual(['/a', '/b'])
    expect(snapshot.workingDirectory).toBe('/a')
  })

  it('restores all roots in order', async () => {
    listing.set('/a', [file('a.md')])
    listing.set('/b', [file('b.md')])
    await tabStore.restoreSession({ workingDirectory: '/a', workspaceRoots: ['/a', '/b'], openPaths: [], activePath: null })
    await settle()
    expect(rootNames()).toEqual(['/a', '/b'])
    expect(treeNames('/b')).toEqual(['b.md'])
  })

  it('migrates a legacy single-directory session', async () => {
    const legacy = sanitizeSession({ workingDirectory: '/docs', openPaths: [] })
    expect(legacy.workspaceRoots).toEqual(['/docs'])
    await tabStore.restoreSession(legacy)
    expect(rootNames()).toEqual(['/docs'])
  })

  it('drops malformed roots and caps the list', () => {
    const many = Array.from({ length: 100 }, (_, index) => `/r${index}`)
    const result = sanitizeSession({ workingDirectory: '', workspaceRoots: ['/ok', 42, '', '  ', ...many] })
    expect(result.workspaceRoots?.[0]).toBe('/ok')
    expect(result.workspaceRoots).toHaveLength(64)
    expect(sanitizeSession({ workingDirectory: '' }).workspaceRoots).toEqual([])
  })

  it('an explicitly empty root list wins over a stale workingDirectory', () => {
    expect(sanitizeSession({ workingDirectory: '/old', workspaceRoots: [] }).workspaceRoots).toEqual([])
  })
})

describe('workspace root path helpers', () => {
  it('finds the deepest containing root with platform case rules', () => {
    expect(containingRoot('D:/Work/Docs/a.md', ['d:/work', 'D:/work/docs'])).toBe('D:/work/docs')
    expect(containingRoot('/Notes/a.md', ['/notes'])).toBeNull()
    expect(containingRoot('/notes2/a.md', ['/notes'])).toBeNull()
  })
  it('returns relative paths per root and falls back to the full path', () => {
    expect(relativeToRoots('E:\\notes\\x\\y.md', ['D:/a', 'E:/notes'])).toEqual({ root: 'E:/notes', relative: 'x/y.md' })
    expect(relativeToRoots('C:\\tmp\\z.md', ['D:/a'])).toEqual({ root: null, relative: 'C:/tmp/z.md' })
  })
  it('names roots by their last segment', () => {
    expect(rootDisplayName('D:/work/specs/')).toBe('specs')
    expect(rootDisplayName('D:/')).toBe('D:')
    expect(rootDisplayName('/')).toBe('/')
    expect(rootDisplayName('//server/share')).toBe('share')
    expect(rootParentLabel('D:/projA/docs')).toBe('D:/projA')
  })
  it('builds short distinguishable labels for same-named roots', () => {
    const labels = rootLabels(['D:/projA/docs', 'D:/projB/Docs', 'E:/notes', 'D:/x/a/shared', 'E:/y/a/shared'])
    expect(labels.get('D:/projA/docs')).toBe('projA/docs')
    expect(labels.get('D:/projB/Docs')).toBe('projB/Docs')
    expect(labels.get('E:/notes')).toBe('notes')
    expect(labels.get('D:/x/a/shared')).toBe('D:/x/a/shared')
    expect(labels.get('E:/y/a/shared')).toBe('E:/y/a/shared')
  })
})
