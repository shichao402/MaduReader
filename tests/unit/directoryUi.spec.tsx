import { describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import OpenFilesGroup, { toRelative, type Tab } from '../../src/components/OpenFilesGroup'
import Sidebar, { type WorkspaceRootView } from '../../src/components/Sidebar'

const noop = () => {}
const tab: Tab = {
  id: 'keep', path: '/notes/readme.md', name: 'readme.md', content: '# retained snapshot',
  isModified: false, isUntitled: false,
}

function opened(tabs: Tab[]) {
  return renderToStaticMarkup(createElement(OpenFilesGroup, {
    tabs, activeTabId: 'keep', roots: ['/notes'], onCloseTab: noop, onSetActive: noop,
  }))
}

function root(error: string | null, extra: Partial<WorkspaceRootView> = {}): WorkspaceRootView {
  return { path: '/notes', name: 'notes', tree: [], error, collapsed: false, loaded: true, ...extra }
}

function sidebar(directoryError: string | null, view: 'tree' | 'outline' = 'tree', roots = [root(directoryError)]) {
  return renderToStaticMarkup(createElement(Sidebar, {
    view, roots, tabs: [tab], activeTabId: 'keep',
    activePath: tab.path, sidebarPosition: 'left', sidebarWidth: 280,
    onSidebarWidthChange: noop, onOpenFile: noop, onToggleNode: noop, onCloseTab: noop, onSetActiveTab: noop,
  }))
}

describe('directory sync UI', () => {
  it('shows missing source while keeping the tab usable', () => {
    const html = opened([{ ...tab, sourceMissing: true }])
    expect(html).toContain('文件已移动或删除')
    expect(html).toContain('当前保留已打开的内容快照')
    expect(html).toContain('readme.md')
    expect(html).toContain('role="button"')
  })
  it('does not warn about ordinary or restored sources', () => {
    expect(opened([tab, { ...tab, id: 'ok', sourceMissing: false }])).not.toContain('文件已移动或删除')
  })
  it('preserves the unsaved marker on a missing source', () => {
    expect(opened([{ ...tab, sourceMissing: true, isModified: true }])).toContain('未保存')
  })
  it('reports unavailable root and retains the opened group', () => {
    const html = sidebar('无法读取目录：path does not exist')
    expect(html).toContain('role="status"')
    expect(html).toContain('目录暂不可用或部分内容读取失败')
    expect(html).toContain('目录恢复后自动重试')
    expect(html).toContain('readme.md')
  })
  it('does not report an error after recovery', () => {
    expect(sidebar(null)).not.toContain('目录暂不可用')
  })
  it('does not insert directory errors into the document outline', () => {
    expect(sidebar('permission denied', 'outline')).not.toContain('目录暂不可用')
  })
  it('escapes error details instead of treating them as markup', () => {
    expect(sidebar('<script>bad</script>')).toContain('&lt;script&gt;bad&lt;/script&gt;')
  })
})

describe('multi-root workspace sidebar', () => {
  const file = (path: string) => ({ name: path.split('/').pop()!, path, isDir: false, children: [], expanded: false })
  it('passes the displayed root for clicks and Enter on duplicate directory paths', () => {
    const child = () => ({ name: 'sub', path: '/notes/inner/sub', isDir: true, children: [file('/notes/inner/sub/x.md')], expanded: true })
    const roots = [
      root(null, { path: '/notes/inner', name: 'inner', tree: [child()] }),
      root(null, { tree: [{ name: 'inner', path: '/notes/inner', isDir: true, children: [child()], expanded: true }] }),
    ]
    const host = document.createElement('div')
    document.body.append(host)
    const renderer = createRoot(host)
    const onToggleNode = vi.fn()
    const onOpenFile = vi.fn()
    try {
      act(() => renderer.render(createElement(Sidebar, {
        view: 'tree', roots, tabs: [], activeTabId: null, activePath: null,
        sidebarPosition: 'left', sidebarWidth: 280, onSidebarWidthChange: noop,
        onOpenFile, onToggleNode, onCloseTab: noop, onSetActiveTab: noop,
      })))
      const nodes = host.querySelectorAll<HTMLElement>('[data-file-path="/notes/inner/sub"]')
      expect(nodes).toHaveLength(2)
      act(() => nodes[0].click())
      act(() => nodes[1].click())
      act(() => nodes[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
      expect(onToggleNode.mock.calls).toEqual([
        ['/notes/inner/sub', '/notes/inner'],
        ['/notes/inner/sub', '/notes'],
        ['/notes/inner/sub', '/notes'],
      ])
      act(() => host.querySelector<HTMLElement>('[data-file-path="/notes/inner/sub/x.md"]')!.click())
      expect(onOpenFile).toHaveBeenCalledWith('/notes/inner/sub/x.md')
    } finally {
      act(() => renderer.unmount())
      host.remove()
    }
  })
  it('renders every root as its own section with its own tree', () => {
    const html = sidebar(null, 'tree', [
      root(null, { path: 'D:/work/specs', name: 'specs', tree: [file('D:/work/specs/a.md')] }),
      root(null, { path: 'E:/notes', name: 'notes', tree: [file('E:/notes/b.md')] }),
    ])
    expect(html).toContain('工作区目录 specs')
    expect(html).toContain('工作区目录 notes')
    expect(html.indexOf('a.md')).toBeLessThan(html.indexOf('工作区目录 notes'))
    expect(html).toContain('data-workspace-root="true"')
  })
  it('shows an error only under the failing root', () => {
    const html = sidebar(null, 'tree', [
      root(null, { path: '/a', name: 'a', tree: [file('/a/ok.md')] }),
      root('无法读取目录「/b」：denied', { path: '/b', name: 'b' }),
    ])
    expect(html.match(/目录暂不可用/g)).toHaveLength(1)
    expect(html.indexOf('目录暂不可用')).toBeGreaterThan(html.indexOf('工作区目录 b'))
  })
  it('disambiguates roots with the same name by their parent path', () => {
    const html = sidebar(null, 'tree', [
      root(null, { path: 'D:/projA/docs', name: 'docs' }),
      root(null, { path: 'D:/projB/docs', name: 'docs' }),
    ])
    expect(html).toContain('D:/projA')
    expect(html).toContain('D:/projB')
  })
  it('hides a collapsed root tree but keeps its header', () => {
    const html = sidebar(null, 'tree', [root(null, { collapsed: true, tree: [file('/notes/hidden.md')] })])
    expect(html).toContain('工作区目录 notes')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('hidden.md')
  })
  it('tells a loaded empty root apart from one still loading', () => {
    expect(sidebar(null, 'tree', [root(null)])).toContain('没有 Markdown 文件')
    expect(sidebar(null, 'tree', [root(null, { loaded: false })])).not.toContain('没有 Markdown 文件')
  })
  it('labels duplicate open file names by their distinguishable root', () => {
    const html = renderToStaticMarkup(createElement(OpenFilesGroup, {
      tabs: [
        { ...tab, id: 'a', path: 'D:/projA/docs/guide.md', name: 'guide.md' },
        { ...tab, id: 'b', path: 'D:/projB/docs/sub/guide.md', name: 'guide.md' },
      ],
      activeTabId: 'a', roots: ['D:/projA/docs', 'D:/projB/docs'], onCloseTab: noop, onSetActive: noop,
    }))
    expect(html).toContain('>projA/docs<')
    expect(html).toContain('>projB/docs/sub<')
  })
})

describe('platform-relative source labels', () => {
  it('respects case-sensitive POSIX roots', () => {
    expect(toRelative('/Notes/a.md', '/notes')).toBe('/Notes/a.md')
  })
  it('handles the POSIX root', () => {
    expect(toRelative('/docs/a.md', '/')).toBe('docs/a.md')
  })
  it('handles the Windows drive root', () => {
    expect(toRelative('D:\\docs\\a.md', 'd:\\')).toBe('docs/a.md')
  })
  it('keeps UNC roots usable', () => {
    expect(toRelative('\\\\server\\Share\\docs\\a.md', '\\\\SERVER\\share')).toBe('docs/a.md')
  })
  it('does not accept a prefix that is only a sibling name', () => {
    expect(toRelative('/notes2/a.md', '/notes')).toBe('/notes2/a.md')
  })
})
