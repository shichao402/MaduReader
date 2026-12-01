import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateView } from '../../src/lib/updater'

// 让 updatesSupported() 返回 true：lib/updater.ts 通过 __TAURI_INTERNALS__ 判定桌面环境
const ipc = vi.hoisted(() => ({
  status: null as unknown,
  setChannel: vi.fn(),
  check: vi.fn(),
  listener: null as ((e: { payload: unknown }) => void) | null,
}))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
    if (cmd === 'update_status') return ipc.status
    if (cmd === 'update_set_channel') return ipc.setChannel(args)
    if (cmd === 'update_check') return ipc.check()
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

const { default: UpdateSection } = await import('../../src/components/UpdateSection')

function view(patch: Partial<UpdateView> = {}): UpdateView {
  return {
    enabled: true,
    channel: 'stable',
    currentVersion: '0.1.8+9',
    currentCode: 9,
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

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  ipc.setChannel.mockReset()
  ipc.check.mockReset()
  ipc.listener = null
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
})

describe('UpdateSection 渠道选择', () => {
  it('渲染 stable / dev 两个渠道选项，并按当前渠道选中', async () => {
    ipc.status = view({ channel: 'stable' })
    await act(async () => {
      root.render(createElement(UpdateSection, { open: true, section: '', sectionTitle: '' }))
      await flush()
    })
    const select = container.querySelector('[data-testid="update-channel-select"]') as HTMLSelectElement
    expect(select).toBeTruthy()
    expect(select.value).toBe('stable')
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['stable', 'dev'])
  })

  it('切换到 dev 时调用 update_set_channel，并按新渠道触发检查', async () => {
    ipc.status = view({ channel: 'stable' })
    const switched = view({ channel: 'dev' })
    ipc.setChannel.mockResolvedValue(switched)
    ipc.check.mockResolvedValue(view({ channel: 'dev', phase: 'up-to-date' }))
    await act(async () => {
      root.render(createElement(UpdateSection, { open: true, section: '', sectionTitle: '' }))
      await flush()
    })
    const select = container.querySelector('[data-testid="update-channel-select"]') as HTMLSelectElement
    await act(async () => {
      select.value = 'dev'
      select.dispatchEvent(new Event('change', { bubbles: true }))
      await flush()
    })
    expect(ipc.setChannel).toHaveBeenCalledWith({ channel: 'dev' })
    expect(ipc.check).toHaveBeenCalled()
    expect((container.querySelector('[data-testid="update-channel-select"]') as HTMLSelectElement).value).toBe('dev')
  })

  it('本地构建（channel=local）默认回落到 stable 展示', async () => {
    ipc.status = view({ channel: 'local', enabled: false })
    await act(async () => {
      root.render(createElement(UpdateSection, { open: true, section: '', sectionTitle: '' }))
      await flush()
    })
    const select = container.querySelector('[data-testid="update-channel-select"]') as HTMLSelectElement
    expect(select.value).toBe('stable')
  })
})
