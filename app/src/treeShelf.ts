import type { Job, Tree } from './tree'
export type Saved = { name: string; job: Job; source: string; at: number }
export function pack(tree: Tree) {
  const nodes: Record<string, unknown[]> = {}
  for (const [key, m] of Object.entries(tree.nodes)) {
    const size = m.actions.length,
      bytes: string[] = []
    let block = ''
    for (let i = 0; i < m.p.length; i += size) {
      let cdf = 0
      for (let j = 0; j < size - 1; j++) {
        cdf += m.p[i + j]
        const v = Math.min(65535, Math.round(cdf * 65535))
        block += String.fromCharCode(v & 255, v >>> 8)
      }
      if (block.length >= 4096) {
        bytes.push(block)
        block = ''
      }
    }
    nodes[key] = [m.seat, m.actions, m.depth, btoa(bytes.join('') + block)]
  }
  return { format: 'pocket.tree.1', request: tree.request, reportedGap: tree.reportedGap, nodes }
}
// Deliberately independent from ledger transactions and account backups.
function shelf<T>(write: boolean, action: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('pocket-studies-v13', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('profiles')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('profiles', write ? 'readwrite' : 'readonly')
      const req = action(tx.objectStore('profiles'))
      tx.oncomplete = () => {
        db.close()
        resolve(req.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}
export const saved = () =>
  shelf(false, (s) => s.getAllKeys()).then((a) =>
    a.map((k) => JSON.parse(String(k)) as Saved).sort((x, y) => y.at - x.at),
  )
export const loadSaved = (x: Saved) => shelf(false, (s) => s.get(JSON.stringify(x)))
export const forget = (x: Saved) => shelf(true, (s) => s.delete(JSON.stringify(x)))
export const keep = (x: Saved, tree: Tree) => shelf(true, (s) => s.add(pack(tree), JSON.stringify(x)))
