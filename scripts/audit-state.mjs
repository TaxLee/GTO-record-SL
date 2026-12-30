// v1.7 diagnostics only. Run from app/ with node --import tsx ../scripts/audit-state.mjs.
// No real browser storage, user files or network. A reproduced flaw is reported, never a release criterion.
import { createRequire } from 'node:module'
import { loadDB, persist, readBackup, validate } from '../app/src/storage.ts'
import { loadDB as loadB, persist as writeB } from '../app/src/storage.ts?tab=B'
import { graded, reference, deepGames, summarize, restore } from '../app/src/evPractice.ts'
import { audit, score, validMatch } from '../app/src/evLogic.ts'

const { IDBFactory } = createRequire(new URL('../app/handoff/qa/package.json', import.meta.url))('fake-indexeddb')
globalThis.indexedDB = new IDBFactory()
function snapshot(version, ...ids) {
  const sessions = ids.map(id => ({
    id, date: '2024-02-02', created: 10, title: id, note: '', quick: 100, hands: [],
    rule: { id: 'my', name: 'test', rate: 100, cap: 0 },
  }))
  return { version, data: validate({ sessions, templates: [] }) }
}
const [a, b] = await Promise.all([loadDB(), loadB()])
await persist(snapshot(a.version + 1, 'A'))
const results = await Promise.allSettled([
  writeB(snapshot(b.version + 1, 'B')),
  writeB(snapshot(b.version + 2, 'B', 'B2')),
])
const stored = await loadDB()
console.log('同版本读取，A 先落盘，B 连续提交', results.map(x => x.status), '最终记录', stored.data.sessions.map(s => s.id))
const { data } = snapshot(0, 'oversized')
Object.assign(data.sessions[0].rule, { cap: 12000, sb: 5000, bb: 12500 })
for (const version of [2, 3]) {
  let accepted = false
  try { readBackup(JSON.stringify({ format: 'pocket-log', version, data })); accepted = true } catch {}
  console.log('封顶局大盲超过上限仍可导入', version, accepted)
}

const attempts = graded.map(({ id }) => ({ id, choice: 0 }))
const retained = restore(JSON.stringify({ log: attempts }))
console.log('每题各作答一次，保留去重数', summarize(retained.log, retained.review).distinct, '/', graded.length)
const allFree = graded.filter(ex => ex.spot.actions.every((_, i) => score(ex, i)?.points === 100))
console.log('所有行动均在满分容差内', allFree.length, '其中 1.7', allFree.filter(ex => deepGames.includes(ex.game)).length)
const ex = graded.find(ex => ex.game.id === 'T100')
const altered = structuredClone(ex)
altered.game.wip[0] *= 0.5
console.log('仅在副本减半一个条件权重', validMatch(altered.game), audit(altered).level)
try {
  console.log('空备选证据的审查结果', audit({ ...ex, spot: { ...ex.spot, alt: {} } }).level)
} catch (error) {
  console.log('空备选证据触发异常', error.name)
}
const log = [...attempts.slice(-500), ...[...reference, ...reference, ...reference.slice(0, 100)].map(({ id }) => ({ id, choice: 0 }))]
summarize(log)
const times = Array.from({ length: 20 }, () => {
  const start = performance.now()
  summarize(log)
  return performance.now() - start
}).sort((a, b) => a - b)
console.log('1000 条合成作答的单次汇总，热路径 20 次中位耗时', times[9].toFixed(1), 'ms，p95', times[18].toFixed(1), 'ms')
