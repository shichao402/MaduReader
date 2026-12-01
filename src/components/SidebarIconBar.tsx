import { cn } from '../lib/utils'

export default function SidebarIconBar({
  sidebarPosition,
  activeView,
  collapsed,
  onSetView,
  onToggleCollapse,
}: {
  sidebarPosition: 'left' | 'right'
  activeView: 'tree' | 'outline'
  collapsed: boolean
  onSetView: (view: 'tree' | 'outline') => void
  onToggleCollapse: () => void
}) {
  const btnActive =
    'w-9 h-9 flex items-center justify-center rounded-md bg-transparent border-none text-[color:var(--color-primary)] hover:bg-[color:var(--color-sidebar-hover)] transition-colors'

  const btn =
    'w-9 h-9 flex items-center justify-center rounded-md bg-transparent border-none text-[color:var(--color-text-secondary)] hover:bg-[color:var(--color-sidebar-hover)] hover:text-[color:var(--color-text-primary)] transition-colors'

  // 收起态：箭头指向即将展开的侧栏方向；展开态：箭头指向折叠方向。
  const CollapseIcon = collapsed
    ? sidebarPosition === 'left' ? ChevronRightIcon : ChevronLeftIcon
    : sidebarPosition === 'left' ? ChevronLeftIcon : ChevronRightIcon

  return (
    <div
      className={cn(
        'w-12 shrink-0 flex flex-col py-2 gap-1 bg-[color:var(--color-sidebar)] transition-all',
        sidebarPosition === 'left'
          ? 'border-r border-[color:var(--color-border-base)]'
          : 'order-2 border-l border-[color:var(--color-border-base)]',
      )}
    >
      <button
        className={activeView === 'tree' ? btnActive : btn}
        title="目录"
        onClick={() => onSetView('tree')}
      >
        <FolderIcon />
      </button>
      <button
        className={activeView === 'outline' ? btnActive : btn}
        title="大纲"
        onClick={() => onSetView('outline')}
      >
        <OutlineIcon />
      </button>
      <button
        className={cn(btn, 'mt-auto')}
        title={collapsed ? '展开侧边栏' : '折叠侧边栏'}
        onClick={onToggleCollapse}
      >
        <CollapseIcon />
      </button>
    </div>
  )
}

function FolderIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  )
}
function OutlineIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 6h10M4 12h16M4 18h10" />
      <circle cx="19" cy="6" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="18" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}
function ChevronLeftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m15 18-6-6 6-6" />
    </svg>
  )
}
function ChevronRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}
