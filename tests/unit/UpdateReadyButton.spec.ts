import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateView } from '../../src/lib/updater'

const ipc = vi.hoisted(() => ({
  status: null as unknown,
  apply: vi.fn(),
  listener: null as ((e: { payload: unknown }) => void) | null,
}))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (cmd: string) => {
    if (cmd === 'update_status') return ipc.status
    if (cmd === 'update_apply') return ipc.apply()
    throw new Error(`unexpected ${cmd}`)
  }),
}))

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (_event: string, cb: (e: { payload: unknown }) => void) => {
    ipc.listener = cb
    return () => {
      ipc.listener = null
    }
  }),
}))

const { default: UpdateReadyButton } = await import('../../src/components/UpdateReadyButton')
const { readyToInstall } = await import('../../src/lib/updater')

const offer = {
  planId: 'p',
  version: '0.1.8+9',
  code: 9,
  mandatory: false,
  releaseNotes: '',
  releaseNotesUrl: '',
}

function view(patch: Partial<UpdateView>): UpdateView {
  return {
    enabled: true,
    channel: 'stable',
    currentVersion: '0.1.7+8',
    currentCode: 8,
    phase: 'idle',
    message: null,
    available: null,
    progress: null,
    manualUrl: null,
    checkedAt: null,
    ...patch,
  }
}

async function flush() {
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve() })
}

function button(): HTMLButtonElement | null {
  return document.querySelector('[data-testid="update-ready-button"]')
}

let container: HTMLDivElement
let root: Root
let onOpenSettings: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  ipc.status = view({ phase: 'idle' })
  ipc.apply.mockReset()
  ipc.listener = null
  onOpenSettings = vi.fn()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function mount() {
  await act(async () => {
    root.render(createElement(UpdateReadyButton, { onOpenSettings }))
  })
  await flush()
}

function push(next: UpdateView) {
  act(() => ipc.listener?.({ payload: next }))
}

describe('readyToInstall', () => {
  it('只在已下载/安装中且有更新计划时为真', () => {
    expect(readyToInstall(null)).toBe(false)
    expect(readyToInstall(view({ phase: 'available', available: offer }))).toBe(false)
    expect(readyToInstall(view({ phase: 'downloading', available: offer }))).toBe(false)
    expect(readyToInstall(view({ phase: 'downloaded', available: null }))).toBe(false)
    expect(readyToInstall(view({ phase: 'downloaded', available: offer, enabled: false }))).toBe(false)
    expect(readyToInstall(view({ phase: 'error', available: offer }))).toBe(false)
    expect(readyToInstall(view({ phase: 'downloaded', available: offer }))).toBe(true)
    expect(readyToInstall(view({ phase: 'applying', available: offer }))).toBe(true)
  })
})

describe('UpdateReadyButton', () => {
  it('未下载完成时不显示，后台下载完成推送后出现', async () => {
    await mount()
    expect(button()).toBeNull()
    push(view({ phase: 'downloading', available: offer }))
    expect(button()).toBeNull()
    push(view({ phase: 'downloaded', available: offer }))
    expect(button()?.textContent).toBe('重启更新')
    expect(button()?.title).toContain('0.1.8+9')
  })

  it('启动时已下载完成也直接显示', async () => {
    ipc.status = view({ phase: 'downloaded', available: offer })
    await mount()
    expect(button()?.textContent).toBe('重启更新')
  })

  it('点击触发安装，安装中禁用防重复点击', async () => {
    ipc.status = view({ phase: 'downloaded', available: offer })
    let resolveApply!: (v: UpdateView) => void
    ipc.apply.mockImplementation(() => new Promise<UpdateView>((r) => { resolveApply = r }))
    await mount()
    await act(async () => { button()!.click() })
    expect(ipc.apply).toHaveBeenCalledTimes(1)
    expect(button()?.disabled).toBe(true)
    expect(button()?.textContent).toBe('正在安装')
    await act(async () => { button()!.click() })
    expect(ipc.apply).toHaveBeenCalledTimes(1)
    await act(async () => { resolveApply(view({ phase: 'applying', available: offer, message: '正在退出并安装更新' })) })
    await flush()
    expect(button()?.textContent).toBe('正在安装')
    expect(onOpenSettings).not.toHaveBeenCalled()
  })

  it('安装失败时隐藏入口并打开设置页展示原因', async () => {
    ipc.status = view({ phase: 'downloaded', available: offer })
    ipc.apply.mockResolvedValue(view({ phase: 'error', available: offer, message: '安装目录中的文件正被占用' }))
    await mount()
    await act(async () => { button()!.click() })
    await flush()
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
    expect(button()).toBeNull()
  })

  it('调用异常时同样打开设置页', async () => {
    ipc.status = view({ phase: 'downloaded', available: offer })
    ipc.apply.mockRejectedValue(new Error('ipc down'))
    await mount()
    await act(async () => { button()!.click() })
    await flush()
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('迟到的首次快照不覆盖已收到的推送', async () => {
    let resolveStatus!: (v: UpdateView) => void
    ipc.status = new Promise<UpdateView>((r) => { resolveStatus = r })
    await mount()
    push(view({ phase: 'downloaded', available: offer }))
    expect(button()).not.toBeNull()
    await act(async () => { resolveStatus(view({ phase: 'idle' })) })
    await flush()
    expect(button()).not.toBeNull()
  })

  it('卸载后取消订阅', async () => {
    await mount()
    expect(ipc.listener).not.toBeNull()
    act(() => root.unmount())
    expect(ipc.listener).toBeNull()
    root = createRoot(container)
  })
})
