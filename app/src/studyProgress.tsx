import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { readProgress, saveProgress } from './progressStorage'
import { download } from './storage'
import { academyKey, readAcademy } from './academyEngine'
import { readTraining, trainingKey } from './trainerEngine'

type Status = 'ready' | 'saving' | 'failed' | 'unavailable' | 'conflict'
type Snapshot<T> = { state: T; status: Status; revision: number; unsaved?: boolean; reloadFailed?: boolean }

// One owner per storage key, including routes kept mounted behind another page.
export function createStudyProgress<T>(
  key: string,
  parse: (raw: string | null) => T,
  io = { read: readProgress, save: saveProgress },
) {
  const listeners = new Set<() => void>()
  let base: string | null | undefined
  let current: Snapshot<T> | undefined
  function load(revision: number): Snapshot<T> {
    base = io.read(key)
    return { state: parse(base ?? null), status: base === undefined ? 'unavailable' : 'ready', revision }
  }
  const snapshot = () => (current ??= load(0))
  function warnBeforeClose(event: BeforeUnloadEvent) {
    event.preventDefault()
    event.returnValue = true
  }
  function publish(value: Snapshot<T>) {
    // Continue to guard a failed write even when its route is no longer mounted.
    if (typeof window !== 'undefined' && !!value.unsaved !== !!current?.unsaved) {
      if (value.unsaved) window.addEventListener('beforeunload', warnBeforeClose)
      else window.removeEventListener('beforeunload', warnBeforeClose)
    }
    current = value
    for (const listener of listeners) listener()
  }
  function reload() {
    const previous = snapshot()
    if (previous.status === 'saving') return
    const fresh = load(previous.revision + 1)
    if (fresh.status === 'unavailable' && previous.status === 'conflict')
      publish({ ...previous, reloadFailed: true })
    else publish(fresh)
  }
  function checkExternal(event?: StorageEvent) {
    if (event && event.key !== null && event.key !== key) return
    const previous = snapshot()
    if (previous.status !== 'ready') return
    const value = io.read(key)
    if (base !== value) publish({ ...previous, status: value === undefined ? 'unavailable' : 'conflict' })
  }
  function subscribe(listener: () => void) {
    listeners.add(listener)
    if (listeners.size === 1 && typeof window !== 'undefined') {
      window.addEventListener('storage', checkExternal)
      checkExternal()
    }
    return () => {
      listeners.delete(listener)
      if (!listeners.size && typeof window !== 'undefined') window.removeEventListener('storage', checkExternal)
    }
  }
  async function write(state: T, expected: string | null) {
    const pending = { ...snapshot(), state, status: 'saving' as const, unsaved: true }
    publish(pending)
    try {
      const raw = JSON.stringify(state)
      const result = await io.save(key, expected, raw)
      if (result.status === 'saved') {
        base = raw
        publish({ ...pending, status: 'ready', unsaved: false })
        checkExternal()
      } else publish({ ...pending, status: result.status })
    } catch {
      publish({ ...pending, status: 'failed' })
    }
  }
  function save(expected: T, state: T) {
    const previous = snapshot()
    if (previous.status !== 'ready' || previous.state !== expected || base === undefined) return false
    void write(state, base)
    return true
  }
  // An opt-in edit of the unsaved copy only. Retry still checks the original
  // storage snapshot, even after more answers or a route change.
  function editFailed(expected: T, state: T) {
    const previous = snapshot()
    if (previous.status !== 'failed' || previous.state !== expected) return false
    publish({ ...previous, state })
    return true
  }
  function retry() {
    if (snapshot().status === 'failed' && base !== undefined) void write(snapshot().state, base)
  }
  return { key, snapshot, subscribe, save, editFailed, reload, retry }
}

function Saving() {
  const [delayed, set] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => set(true), 350)
    return () => window.clearTimeout(timer)
  }, [])
  return delayed ? <div className="toast" role="status">正在保存练习进度…</div> : null
}

export function useStudyProgress<T>(store: ReturnType<typeof createStudyProgress<T>>, label = 'EV 实战') {
  const { state, status, revision, unsaved, reloadFailed } = useSyncExternalStore(
    store.subscribe, store.snapshot, store.snapshot,
  )
  const alert = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = alert.current
    if (!el || el.closest('[hidden]')) return
    el.focus()
    el.scrollIntoView?.({ block: 'nearest' })
  }, [status, reloadFailed])
  const error = status !== 'ready' && status !== 'saving'
  const notice = status === 'saving' ? <Saving /> : error ? (
    <div ref={alert} className="card stack" role="alert" tabIndex={-1}>
      <b>{label}</b>
      {status === 'unavailable' ? (
        <>
          无法读取本机进度。请检查浏览器的存储权限，重新读取后再练习。
          <button className="secondary" onClick={store.reload}>重新读取进度</button>
        </>
      ) : status === 'failed' ? (
        <>
          进度尚未保存。请检查存储空间和权限，离开前重试或导出。
          <button className="secondary" onClick={store.retry}>重试保存</button>
        </>
      ) : (
        <>
          另一窗口更改了练习进度。当前页面已暂停写入。{unsaved && '可先导出本页进度。'}
          {reloadFailed && <b>读取失败，请检查存储权限后重试。</b>}
          <button
            className="secondary"
            onClick={() => {
              if (!unsaved || window.confirm('载入最新进度将放弃本页未保存的更改，继续吗？')) store.reload()
            }}
          >
            载入最新进度
          </button>
        </>
      )}
      {unsaved && (
        <button
          className="link"
          onClick={() => download(store.key.replaceAll(':', '-') + '.json', JSON.stringify(state), 'application/json')}
        >
          导出未保存进度
        </button>
      )}
    </div>
  ) : null
  return { state, status, save: (next: T) => store.save(state, next), notice, blocked: status !== 'ready', error, revision }
}

export const academyProgress = createStudyProgress(academyKey, readAcademy)
export const trainerProgress = createStudyProgress(trainingKey, readTraining)
