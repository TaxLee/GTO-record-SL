import { validateTimeline } from './replay'
import { blindsOf, convert, decimal, exceedsBlindCap, validStakes } from './stakes'
import { balance, checkHand, invested, result, validChips } from './logic'
import { presets, type Hand, type Data, type Rule, type Session } from './model'

const str = (v: unknown) => typeof v === 'string'
const id = (v: string) => str(v) && /^[a-zA-Z0-9:_.-]{1,120}$/.test(v)
const opt = (v: unknown) => v === undefined || str(v)
const num = (v: number) => Number.isSafeInteger(v) && v >= 0
function list<T extends { id: string }>(a: T[], check: (v: T) => boolean) {
  return (
    Array.isArray(a) &&
    new Set(a.map((x) => x.id)).size === a.length &&
    a.every((x) => id(x.id) && check(x))
  )
}
function rule(r: Rule) {
  return (
    id(r.id) &&
    str(r.name) &&
    validStakes(r) &&
    [0, 12000, null].includes(r.cap) &&
    opt(r.blinds) &&
    (r.players === undefined || (Array.isArray(r.players) && r.players.every(str))) &&
    [r.buy, r.add, r.used].every((x) => x === undefined || validChips(x))
  )
}
export function dateOK(date: string) {
  return (
    str(date) &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  )
}
function session(s: Session) {
  if (
    !dateOK(s.date) ||
    !num(s.created) ||
    !str(s.title) ||
    !str(s.note) ||
    !rule(s.rule) ||
    !opt(s.me) ||
    (s.closed !== undefined && typeof s.closed !== 'boolean') ||
    [s.count, s.minutes].some((v) => v !== undefined && !num(v))
  )
    return false
  if (s.quick !== undefined && !Number.isSafeInteger(s.quick)) return false
  if (
    s.chips !== undefined &&
    (!s.rule.rate ||
      !validChips(Math.abs(s.chips)) ||
      !Number.isSafeInteger(convert(s.chips, s.rule)) ||
      (s.quick !== undefined && s.quick !== convert(s.chips, s.rule)))
  )
    return false
  if (s.players === undefined) {
    if (s.closed || (s.quick === undefined && s.chips === undefined)) return false
  } else {
    if (
      !s.rule.rate ||
      !list(
        s.players,
        (p) =>
          str(p.name) &&
          (p.out === null || validChips(p.out)) &&
          (p.outAt === undefined || num(p.outAt)) &&
          list(p.buys, (b) => num(b.at) && validChips(b.chips)),
      )
    )
      return false
    if (
      !validChips(s.players.reduce((t, p) => t + invested(p), 0)) ||
      !validChips(s.players.reduce((t, p) => t + (p.out || 0), 0))
    )
      return false
    if (
      s.players.some(
        (p) =>
          !Number.isSafeInteger(convert(invested(p), s.rule)) ||
          (p.out !== null && !Number.isSafeInteger(convert(p.out, s.rule))),
      )
    )
      return false
    if ((s.closed && !balance(s).ok) || (s.me && !s.players.some((p) => p.id === s.me))) return false
  }
  return list(s.hands, (h) => !h.study && validHand(h, s.rule))
}
function validHand(h: Hand, rules: Rule) {
  return (
    str(h.board) &&
    str(h.note) &&
    Array.isArray(h.rows) &&
    h.rows.every(
      (r) =>
        str(r.name) &&
        str(r.pos) &&
        str(r.cards) &&
        Array.isArray(r.streets) &&
        r.streets.length === 4 &&
        !checkHand(r.streets, rules.cap).error,
    ) &&
    !validateTimeline(h, rules)
  )
}
export function validate(data: Data) {
  if (
    !list(
      data.templates,
      (r) => rule(r) && !!r.rate && r.cap !== null && !presets.some((p) => p.id === r.id),
    ) ||
    !list(data.sessions, session) ||
    (data.studies !== undefined &&
      !list(data.studies, (h) => {
        if (!h.study || ![0, 12000].includes(h.study.cap) || !num(h.study.sb) || !num(h.study.bb))
          return false
        const rules = {
          id: 'study',
          name: '独立复盘',
          rate: null,
          sb: h.study.sb,
          bb: h.study.bb,
          cap: h.study.cap,
        }
        return !exceedsBlindCap(rules) && rule(rules) && validHand(h, rules)
      }))
  )
    throw Error('请核对记录、模板和数值范围')
  if (!Number.isSafeInteger(data.sessions.reduce((a, s) => a + Math.abs(result(s) ?? 0), 0)))
    throw Error('金额合计过大')
  return data
}
// Preserve historical snapshots exactly. New rule entries are checked by resolveStakes.
export function cappedBlindWarnings(data: Data) {
  return data.sessions.filter(s => exceedsBlindCap(s.rule)).length +
    data.templates.filter(exceedsBlindCap).length
}
export function backupJSON(data: Data) {
  return JSON.stringify({ format: 'pocket-log', version: 3, data })
}
export function readBackup(raw: string): Data {
  const d = JSON.parse(raw)
  if (d?.format !== 'pocket-log' || ![1, 2, 3].includes(d.version)) throw Error('无法识别此备份版本')
  if (d.version === 1) {
    const oldRules: Rule[] = [...d.data.templates, ...d.data.sessions.map((s: Session) => s.rule)]
    if (
      oldRules.some(
        (r) =>
          ![null, 50, 100].includes(r.rate) ||
          r.lot !== undefined ||
          r.sb !== undefined ||
          r.bb !== undefined,
      )
    )
      throw Error('旧版备份的牌局规则不符')
  }
  return validate(d.data)
}
function canonical(v: unknown) {
  return JSON.stringify(v, (_, value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((k) => [k, value[k]]),
      )
    }
    return value
  })
}
export function mergeData(local: Data, source: Data, replace: boolean) {
  let conflicts = 0,
    added = 0
  function merge<T extends { id: string }>(a: T[], b: T[]) {
    const m = new Map(a.map((s) => [s.id, s]))
    for (const row of b) {
      if (!m.has(row.id)) added++
      else {
        if (canonical(m.get(row.id)) === canonical(row)) continue
        conflicts++
        if (!replace) continue
      }
      m.set(row.id, row)
    }
    return [...m.values()]
  }
  const data = {
    sessions: merge(local.sessions, source.sessions),
    templates: merge(local.templates, source.templates),
    ...(local.studies || source.studies
      ? { studies: merge(local.studies ?? [], source.studies ?? []) }
      : {}),
  }
  return { data, conflicts, added }
}
export function csv(data: Data) {
  const quote = (s: string) => '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  const rows = data.sessions.flatMap((s) => {
    const v = result(s)
    const pair = blindsOf(s.rule)
    return v === null
      ? []
      : [
          [
            s.date,
            quote(s.title),
            quote(s.rule.name),
            s.rule.rate ? s.rule.rate / (s.rule.lot ?? 1) / 100 : '',
            s.rule.cap ?? '',
            decimal(v),
            s.minutes ?? '',
            quote(s.note),
            pair?.[0] ?? '',
            pair?.[1] ?? '',
            s.rule.rate ? (s.rule.lot ?? 1) : '',
            s.rule.rate ? decimal(s.rule.rate) : '',
            quote(s.rule.blinds || ''),
          ].join(','),
        ]
  })
  return (
    '\uFEFF日期,局名,模板,每分元,上限分(0代表无上限),个人净盈亏元,时长分钟,备注,小盲筹码分,大盲筹码分,比例筹码分,比例现金元,原盲注\r\n' +
    rows.join('\r\n')
  )
}
export function download(name: string, text: string, type: string) {
  const u = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = u
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(u), 60000)
}

type Snapshot = { version: number; data: Data }

// An aborted write invalidates every snapshot derived from it. Only a fresh read
// may start a new chain, even if a different window advances the stored version.
export function ledgerWriter(version: number, write: (s: Snapshot) => Promise<void>) {
  let tail = Promise.resolve()
  return (next: Snapshot) => {
    tail = tail.then(async () => {
      if (next.version !== version + 1) throw Error('账本版本已改变，请重新打开。')
      await write(next)
      version = next.version
    })
    return tail
  }
}
let writer: ReturnType<typeof ledgerWriter>
export function loadDB() {
  return new Promise<Snapshot>((resolve, reject) => {
    const req = indexedDB.open('pocket-log', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('ledger')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => db.close()
      const get = db.transaction('ledger').objectStore('ledger').get('main')
      get.onsuccess = () => {
        const initial = get.result ?? { version: 0, data: { sessions: [], templates: [] } }
        writer = ledgerWriter(initial.version, next => writeSnapshot(db, next))
        resolve(initial)
      }
      get.onerror = () => reject(get.error)
    }
  })
}
// Compare versions inside the same transaction, so another open tab can't silently overwrite the ledger.
export function persist(next: Snapshot) {
  return writer(next)
}
function writeSnapshot(db: IDBDatabase, next: Snapshot) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('ledger', 'readwrite'),
      store = tx.objectStore('ledger')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(new Error('保存失败，可能另一窗口已修改账本，或存储空间不足。'))
    const prev = store.get('main')
    prev.onsuccess = () => {
      if ((prev.result?.version ?? 0) !== next.version - 1) return tx.abort()
      try {
        store.put(next, 'main')
      } catch {
        // Synchronous write errors must also prevent the transaction from committing.
        tx.abort()
      }
    }
  })
}
