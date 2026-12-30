import { convert, maxChips } from './stakes'
import type { Player, Rule, Session } from './model'

// All monetary results are in integer CNY cents before division for display.
export function validChips(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0 && n <= maxChips
}

function add(a: number, b: number) {
  const sum = a + b
  if (!Number.isSafeInteger(sum)) throw new RangeError('合计超出安全整数范围')
  return sum
}

export function invested(p: Player): number {
  let total = 0
  for (const purchase of p.buys) {
    if (!validChips(purchase.chips) || !validChips(total + purchase.chips)) {
      throw new RangeError('买入或累计买入须为有效的非负整数筹码分')
    }
    total += purchase.chips
  }
  return total
}

export function net(p: Player): number | null {
  if (!p.buys.length || p.out == null || !validChips(p.out)) return null
  return p.out - invested(p)
}

export function balance(s: Session): { diff: number; missing: string[]; ok: boolean } {
  const players = s.players ?? []
  const missing: string[] = []
  const ids = new Set<string>()
  let buys = 0
  let outs = 0
  for (const p of players) {
    const { out } = p
    const outKnown = out !== null && validChips(out)
    if (!outKnown || !p.buys.length || !p.id || ids.has(p.id)) missing.push(p.name)
    ids.add(p.id)
    buys = add(buys, invested(p))
    if (outKnown) outs = add(outs, out)
  }
  // With missing values, diff is only a subtotal. Never settle it.
  const diff = outs - buys
  const ok = players.length > 0 && !missing.length && diff === 0 && validChips(buys)
  return { diff, missing, ok }
}

function evaluate(s: Session) {
  const table = s.players !== undefined
  const rate = s.rule.rate
  const me = s.players?.find((p) => p.id === s.me)
  if (s.closed && me && rate && balance(s).ok) {
    const chips = net(me)
    if (chips !== null) return { value: convert(chips, s.rule), pending: false }
  }
  // A partially filled table never erases the personal entry it came from.
  // An amount entered directly in CNY is authoritative, even after a rule edit.
  if (s.quick != null && Number.isSafeInteger(s.quick)) return { value: s.quick, pending: table }
  if (rate && s.chips != null && validChips(Math.abs(s.chips))) {
    return { value: convert(s.chips, s.rule), pending: table }
  }
  return { value: null, pending: true }
}

export function result(s: Session): number | null {
  return evaluate(s).value
}

const streetNames = ['翻牌前', '翻牌', '转牌', '河牌']

export function checkHand(streets: (number | null)[], cap: Rule['cap'], index?: number) {
  const limit = cap === 12000 ? cap : null
  let sum = 0
  let filled = 0
  let error = streets.length > 4 ? '每手只能记录四条街' : ''
  let last = 0
  for (let i = 0; i < Math.min(streets.length, 4); i++) {
    const n = streets[i]
    if (n == null) continue
    if (!validChips(n) || !validChips(sum + n)) {
      error ||= streetNames[i] + '请填写有效的非负整数筹码分'
      continue
    }
    sum += n
    filled++
    if (n > 0) last = i
  }
  if (!error && limit !== null && sum > limit) {
    const i = index != null && index >= 0 && index < 4 ? index : last
    const excess = sum - limit
    const allowed = (streets[i] ?? 0) - excess
    error =
      allowed >= 0
        ? streetNames[i] + '最多可填 ' + allowed + ' 分，请减少 ' + excess + ' 分'
        : '四街合计超出上限 ' + excess + ' 分，请调整其他街的投入'
  }
  return {
    sum,
    remaining: limit === null ? null : Math.max(0, limit - sum),
    complete: filled === 4 && streets.length === 4,
    error,
  }
}

type Entry = { session: Session; value: number }
type Day = { date: string; total: number; cumulative: number; sessions: Session[] }
type Month = { month: string; total: number; sessions: Session[] }

// Same-day sessions have no reliable order. A tie is harmless if all its
// amounts are the same, or if it lies entirely within a single ten-game group.
function compareTens(entries: Entry[]) {
  const n = entries.length
  if (n < 20) return null
  for (const i of [n - 20, n - 10]) {
    const { session, value } = entries[i]
    if (
      i &&
      entries[i - 1].session.date === session.date &&
      entries.some((e) => e.session.date === session.date && e.value !== value)
    ) {
      return 'ambiguous' as const
    }
  }
  const total = (start: number) => entries.slice(start, start + 10).reduce((s, e) => add(s, e.value), 0)
  return { recent: total(n - 10), previous: total(n - 20) }
}

// Supply already filtered sessions so each chart, group and selected range
// uses its own zero baseline. The caller resolves backup conflicts by ID.
export function stats(sessions: Session[]) {
  const seen = new Set<string>()
  const entries: Entry[] = []
  const pending: Session[] = []
  for (const session of sessions) {
    if (seen.has(session.id)) continue
    seen.add(session.id)
    const { value, pending: needsReview } = evaluate(session)
    if (needsReview) pending.push(session)
    if (value !== null) entries.push({ session, value })
  }
  entries.sort((a, b) => a.session.date.localeCompare(b.session.date))
  const days: Day[] = []
  const months: Month[] = []
  let wins = 0,
    losses = 0
  let timedCount = 0,
    timedAmount = 0,
    minutes = 0
  for (const { session, value } of entries) {
    const { date } = session
    const month = date.slice(0, 7)
    if (days.at(-1)?.date !== date) days.push({ date, total: 0, cumulative: 0, sessions: [] })
    if (months.at(-1)?.month !== month) months.push({ month, total: 0, sessions: [] })
    for (const group of [days.at(-1)!, months.at(-1)!]) {
      group.total = add(group.total, value)
      group.sessions.push(session)
    }
    if (value > 0) wins++
    if (value < 0) losses++
    const duration = session.minutes
    if (duration != null && Number.isFinite(duration) && duration > 0) {
      timedCount++
      timedAmount = add(timedAmount, value)
      minutes += duration
    }
  }
  let total = 0,
    peak = 0,
    maxDrawdown = 0
  for (const day of days) {
    total = add(total, day.total)
    day.cumulative = total
    peak = Math.max(peak, total)
    maxDrawdown = Math.max(maxDrawdown, add(peak, -total))
  }
  const amounts = entries.map((e) => e.value).sort((a, b) => a - b)
  const count = amounts.length
  const middle = Math.floor(count / 2)
  const median =
    count === 0 ? 0 : count % 2 ? amounts[middle] : amounts[middle - 1] / 2 + amounts[middle] / 2
  return {
    count,
    total,
    wins,
    losses,
    ties: count - wins - losses,
    winRate: count ? wins / count : 0,
    mean: count ? total / count : 0,
    median,
    maxDrawdown,
    days,
    months,
    timedCount,
    minutes,
    hourly: minutes ? timedAmount / (minutes / 60) : null,
    entries,
    pending,
    withoutBest: count > 1 && wins ? add(total, -amounts[count - 1]) : null,
    withoutWorst: count > 1 && losses ? add(total, -amounts[0]) : null,
    comparison: compareTens(entries),
  }
}
