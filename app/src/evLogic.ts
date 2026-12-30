import { parseScenario, positionRanges, comboWeight } from './preflop15.ts'
import { deck } from './cards'
import { matchesEvidence, matchesRelease, two } from './evInputs'
export type Snapshot = { p: number[]; q: number[]; reach: number }
export type RootInfo = { ip: number; nash: number }
export type Line16 = {
  id: string
  seat: string
  actions: string[]
  history: string[]
  probClosed: number
  probOpen: number
  fClosed: number[]
  fOpen: number[]
  meanTV: number
  EVclosed: number[]
  EVopen: number[]
}
export type Difference16 = {
  ipClosed: number
  ipOpen: number
  delta: number
  lowerDelta: number
  upperDelta: number
  nodes: Line16[]
}
export type Spot = {
  alt?: { ts: Snapshot[]; os: Snapshot[] }
  original?: Snapshot[]
  precision?: Snapshot[]
  opponentTV?: number
  standard?: Snapshot[]
  id: string
  board: string[]
  seat: 'IP' | 'OOP'
  hand: string
  history: string[]
  pot: number
  actions: string[]
  post?: number[]
  status?: string
  bounds?: { index: number; min: number; max: number }
  ts: Snapshot[]
  os: Snapshot[]
}
export type Match = {
  id: string
  source?: string
  mode?: 'closed' | 'extended' | 'sample' | 'full' | 'conditional' | 'depth' | 'resolve'
  depth?: number
  osSteps?: number[]
  osWeight?: { through: number; multiplier: number }
  standardRoots?: RootInfo[]
  parent?: string
  matched?: Difference16[]
  precisionRoots?: RootInfo[]
  before?: RootInfo[]
  origin?: number
  originHistory?: string[]
  parentReach?: number
  jointTV?: number
  alternate?: { parent?: string; ts: RootInfo[]; os: RootInfo[]; parentReach: number }
  counts?: number[]
  scenario?: string
  seats?: string[]
  basePost?: Record<string, number[]>
  wip?: number[]
  woop?: number[]
  control?: {
    ts: RootInfo
    os: RootInfo
    node?: {
      hand: string
      history: string[]
      action: number
      closed: number
      open: number
      closedOS: number
      openOS: number
    }
  }
  title: string
  context: string
  board: string[]
  pot: number
  stack: number
  ip: string[]
  oop: string[]
  pairs: number
  bets: number[][]
  raises: number[][]
  steps: number[]
  tsEngine?: 'dcfr' | 'linear'
  linear?: RootInfo[]
  dcfr?: RootInfo[]
  ts: RootInfo[]
  os: RootInfo[]
  spots: Spot[]
  infosets: number
  old?: RootInfo
  lp?: RootInfo
  reviewed?: { total: number; passed: number; nominal?: number; streets?: Record<string, number>[] }
  metrics: { tv: number[]; absQ: number[]; absV: number[]; tsIP_osOOP: number; osIP_tsOOP: number }[]
}
export type Exercise = { id: string; game: Match; spot: Spot }
export const tol = 1e-10
export const cut = { gap: 0.001, tv: 0.03, q: 0.01, reach: 1e-5, free: 0.005 }
export const levels = {
  pass: '双引擎通过',
  low: '低到达率',
  averaging: '对平均权重敏感',
  posterior: '对手范围分歧',
  sensitive: '对到达范围敏感',
  precision: '精度复算未通过',
  gap: '整体未达标',
  unstable: '局部未稳定',
  conflict: '引擎分歧',
  invalid: '证据不足',
  bound: '偏离均衡区间',
  border: '容差分歧',
}
export type Level = keyof typeof levels
export const streets = ['翻牌', '转牌', '河牌']
export const street = (s: Spot) => streets[s.board.length - 3]
export const seatLabel = (s: Spot['seat'], g?: Match) =>
  s === 'IP' ? g?.seats?.[0] || 'BTN' : g?.seats?.[1] || 'BB'
export { two }
export function pool(matches: Match[]): Exercise[] {
  return matches.flatMap((game) => game.spots.map((spot) => ({ id: game.id + '-' + spot.id, game, spot })))
}
export function label(a: string, due = 0, left = Infinity) {
  if (a === 'x') return '过牌'
  if (a === 'c') return '跟注 ' + due
  if (a === 'f') return '弃牌'
  const val = Number(a.slice(1))
  return (val === left ? '全下 ' : a[0] === 'r' ? '加注 +' : '下注 ') + val
}
// Public history only. rN denotes chips put in on this action, including the call.
export function situation({ game: g, spot: s }: Exercise) {
  const paid = [0, 0],
    lines: { street: string; actions: string[] }[] = []
  let d = 0,
    seat = 1,
    prev = '',
    aggression = 0
  const menu = () => {
    const due = Math.max(...paid) - paid[seat]
    const sizes = aggression >= 4 ? [] : due ? g.raises[d] : g.bets[d]
    const put = g.stack - paid[seat]
    const called = g.pot + 2 * Math.max(...paid)
    const amounts = [
      ...new Set(sizes.map((x) => Math.min(put, due + Math.round((called * Math.fround(x)) / 100)))),
    ].filter((x) => x > due)
    return [due ? 'c' : 'x', ...amounts.map((x) => (due ? 'r' : 'b') + x), ...(due ? ['f'] : [])]
  }
  const begin = () => lines.push({ street: streets[g.board.length - 3 + d], actions: [] })
  begin()
  for (const a of s.history) {
    const due = Math.max(...paid) - paid[seat]
    if (a === 'f' || !menu().includes(a) || paid[seat] >= g.stack) throw Error('历史动作无效')
    lines.at(-1)!.actions.push(seatLabel(seat ? 'OOP' : 'IP', g) + ' ' + label(a, due, g.stack - paid[seat]))
    if (a[0] === 'r' || a[0] === 'b') aggression++
    paid[seat] += a === 'c' ? due : a === 'x' ? 0 : Number(a.slice(1))
    if (paid[seat] > g.stack) throw Error('行动超过后手')
    if (a === 'c' || (a === 'x' && prev === 'x')) {
      d++
      begin()
      seat = 1
      prev = ''
      aggression = 0
    } else {
      seat = 1 - seat
      prev = a
    }
  }
  const pot = g.pot + paid[0] + paid[1],
    due = Math.max(...paid) - paid[seat],
    left = g.stack - paid[seat]
  if (
    (seat ? 'OOP' : 'IP') !== s.seat ||
    g.board.length + d !== s.board.length ||
    pot !== s.pot ||
    left <= 0 ||
    d > 2
  )
    throw Error('行动、位置或底池不匹配')
  return {
    lines,
    paid,
    due,
    left,
    pot,
    d,
    legal: menu(),
    other: g.stack - paid[1 - seat],
    names: s.actions.map((a) => label(a, due, left)),
  }
}
const card = (h: string) =>
  typeof h === 'string' && two(h).every((c) => deck.includes(c)) && h.length === 4 && new Set(two(h)).size === 2
export function validMatch(g: Match) {
  if (
    !g ||
    ![g.board, g.ip, g.oop, g.steps, g.bets, g.raises].every(Array.isArray) ||
    ![g.counts, g.seats, g.osSteps, g.wip, g.woop, g.originHistory].every(
      (xs) => xs === undefined || Array.isArray(xs),
    ) ||
    !matchesRelease(g) ||
    !Number.isInteger(g.pot) ||
    g.pot < 1 ||
    !Number.isInteger(g.stack) ||
    g.stack < 1 ||
    ![3, 4, 5].includes(g.board.length) ||
    !g.board.every((c) => deck.includes(c)) ||
    new Set(g.board).size !== g.board.length ||
    ![g.ip, g.oop].every(
      (list) =>
        list.length > 0 &&
        list.every((h) => card(h) && two(h).every((c) => !g.board.includes(c))) &&
        new Set(list.map((h) => two(h).sort().join(''))).size === list.length,
    )
  )
    return false
  const cnt = new Map<string, number>(),
    same = new Set<string>()
  for (const o of g.oop) {
    same.add(two(o).sort().join(''))
    for (const c of two(o)) cnt.set(c, 1 + (cnt.get(c) || 0))
  }
  const count = g.ip.reduce((sum, h) => {
    const [a, b] = two(h)
    return (
      sum + g.oop.length - (cnt.get(a) || 0) - (cnt.get(b) || 0) + Number(same.has([a, b].sort().join('')))
    )
  }, 0)
  if (count !== g.pairs || count <= 0) return false
  if (g.mode === 'depth' || g.mode === 'resolve') {
    if (g.depth !== 100 && g.depth !== 200) return false
    const index = g.board.length - 3,
      sizes = [[33.333333, 66.666667], [66.666667], [100]].slice(index)
    if (
      JSON.stringify(g.bets) !== JSON.stringify(sizes) ||
      JSON.stringify(g.raises) !== JSON.stringify([[60], [100], [100]].slice(index)) ||
      g.tsEngine !== 'dcfr' ||
      g.counts?.reduce((a, b) => a + b, 0) !== g.infosets
    )
      return false
    if (
      g.mode === 'depth' &&
      ((g.id !== 'D' + g.depth && !(g.depth === 200 && g.id === 'D200v18')) ||
        g.scenario !== 'UTG:BB:' + g.depth + ':3bet:Qs8s6s' ||
        g.counts?.join() !== (g.depth === 100 ? '3736,658470,61588894' : '4410,1013320,114413040'))
    )
      return false
    if (g.mode === 'resolve') {
      const turn = index === 1
      if (
        g.id !== (turn ? 'T' + g.depth : 'R' + g.depth + '9h2d') ||
        g.board.join('') !== (turn ? 'Qs8s6s9h' : 'Qs8s6s9h2d') ||
        g.originHistory?.join() !== (turn ? 'x,b30,r120,c' : 'b30,c,b100,c') ||
        g.pot !== (turn ? 330 : 350) ||
        g.stack !== 4 * (g.depth - 11) - (turn ? 120 : 130) ||
        g.parent !== 'ts' + g.origin ||
        !/^os[1-9]\d*$/.test(g.alternate?.parent || '')
      )
        return false
    }
  }
  if (g.mode === 'conditional' || g.mode === 'resolve') {
    if (
      !g.alternate ||
      !complete(g.before, 2) ||
      !g.before.every((v) => v && Number.isFinite(v.ip) && v.nash >= 0 && Number.isFinite(v.nash)) ||
      (g.mode === 'conditional' &&
        (g.board.join('') !== 'Qs8s6s9s7h' ||
          g.originHistory?.join() !== 'b30,c,x,x' ||
          g.pot !== 150 ||
          g.stack !== 86)) ||
      g.seats?.join() !== 'UTG,BB' ||
      !g.origin
    )
      return false
    if (
      ![g.parentReach, g.alternate.parentReach].every((v) => v != null && v > 0 && v <= 1) ||
      g.jointTV == null ||
      !(g.jointTV >= 0 && g.jointTV <= 1)
    )
      return false
    const base = parseScenario('UTG:BB:' + (g.mode === 'conditional' ? 40 : g.depth) + ':3bet:Qs8s6s')
    return (['ip', 'oop'] as const).every((side) => {
      const weights = side === 'ip' ? g.wip : g.woop
      return (
        weights?.length === g[side].length &&
        g[side].every(
          (h, i) =>
            weights[i] > 0 && weights[i] <= 1 && comboWeight(base, side === 'ip' ? 'IP' : 'OOP', h) > 0,
        )
      )
    })
  }
  if (
    g.mode === 'full' &&
    (g.scenario !== 'UTG:BB:40:3bet:Qs8s6s' ||
      g.board.join('') !== 'Qs8s6s' ||
      g.bets?.length !== 3 ||
      g.raises?.length !== 3 ||
      g.counts?.join() !== '2050,211970,13296300')
  )
    return false
  if (g.mode === 'sample' || g.mode === 'closed' || g.mode === 'full' || g.scenario || g.wip || g.woop) {
    if (
      !g.scenario ||
      !g.wip ||
      !g.woop ||
      !g.seats ||
      (g.mode !== 'closed' && g.mode !== 'sample' && g.mode !== 'full' && g.mode !== 'depth')
    )
      return false
    try {
      const z = parseScenario(g.scenario),
        r = positionRanges(z)
      if (
        z.board.join() !== g.board.join() ||
        r.pot * 4 !== g.pot ||
        r.stack * 4 !== g.stack ||
        g.seats.join() !== [r.ipSeat, r.oopSeat].join()
      )
        return false
      for (const side of ['ip', 'oop'] as const) {
        const weights = side === 'ip' ? g.wip : g.woop
        if (
          (g.mode === 'closed' || g.mode === 'full' || g.mode === 'depth') &&
          Object.keys(r[side]).length !== g[side].length
        )
          return false
        if (
          weights.length !== g[side].length ||
          !g[side].every(
            (h, i) =>
              weights[i] > 0 &&
              Math.abs(weights[i] - comboWeight(z, side === 'ip' ? 'IP' : 'OOP', h)) <= 1e-10,
          )
        )
          return false
      }
    } catch {
      return false
    }
  }
  return true
}
// JS array iteration skips holes. An absent checkpoint or action is not evidence.
function complete<T>(xs: (T | undefined)[] | undefined, length: number): xs is T[] {
  return Array.isArray(xs) && xs.length === length && !xs.includes(undefined)
}
export function validSpot(ex: Exercise) {
  const { game: g, spot: s } = ex
  const n = g.steps.length
  if (
    ex.id !== g.id + '-' + s.id ||
    !matchesRelease(g, s) ||
    n < 3 ||
    (g.mode === 'depth' &&
      (g.osSteps?.length !== n ||
        !g.osSteps.every((x, i, a) => Number.isInteger(x) && x > 0 && (!i || x > a[i - 1])))) ||
    !g.steps.every((v, i) => Number.isInteger(v) && v > 0 && (!i || v > g.steps[i - 1])) ||
    ![g.ts, g.os].every(
      (xs) =>
        complete(xs, n) &&
        xs.every(
          (x) =>
            x &&
            Number.isFinite(x.ip) &&
            Number.isFinite(x.nash) &&
            x.nash >= -1e-8 &&
            x.nash <= 4 * (g.pot + g.stack),
        ),
    ) ||
    !s.board.every((c) => deck.includes(c)) ||
    !g.board.every((c, i) => s.board[i] === c) ||
    s.board.length > 5 ||
    !card(s.hand) ||
    new Set([...s.board, ...two(s.hand)]).size !== s.board.length + 2 ||
    !(s.seat === 'IP' ? g.ip : g.oop).includes(s.hand) ||
    s.actions.length < 2 ||
    new Set(s.actions).size !== s.actions.length ||
    !(s.seat === 'IP' ? g.oop : g.ip).some(
      (h) => new Set([...s.board, ...two(s.hand), ...two(h)]).size === s.board.length + 4,
    )
  )
    return false
  const opposite = s.seat === 'IP' ? g.oop : g.ip
  if (
    !s.post ||
    s.post.length !== opposite.length ||
    Math.abs(s.post.reduce((i, j) => i + j, 0) - 1) > 1e-6 ||
    !s.post.every(
      (p, i) =>
        Number.isFinite(p) &&
        p >= 0 &&
        p <= 1 + 1e-10 &&
        (!p || new Set([...two(s.hand), ...s.board, ...two(opposite[i])]).size === s.board.length + 4),
    )
  )
    return false
  const { left, legal } = situation(ex)
  if (legal.join() !== s.actions.join()) return false
  const b = s.bounds
  if (
    b &&
    (!Number.isInteger(b.index) ||
      b.index < 0 ||
      b.index >= s.actions.length ||
      !(b.min >= 0 && b.min <= b.max && b.max <= 1))
  )
    return false
  if (g.id === 'anchor' && (!b || s.actions[b.index] !== 'c')) return false
  return [s.ts, s.os].every(
    (rows) =>
      complete(rows, n) &&
      rows.every(
        (x) =>
          x &&
          Number.isFinite(x.reach) &&
          x.reach >= 0 &&
          x.reach <= 1 &&
          complete(x.p, s.actions.length) &&
          x.p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
          Math.abs(x.p.reduce((a, b) => a + b, 0) - 1) < 2e-5 &&
          complete(x.q, s.actions.length) &&
          x.q.every(
            (v, j) =>
              Number.isFinite(v) &&
              v >= -left - 1e-5 &&
              v <= s.pot + g.stack + 1e-5 &&
              (s.actions[j] !== 'f' || Math.abs(v) < 1e-6),
          ),
      ),
  )
}
function distance(a: Snapshot, b: Snapshot, pot: number) {
  return {
    spread: Math.max(...a.q.map((_, i) => Math.abs(loss(a, i) - loss(b, i)))) / pot,
    tv: a.p.reduce((sum, x, i) => sum + Math.abs(x - b.p[i]), 0) / 2,
    q: Math.max(...a.q.map((x, i) => Math.abs(x - b.q[i]))) / pot,
  }
}
function primary(ex: Exercise) {
  const { game: g, spot: s } = ex
  let level: Level = 'invalid'
  const none = {
    level: level as Level,
    gap: Infinity,
    reach: 0,
    tv: Infinity,
    q: Infinity,
    crossTV: Infinity,
    crossQ: Infinity,
    spread: Infinity,
  }
  try {
    if (!validSpot(ex)) return none
  } catch {
    return none
  }
  const gap = Math.max(0, g.ts.at(-1)!.nash, g.os.at(-1)!.nash) / g.pot
  const tracks = [s.ts, s.os].map((x) => x.slice(g.mode ? -3 : -2))
  const reach = Math.min(...tracks.flat().map((x) => x.reach))
  const diffs = tracks.flatMap((xs) => xs.slice(1).map((b, i) => distance(xs[i], b, s.pot)))
  const tv = Math.max(...diffs.map((x) => x.tv)),
    q = Math.max(...diffs.map((x) => x.q))
  const cross = distance(s.ts.at(-1)!, s.os.at(-1)!, s.pot)
  const crossTV = cross.tv,
    crossQ = cross.q
  const drift = Math.max(...diffs.map((x) => x.spread)),
    spread = Math.max(drift, cross.spread)
  const bounds = s.bounds
  if (
    g.id === 'anchor' ||
    (bounds &&
      [s.ts, s.os].some((rows) => {
        const p = rows.at(-1)!.p[bounds.index]
        return p < bounds.min - cut.tv - tol || p > bounds.max + cut.tv + tol
      }))
  )
    level = 'bound'
  else if (reach < cut.reach - tol) level = 'low'
  else if (gap > cut.gap + tol) level = 'gap'
  else if (tv > cut.tv + tol || q > cut.q + tol || (g.mode && drift > cut.free + tol)) level = 'unstable'
  else if (crossTV > cut.tv + tol || crossQ > cut.q + tol || (g.mode && cross.spread > cut.free + tol))
    level = 'conflict'
  else if (
    s.actions.some((_, j) => {
      const qualifies = (r: Snapshot) => loss(r, j) <= cut.free * s.pot + tol
      const ok = qualifies(s.ts.at(-1)!)
      return (g.mode ? tracks.flat() : [s.os.at(-1)!]).some((r) => ok !== qualifies(r))
    })
  )
    level = 'border'
  else level = 'pass'
  return { level: level as Level, gap, reach, tv, q, crossTV, crossQ, spread }
}
function inspect(ex: Exercise) {
  const result = primary(ex)
  if (result.level === 'invalid') return result
  const { game: g, spot: s } = ex
  const invalid = { ...result, level: 'invalid' as Level }
  if (g.mode === 'full' && result.level === 'pass') {
    if (!s.precision || !g.precisionRoots) return invalid
    for (const key of ['ts', 'os'] as const) {
      const old = primary({
        ...ex,
        game: { ...g, ts: g[key], os: g.precisionRoots },
        spot: { ...s, ts: s[key], os: s.precision },
      })
      if (old.level === 'invalid') return invalid
      if (old.level !== 'pass') return { ...result, level: 'precision' as Level }
    }
  }
  if (g.mode === 'depth') {
    if (s.opponentTV == null || !(s.opponentTV >= 0 && s.opponentTV <= 1 + tol)) return invalid
    if (result.level === 'pass' && s.opponentTV > 0.1 + tol) return { ...result, level: 'posterior' as Level }
    if (g.osWeight || s.standard || g.standardRoots) {
      if (
        !s.standard ||
        g.osWeight?.through !== 400 ||
        g.osWeight?.multiplier !== 0.05 ||
        !complete(g.standardRoots, 3) ||
        g.depth !== 200 ||
        !g.standardRoots.every((z) => z && Number.isFinite(z.ip) && Number.isFinite(z.nash) && z.nash >= 0)
      )
        return invalid
      // The standard average can only veto an admission from two independently qualified solutions.
      if (result.level === 'pass')
        for (const key of ['ts', 'os'] as const) {
          const check = primary({ ...ex, spot: { ...s, ts: s[key], os: s.standard } })
          if (check.level === 'invalid') return invalid
          if (check.level !== 'pass') return { ...result, level: 'averaging' as Level }
        }
    }
  }
  if (g.mode !== 'conditional' && g.mode !== 'resolve') return result
  if (
    !g.alternate ||
    !s.alt?.ts ||
    !s.alt.os ||
    !complete(s.original, 2) ||
    (g.mode === 'resolve' && s.board.length !== g.board.length) ||
    !s.original.every(
      (v) =>
        v &&
        Number.isFinite(v.reach) &&
        v.reach > 0 &&
        v.reach <= 1 &&
        (g.mode !== 'resolve' || v.reach < cut.reach - tol) &&
        complete(v.q, s.actions.length) &&
        complete(v.p, s.actions.length) &&
        v.q.every(Number.isFinite) &&
        v.p.every((p) => Number.isFinite(p) && p >= 0 && p <= 1) &&
        Math.abs(v.p.reduce((a, b) => a + b, 0) - 1) < 2e-5,
    )
  )
    return invalid
  const other = primary({
    ...ex,
    game: { ...g, ts: g.alternate.ts, os: g.alternate.os },
    // A missing alternate engine must never fall back to the primary engine.
    spot: { ...s, ts: s.alt.ts, os: s.alt.os },
  })
  if (other.level === 'invalid') return invalid
  if (result.level !== 'pass') return result
  const sensitive = { ...result, level: 'sensitive' as Level }
  if (other.level !== 'pass') return sensitive
  for (const e of ['ts', 'os'] as const) {
    const a = s[e].at(-1)!,
      b = s.alt[e].at(-1)!,
      v = distance(a, b, s.pot)
    if (
      v.tv > cut.tv + tol ||
      v.q > cut.q + tol ||
      v.spread > cut.free + tol ||
      s.actions.some((_, j) => loss(a, j) <= s.pot * cut.free + tol !== loss(b, j) <= s.pot * cut.free + tol)
    )
      return sensitive
  }
  return result
}
export function audit(ex: Exercise) {
  const result = inspect(ex)
  // First preserve diagnostic vetoes (low reach, disagreement, etc.). Only the
  // original, unmodified evidence can authorize points after the numeric checks.
  if (result.level !== 'pass') return result
  if ((ex.game.mode && ex.spot.status !== 'pass') || !matchesEvidence(ex.game, ex.spot))
    return { ...result, level: 'invalid' as Level }
  return result
}
export function loss(x: Snapshot, j: number) {
  return Math.max(...x.q) - x.q[j]
}
export function score(ex: Exercise, j: number) {
  const s = ex.spot
  if (!Number.isInteger(j) || j < 0 || j >= s.actions.length) throw Error('请选择一个合法动作')
  const report = audit(ex)
  if (report.level === 'invalid') return null
  const a = loss(s.ts.at(-1)!, j),
    b = loss(s.os.at(-1)!, j)
  const ok = a <= s.pot * cut.free + 1e-10
  const border = ok !== b <= s.pot * cut.free + 1e-10
  const graded = report.level === 'pass' && !border
  const penalty = Math.max(0, a / s.pot - cut.free) * 400
  const points = graded
    ? ok
      ? 100
      : Math.min(99.9, Math.max(0, Math.round((100 - penalty) * 10) / 10))
    : null
  return { report, border, points, ok: graded ? ok : null, loss: a, ratio: a / s.pot, other: b }
}
export function canGrade(e: Exercise) {
  return audit(e).level === 'pass'
}
