import { study } from './treeCFR'
import { unpack } from './tree'
self.onmessage = (e) => {
  try {
    const { job, raw } = e.data
    const source = raw !== undefined ? unpack(raw, job) : undefined
    const tree = study(job, source, (step) => self.postMessage({ step }))
    const transfer = new Set<ArrayBuffer>()
    for (const { nodes } of [tree, ...(tree.checkpoints ?? [])])
      for (const m of Object.values(nodes)) {
        transfer.add(m.p.buffer as ArrayBuffer)
        if (m.q) transfer.add(m.q.buffer as ArrayBuffer)
      }
    self.postMessage({ tree }, { transfer: Array.from(transfer) })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
