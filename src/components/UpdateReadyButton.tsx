import { useEffect, useState } from 'react'
import { CircleArrowUp, LoaderCircle } from 'lucide-react'
import {
  applyUpdate,
  getUpdateStatus,
  onUpdateStatus,
  readyToInstall,
  updatesSupported,
  type UpdateView,
} from '../lib/updater'

/**
 * 主界面工具栏的「重启更新」入口：后台自动下载完成后才出现，点击即交给引擎安装并重启。
 * 安装失败时打开设置页，由「软件更新」区块展示原因并提供重试。
 */
export default function UpdateReadyButton({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [view, setView] = useState<UpdateView | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!updatesSupported()) return
    let disposed = false
    let pushed = false
    let unlisten: (() => void) | undefined
    void onUpdateStatus((next) => {
      if (disposed) return
      pushed = true
      setView(next)
    })
      .then((fn) => {
        if (disposed) fn()
        else unlisten = fn
      })
      .catch(() => {})
    // 首次快照：若期间已收到推送，以推送为准，避免旧快照覆盖新状态
    void getUpdateStatus()
      .then((next) => {
        if (!disposed && !pushed && next) setView(next)
      })
      .catch(() => {})
    return () => {
      disposed = true
      unlisten?.()
    }
  }, [])

  if (!readyToInstall(view)) return null

  const applying = pending || view!.phase === 'applying'
  const version = view!.available?.version ?? ''

  async function install() {
    if (applying) return
    setPending(true)
    try {
      const next = await applyUpdate()
      if (next) setView(next)
      if (next?.phase === 'error') onOpenSettings()
    } catch {
      onOpenSettings()
    } finally {
      setPending(false)
    }
  }

  return (
    <button
      type="button"
      data-testid="update-ready-button"
      className="flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md border border-[color:var(--color-primary-light)] bg-[color:var(--color-primary-bg)] text-[color:var(--color-primary-active)] hover:bg-[color:var(--color-primary-light)] transition-colors animate-fade-in disabled:opacity-70 disabled:cursor-wait"
      disabled={applying}
      onClick={() => void install()}
      title={applying ? '正在安装更新，应用即将重启…' : `新版本 ${version} 已下载完成，点击重启并安装`}
    >
      {applying ? <LoaderCircle size={15} className="animate-spin" /> : <CircleArrowUp size={15} />}
      {applying ? '正在安装' : '重启更新'}
    </button>
  )
}
