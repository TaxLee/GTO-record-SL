import { createContext, useContext, useEffect, useRef, useState } from 'react'

// The router keeps hidden forms mounted. Only ask about pages that will
// actually be unmounted, collecting all affected edits in a single prompt.
export const DraftPage = createContext('')
type DiscardCheck = { leaving: Set<string>; edits: Set<string> }
export function confirmDiscard(leaving: Set<string>, question = '') {
  const detail: DiscardCheck = { leaving, edits: new Set() }
  window.dispatchEvent(new CustomEvent('pocket:discard-check', { detail }))
  const edits = [...detail.edits].join('和')
  const message = edits ? question + '离开将丢失仅保留在本页的' + edits + '，确定继续？' : question
  return !message || window.confirm(message)
}

export function useDiscardGuard(label: string, active: boolean, atRisk?: () => boolean) {
  const page = useContext(DraftPage)
  useEffect(() => {
    if (!active) return
    const check = (e: Event) => {
      const { leaving, edits } = (e as CustomEvent<DiscardCheck>).detail
      if (leaving.has(page) && (!atRisk || atRisk())) edits.add(label)
    }
    const warn = (e: BeforeUnloadEvent) => {
      if (atRisk && !atRisk()) return
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('pocket:discard-check', check)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('pocket:discard-check', check)
      window.removeEventListener('beforeunload', warn)
    }
  }, [active, atRisk, label, page])
}

let tabId: string | undefined

// Deleting a session must not discard an edit being made in another window.
export function clearOwnDrafts(id: string) {
  if (!tabId) return
  for (const type of ['quick', 'setup', 'table', 'hand']) {
    const key = 'pocket:v1:' + type + ':' + id
    try {
      const raw = localStorage.getItem(key)
      if (raw && JSON.parse(raw).draftOwner === tabId) localStorage.removeItem(key)
    } catch {
      // Ledger deletion already committed. Draft storage may be unavailable.
    }
  }
}

// Keep the v1 draft keys and fields readable by older clients. A revision is
// needed only for edits tied to saved records, not for a new quick entry.
export function useDraft<T>(
  suffix: string,
  initial: () => T,
  revision?: number,
  restore?: (saved: T) => T,
) {
  const key = 'pocket:v1:' + suffix
  const lastRaw = useRef<string | null>(null)
  const edit = useRef<'clean' | 'stored' | 'memory'>('clean')
  const [state, set] = useState(() => {
    try {
      const raw = localStorage.getItem(key)
      lastRaw.current = raw
      if (raw) {
        const saved = JSON.parse(raw)
        if (saved && typeof saved === 'object') {
          return {
            value: restore ? restore(saved) : saved as T,
            stale: revision !== undefined && saved.ledgerVersion !== revision,
          }
        }
      }
    } catch {
      // The user can keep editing even if storage cannot be read.
    }
    return { value: initial(), stale: false }
  })
  const [warning, warn] = useState('')
  useDiscardGuard('草稿', edit.current !== 'clean', () => {
    if (edit.current !== 'stored') return edit.current === 'memory'
    // A different window may have changed the shared draft since our last keypress.
    try {
      return localStorage.getItem(key) !== lastRaw.current
    } catch {
      return true
    }
  })
  function put(value: T) {
    set({ value, stale: false })
    edit.current = 'memory'
    try {
      const stored = localStorage.getItem(key)
      if (stored !== null && stored !== lastRaw.current) {
        warn('另一窗口已更新草稿。当前输入仅保留在本页，请先核对再保存。')
        return
      }
      tabId ??= crypto.randomUUID()
      const raw = JSON.stringify({ ...value, ledgerVersion: revision, draftOwner: tabId })
      localStorage.setItem(key, raw)
      lastRaw.current = raw
      edit.current = 'stored'
      warn('')
    } catch {
      warn('草稿无法自动保存，请在刷新前保存记录。')
    }
  }
  function clear(next?: T) {
    edit.current = 'clean'
    try {
      // A second tab may already have saved a newer draft under this key.
      if (localStorage.getItem(key) === lastRaw.current) localStorage.removeItem(key)
      lastRaw.current = null
      warn('')
    } catch {
      warn('浏览器无法移除旧草稿，再次打开时请核对。')
    }
    set({ value: next === undefined ? initial() : next, stale: false })
  }
  return {
    value: state.value,
    put,
    clear,
    warning: warning ? <div role="alert" className="neg">{warning}</div> : null,
    conflict: state.stale ? (
      <section className="card stack">
        <div role="alert">账本已更新或草稿来自旧版，请核对后再保存。继续使用草稿可能覆盖最新记录。</div>
        <button className="secondary" onClick={() => set({ ...state, stale: false })}>
          保留草稿，继续核对
        </button>
        <button className="secondary" onClick={() => clear()}>放弃草稿，载入最新记录</button>
      </section>
    ) : null,
  }
}
