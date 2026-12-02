import { useState, type CSSProperties } from 'react'
import { ChevronDown, ChevronRight, FolderPlus, RefreshCw, X } from 'lucide-react'
import { cn } from '../lib/utils'
import FileTree, { type FileNode } from './FileTree'
import OpenFilesGroup, { type Tab } from './OpenFilesGroup'
import FileContextMenu from './FileContextMenu'
import type { InactiveFile, OpenFilesSort } from '../lib/fileActivity'
import { rootParentLabel } from '../lib/workspaceRoots'

export interface Heading {
  level: number
  text: string
}

/** 从 Markdown 源码提取标题大纲（跳过代码围栏内的 # 行），供侧边栏大纲视图与命令面板共用 */
export function extractHeadings(source: string): Heading[] {
  const headings: Heading[] = []
  let inFence = false
  for (const line of source.split(/\r?\n/)) {
    const fence = line.match(/^\s*(`{3,}|~{3,})/)
    if (fence) {
      inFence = !inFence
      continue
    }
    if (!inFence) {
      const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/)
      if (m) headings.push({ level: m[1].length, text: m[2] })
    }
  }
  return headings
}

type SidebarView = 'tree' | 'outline'

/** 侧栏展示的一个工作区根目录（与 store 的 WorkspaceRoot 结构一致） */
export interface WorkspaceRootView {
  path: string
  name: string
  tree: FileNode[]
  error: string | null
  collapsed: boolean
  loaded: boolean
}

interface SidebarProps {
  view: SidebarView
  roots: readonly WorkspaceRootView[]
  tabs: Tab[]
  inactiveFiles?: InactiveFile[]
  openFilesSort?: OpenFilesSort
  onSortFiles?: (sort: OpenFilesSort) => void
  onCloseInactiveFile?: (path: string) => void
  activeTabId: string | null
  activePath: string | null
  sidebarPosition: 'left' | 'right'
  sidebarWidth: number
  onSidebarWidthChange: (width: number) => void
  onOpenFile: (path: string) => void
  onToggleNode: (path: string, rootPath: string) => void
  onCloseTab: (id: string) => void
  onSetActiveTab: (id: string) => void
  onToggleRoot?: (path: string) => void
  onRefreshRoot?: (path: string) => void
  onRemoveRoot?: (path: string) => void
  /** 不提供时（如浏览器预览）不显示「添加目录」入口 */
  onAddRoot?: () => void
}

const SIDEBAR_WIDTH_MIN = 200
const SIDEBAR_WIDTH_MAX = 480
const SIDEBAR_WIDTH_DEFAULT = 280

/** VS Code 式边缘拖拽手柄（sash）：悬停显示 3px accent 线，拖拽调宽，双击复位，聚焦后支持 ←/→ 微调 */
function Resizer({
  side,
  width,
  onResize,
  onReset,
}: {
  side: 'left' | 'right'
  width: number
  onResize: (width: number) => void
  onReset: () => void
}) {
  const [dragging, setDragging] = useState(false)
  const active = dragging
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="调整侧边栏宽度"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_WIDTH_MIN}
      aria-valuemax={SIDEBAR_WIDTH_MAX}
      tabIndex={0}
      className="group/sash absolute top-0 bottom-0 z-20 w-1.5 cursor-col-resize outline-none"
      style={{ [side]: -3 } as CSSProperties}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onReset()
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        // preventDefault 会吞掉原生聚焦，显式聚焦保证点完手柄立即可用 ←/→ 微调
        ;(e.currentTarget as HTMLElement).focus()
        setDragging(true)
        const startX = e.clientX
        const startWidth = width
        const started = performance.now()
        const onMove = (ev: MouseEvent) => {
          // 双击由连续两次快速单击构成，若位移+时长都极小则视为双击的第一次按下，不调宽
          if (performance.now() - started < 150 && Math.abs(ev.clientX - startX) < 3) return
          // 手柄贴右缘（左栏）：右拖加宽；贴左缘（右栏）：左拖加宽
          const delta = (ev.clientX - startX) * (side === 'right' ? 1 : -1)
          const next = startWidth + delta
          if (next !== startWidth) {
            onResize(Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, next)))
          }
        }
        const onUp = () => {
          setDragging(false)
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', onUp)
          document.body.style.cursor = ''
          document.body.style.userSelect = ''
        }
        window.addEventListener('mousemove', onMove)
        window.addEventListener('mouseup', onUp)
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          e.stopPropagation()
          const dir = e.key === 'ArrowLeft' ? -1 : 1
          const delta = dir * (e.shiftKey ? 50 : 10) * (side === 'right' ? 1 : -1)
          onResize(Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, width + delta)))
        }
      }}
    >
      {/* 视觉指示线：悬停/拖拽/键盘聚焦时显示 */}
      <div
        className={cn(
          'absolute inset-y-0 transition-colors duration-150',
          side === 'left' ? 'left-0 right-auto w-[3px]' : 'right-0 left-auto w-[3px]',
          active
            ? 'bg-[color:var(--color-accent)] opacity-100'
            : 'bg-[color:var(--color-accent)] opacity-0 group-hover/sash:opacity-60 group-focus-within/sash:opacity-60 group-focus/sash:opacity-60',
        )}
      />
    </div>
  )
}

const rootActionBtn =
  'flex h-5 w-5 shrink-0 items-center justify-center rounded text-[color:var(--color-text-tertiary)] opacity-0 transition-opacity hover:bg-[color:var(--color-sidebar-active)] hover:text-[color:var(--color-text-primary)] focus-visible:opacity-100 group-hover/root:opacity-100 group-focus-within/root:opacity-100'

/** 工作区里的一个根目录：标题行点击折叠，悬停出现刷新/移除；右键菜单同样可移除。 */
function WorkspaceRootSection({
  root,
  hint,
  activePath,
  onOpenFile,
  onToggleNode,
  onToggle,
  onRefresh,
  onRemove,
}: {
  root: WorkspaceRootView
  /** 同名根目录时显示上级路径以便区分 */
  hint: string
  activePath: string | null
  onOpenFile: (path: string) => void
  onToggleNode: (path: string) => void
  onToggle?: () => void
  onRefresh?: () => void
  onRemove?: () => void
}) {
  const expanded = !root.collapsed
  return (
    <section aria-label={`工作区目录 ${root.name}`} className="pb-1">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        data-file-path={root.path}
        data-file-name={root.name}
        data-file-is-dir="true"
        data-workspace-root="true"
        title={root.path}
        className="group/root flex items-center gap-1.5 rounded-md py-1.5 pl-2 pr-1 cursor-pointer select-none text-xs font-semibold text-[color:var(--color-text-secondary)] hover:bg-[color:var(--color-sidebar-hover)] hover:text-[color:var(--color-text-primary)] transition-colors"
        onClick={() => onToggle?.()}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
          e.preventDefault()
          onToggle?.()
        }}
      >
        {expanded ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
        <span className="min-w-0 truncate">{root.name}</span>
        {hint && <span className="min-w-0 truncate font-normal opacity-60">{hint}</span>}
        <span className="flex-1" />
        {onRefresh && (
          <button
            type="button"
            className={rootActionBtn}
            title="刷新此目录"
            aria-label={`刷新 ${root.name}`}
            onClick={(e) => { e.stopPropagation(); onRefresh() }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <RefreshCw size={12} />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            className={rootActionBtn}
            title="从工作区移除（不删除磁盘文件）"
            aria-label={`从工作区移除 ${root.name}`}
            onClick={(e) => { e.stopPropagation(); onRemove() }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <X size={13} />
          </button>
        )}
      </div>
      {expanded && (
        <div className="pl-2">
          {root.error && (
            <p
              role="status"
              className="mx-2 mb-2 rounded-md border border-[color:var(--color-border-base)] bg-[color:var(--color-bg-secondary)] px-2 py-2 text-xs text-[color:var(--color-text-secondary)]"
              title={root.error}
            >
              <span className="block font-medium">目录暂不可用或部分内容读取失败</span>
              <span className="block mt-1 break-words">{root.error}</span>
              <span className="block mt-1">保留上次列表，目录恢复后自动重试。</span>
            </p>
          )}
          {root.loaded && !root.error && root.tree.length === 0 && (
            <p className="px-3 py-1.5 text-xs text-[color:var(--color-text-tertiary)]">没有 Markdown 文件</p>
          )}
          <FileTree
            nodes={root.tree}
            activePath={activePath}
            onOpenFile={onOpenFile}
            onToggleNode={onToggleNode}
          />
        </div>
      )}
    </section>
  )
}

/** 同名根目录（不区分大小写）才需要显示上级路径。 */
function rootHints(roots: readonly WorkspaceRootView[]): Map<string, string> {
  const counts = new Map<string, number>()
  for (const root of roots) counts.set(root.name.toLowerCase(), (counts.get(root.name.toLowerCase()) ?? 0) + 1)
  return new Map(roots.map((root) => [
    root.path,
    (counts.get(root.name.toLowerCase()) ?? 0) > 1 ? rootParentLabel(root.path) : '',
  ]))
}

function OutlineList({ source }: { source: string }) {
  const headings = extractHeadings(source)
  if (headings.length === 0) {
    return (
      <p className="px-3 py-6 text-xs text-center text-[color:var(--color-text-tertiary)]">
        打开文件后可在此查看大纲
      </p>
    )
  }
  return (
    <div className="py-2">
      {headings.map((h, i) => (
        <button
          key={`${i}-${h.text}`}
          className="flex w-full items-center rounded-md py-1.5 pr-3 text-left text-sm text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-sidebar-hover)] transition-colors"
          style={{ paddingLeft: 12 + (h.level - 1) * 12 }}
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('scroll-to-heading', { detail: { index: i, text: h.text } }),
            )
          }
        >
          <span className="truncate">{h.text}</span>
        </button>
      ))}
    </div>
  )
}

export default function Sidebar({
  view,
  roots,
  tabs,
  inactiveFiles = [],
  openFilesSort = 'recent',
  onSortFiles,
  onCloseInactiveFile,
  activeTabId,
  activePath,
  sidebarPosition,
  sidebarWidth,
  onSidebarWidthChange,
  onOpenFile,
  onToggleNode,
  onCloseTab,
  onSetActiveTab,
  onToggleRoot,
  onRefreshRoot,
  onRemoveRoot,
  onAddRoot,
}: SidebarProps) {
  const width = sidebarWidth
  const rootPaths = roots.map((root) => root.path)
  const hints = rootHints(roots)

  return (
    <div
      className="surface-sidebar relative flex flex-col h-full bg-[color:var(--color-sidebar)] border-[color:var(--color-border-base)]"
      style={{
        width,
        borderRightWidth: sidebarPosition === 'left' ? 1 : 0,
        borderLeftWidth: sidebarPosition === 'right' ? 1 : 0,
      }}
    >
      {/* 视图内容：目录 / 大纲由常驻图标栏切换，不再放标题条与横排页签，留出更多垂直空间 */}
      <FileContextMenu
        className="flex-1 overflow-y-auto overflow-x-hidden pt-1"
        roots={rootPaths}
        onOpenFile={onOpenFile}
        onRemoveRoot={onRemoveRoot}
      >
        {view === 'tree' ? (
          <>
            <OpenFilesGroup
              tabs={tabs}
              activeTabId={activeTabId}
              roots={rootPaths}
              onCloseTab={onCloseTab}
              onSetActive={onSetActiveTab}
              sort={openFilesSort}
              onSortChange={onSortFiles}
            />
            <OpenFilesGroup
              label="不活跃"
              inactive
              tabs={inactiveFiles.map(file => ({ id: file.path, path: file.path, name: file.path.split('/').pop() || file.path }))}
              activeTabId={null}
              roots={rootPaths}
              onSetActive={onOpenFile}
              onCloseTab={path => onCloseInactiveFile?.(path)}
            />
            {roots.map((root) => (
              <WorkspaceRootSection
                key={root.path}
                root={root}
                hint={hints.get(root.path) ?? ''}
                activePath={activePath}
                onOpenFile={onOpenFile}
                onToggleNode={(path) => onToggleNode(path, root.path)}
                onToggle={onToggleRoot && (() => onToggleRoot(root.path))}
                onRefresh={onRefreshRoot && (() => onRefreshRoot(root.path))}
                onRemove={onRemoveRoot && (() => onRemoveRoot(root.path))}
              />
            ))}
            {onAddRoot && (
              <button
                type="button"
                className="mx-1 mt-0.5 mb-2 flex w-[calc(100%-0.5rem)] items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-[color:var(--color-text-tertiary)] hover:bg-[color:var(--color-sidebar-hover)] hover:text-[color:var(--color-text-primary)] transition-colors"
                onClick={onAddRoot}
                title="把另一个目录加入工作区，与现有目录同时显示"
              >
                <FolderPlus size={14} className="shrink-0" />
                添加目录
              </button>
            )}
          </>
        ) : (
          <OutlineList source={tabs.find((t) => t.id === activeTabId)?.content ?? ''} />
        )}
      </FileContextMenu>

      {/* 宽度拖拽手柄：贴侧栏外边缘，悬停/拖拽显示 accent 指示线 */}
      {/* side=手柄贴合的侧栏边缘（朝向内容区的一侧）：左栏贴右缘、右栏贴左缘 */}
      <Resizer
        side={sidebarPosition === 'left' ? 'right' : 'left'}
        width={width}
        onResize={onSidebarWidthChange}
        onReset={() => onSidebarWidthChange(SIDEBAR_WIDTH_DEFAULT)}
      />
    </div>
  )
}
