// null is a new profile. An inaccessible store must never be treated as empty.
export function readProgress(key: string): string | null | undefined {
  try {
    return localStorage.getItem(key)
  } catch {
    return undefined
  }
}

type Result = { status: 'saved' } | { status: 'conflict'; current: string | null } | { status: 'failed' }

// Older browsers serialize readwrite transactions on the same object store.
// The first request runs only once this tab has the lock. No records are stored
// here, and neither this transaction nor a failed write touches the ledger.
function withDatabaseLock(key: string, write: () => Result): Promise<Result> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('pocket-progress-locks', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('locks')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('locks', 'readwrite')
        tx.onabort = () => reject(tx.error)
        tx.objectStore('locks').get(key).onsuccess = () => resolve(write())
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function saveProgress(key: string, expected: string | null, next: string): Promise<Result> {
  // Keep the original serialized snapshot, including any legacy fields, as the
  // version token. Storage events alone may arrive after a competing write.
  function write(): Result {
    const current = readProgress(key)
    if (current === undefined) return { status: 'failed' }
    if (current !== expected) return { status: 'conflict', current }
    try {
      localStorage.setItem(key, next)
      return { status: 'saved' }
    } catch {
      return { status: 'failed' }
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.locks) return await navigator.locks.request(key, write)
    return await withDatabaseLock(key, write)
  } catch {
    return { status: 'failed' }
  }
}
