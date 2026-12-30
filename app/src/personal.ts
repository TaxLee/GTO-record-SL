import { balance, net, validChips } from './logic'
import type { Session } from './model'
import { blindsOf } from './stakes'

type BBEntry = {
  session: Session
  blind: string
  value: number
  source: '整桌' | '筹码' | '现金换算'
}
type Omission = { session: Session; reason: '缺少明确盲注' | '缺少兑换比例' | '个人结果未确认' }
type Snapshot = BBEntry | Omission

// Always use this session's original units. Reversing the rounded CNY
// result would distort any rate such as 3 chips per yuan.
export function snapshotBB(session: Session): Snapshot {
  const pair = blindsOf(session.rule)
  if (!pair) return { session, reason: '缺少明确盲注' }
  const [sb, bb] = pair
  const entry = (chips: number, source: BBEntry['source']): BBEntry => ({
    session,
    blind: sb + '/' + bb,
    value: chips / bb,
    source,
  })
  const mine = session.players?.find((p) => p.id === session.me)
  if (session.closed && mine && balance(session).ok) {
    const chips = net(mine)
    if (chips !== null) return entry(chips, '整桌')
  }
  // A pending table may retain a previously saved personal observation.
  if (session.chips !== undefined && validChips(Math.abs(session.chips)))
    return entry(session.chips, '筹码')
  if (session.quick === undefined || !Number.isSafeInteger(session.quick))
    return { session, reason: '个人结果未确认' }
  const { rate, lot = 1 } = session.rule
  if (!rate || rate <= 0 || !Number.isSafeInteger(rate) || lot <= 0 || !Number.isSafeInteger(lot))
    return { session, reason: '缺少兑换比例' }
  return entry((session.quick / rate) * lot, '现金换算')
}

export function describeBB(entries: BBEntry[]) {
  let count = 0,
    total = 0,
    mean = 0,
    squares = 0,
    correction = 0
  for (const { value } of entries) {
    // Compensate the sum. Estimate spread with Welford's recurrence.
    const y = value - correction
    const t = total + y
    correction = t - total - y
    total = t
    const d = value - mean
    mean += d / ++count
    squares += d * (value - mean)
  }
  return {
    count,
    total,
    mean: count ? total / count : null,
    sd: count > 1 ? Math.sqrt(Math.max(0, squares) / (count - 1)) : null,
  }
}

export function personalStats(rows: Session[]) {
  const ids = new Set<string>(),
    entries: BBEntry[] = [],
    excluded: Omission[] = []
  for (const row of rows) {
    if (ids.has(row.id)) continue
    ids.add(row.id)
    const item = snapshotBB(row)
    if ('reason' in item) excluded.push(item)
    else entries.push(item)
  }
  entries.sort((a, b) => a.session.date.localeCompare(b.session.date))
  const groups = new Map<string, BBEntry[]>()
  for (const item of entries) {
    const label = item.blind
    const group = groups.get(label) ?? []
    group.push(item)
    groups.set(label, group)
  }
  // The creation time is not the actual starting time. Include every game
  // tied on the cutoff date rather than invent a same-day sequence.
  let start = Math.max(0, entries.length - 5)
  while (start > 0 && entries[start].session.date === entries[start - 1].session.date) start--
  const recent = entries.slice(start)
  const days = new Map<string, BBEntry[]>()
  for (const item of recent) {
    const key = item.session.date
    const day = days.get(key) ?? []
    day.push(item)
    days.set(key, day)
  }
  return {
    ...describeBB(entries),
    eligible: ids.size,
    excluded,
    groups: [...groups]
      .map(([blind, items]) => ({ blind, ...describeBB(items), items }))
      .sort((a, b) => b.count - a.count || a.blind.localeCompare(b.blind, 'zh-CN', { numeric: true })),
    recent: {
      ...describeBB(recent),
      days: [...days].map(([date, items]) => ({ date, ...describeBB(items) })),
    },
  }
}
