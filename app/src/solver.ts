import { parseCards } from './cards'
import { evaluate7 } from './equity'
import { blindsOf } from './stakes'
import type { Hand, Rule } from './model'
export const game = 'NLHE-HU-river-check-bet-fold-call-v1'
export type SolveRequest = {
  format: 'pocket.solve.v1'
  game: typeof game
  board: string[]
  pot: number
  effectiveStack: number
  bet: number
  ip: string[]
  oop: string[]
}
export type SolveResult = {
  format: 'pocket.result.v1'
  engine: string
  request: SolveRequest
  ipBet: number[]
  oopCall: number[]
  iterations: number
  nashConv: number
}
export interface SolverProvider {
  readonly id: string
  supports(request: SolveRequest): boolean
  solve(request: SolveRequest): Promise<SolveResult>
}
export function readCombos(text: string) {
  return text
    .split(/[,，;；\n]/)
    .filter((c) => c.trim())
    .map((v) => {
      const cards = parseCards(v)
      if (cards?.length !== 2) throw Error('每组填两张带花色的底牌，组合之间用逗号隔开。')
      return cards.join('')
    })
}
function combos(range: string[], board: string[]) {
  if (!range.length || range.length > 48) throw Error('双方各填 1 至 48 组具体底牌。')
  const used = new Set<string>()
  return range.map((pair) => {
    const cards = parseCards(pair)
    if (cards?.length !== 2 || cards.join('') !== pair || new Set([...board, ...cards]).size !== 7)
      throw Error('底牌无效或与公共牌冲突。')
    const key = cards.slice().sort().join('')
    if (used.has(key)) throw Error('同一范围内有重复组合。')
    used.add(key)
    return { cards, score: evaluate7([...board, ...cards]) }
  })
}
export function deals(req: SolveRequest) {
  const { board, pot, bet, effectiveStack } = req
  if (req.format !== 'pocket.solve.v1' || req.game !== game) throw Error('当前求解器不支持此模型。')
  if (![pot, bet, effectiveStack].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 1e9))
    throw Error('底池、有效后手和下注须为 1 至 10 亿的整数。')
  if (bet > effectiveStack) throw Error('下注超过有效后手。')
  if (board.length !== 5 || new Set(board).size !== 5 || board.some((c) => parseCards(c)?.[0] !== c))
    throw Error('请填入 5 张不同的公共牌。')
  const ip = combos(req.ip, board),
    oop = combos(req.oop, board)
  const pairs = ip.flatMap((a, i) =>
    oop.flatMap((b, j) => {
      if (a.cards.some((c) => b.cards.includes(c))) return []
      const sign = Math.sign(a.score - b.score)
      return [{ i, j, check: (sign * pot) / 2, called: sign * (pot / 2 + bet), fold: pot / 2 }]
    }),
  )
  if (
    new Set(pairs.map((d) => d.i)).size !== ip.length ||
    new Set(pairs.map((d) => d.j)).size !== oop.length
  )
    throw Error('有组合与对方的全部底牌冲突，请检查范围。')
  return pairs
}

// Exact best responses over the two information sets per deal, in chip points.
// EVs in the UI count the full existing pot and exclude sunk contributions.
export function metrics(req: SolveRequest, ipBet: number[], oopCall: number[]) {
  const pairs = deals(req),
    half = req.pot / 2
  const ip = req.ip.map(() => ({ n: 0, check: 0, bet: 0 })),
    oop = req.oop.map(() => ({ weight: 0, call: 0 }))
  for (const { i, j, check, called, fold } of pairs) {
    ip[i].n++
    ip[i].check += check + half
    ip[i].bet += half + (1 - oopCall[j]) * fold + oopCall[j] * called
    oop[j].weight += ipBet[i]
    oop[j].call += ipBet[i] * (half - called)
  }
  const improve = ip.reduce(
    (s, h, i) => s + Math.max(h.bet, h.check) - h.check - ipBet[i] * (h.bet - h.check),
    0,
  )
  const defend = oop.reduce((s, h, i) => s + Math.max(0, h.call) - oopCall[i] * h.call, 0)
  return {
    nashConv: Math.max(0, (improve + defend) / pairs.length),
    ip: ip.map((h) => ({ check: h.check / h.n, bet: h.bet / h.n })),
    oop: oop.map((h) => ({ call: h.weight > 1e-10 ? h.call / h.weight : null })),
    count: pairs.length,
  }
}
export function inspectResult(raw: unknown, req: SolveRequest): SolveResult {
  const v = raw as SolveResult
  const same = (a: string[], b: string[]) =>
    Array.isArray(a) && a.length === b.length && b.every((x, i) => a[i] === x)
  const q = v?.request
  if (
    !q ||
    v.format !== 'pocket.result.v1' ||
    q.format !== req.format ||
    q.game !== req.game ||
    q.pot !== req.pot ||
    q.bet !== req.bet ||
    q.effectiveStack !== req.effectiveStack ||
    !same(q.board, req.board) ||
    !same(q.ip, req.ip) ||
    !same(q.oop, req.oop)
  )
    throw Error('求解结果和当前请求不一致。请核对牌面、筹码和组合顺序。')
  const probs = (a: number[], n: number) =>
    Array.isArray(a) && a.length === n && a.every((p) => Number.isFinite(p) && p >= 0 && p <= 1)
  if (
    typeof v.engine !== 'string' ||
    !v.engine.trim() ||
    v.engine.length > 100 ||
    !Number.isSafeInteger(v.iterations) ||
    v.iterations < 1 ||
    !probs(v.ipBet, req.ip.length) ||
    !probs(v.oopCall, req.oop.length) ||
    !Number.isFinite(v.nashConv) ||
    v.nashConv < 0
  )
    throw Error('结果格式或频率无效。')
  const gap = metrics(req, v.ipBet, v.oopCall).nashConv
  if (Math.abs(gap - v.nashConv) > Math.max(1e-6, 1e-8 * (req.pot + req.bet)))
    throw Error('结果中的 NashConv 与本机复核不符。')
  return {
    format: v.format,
    engine: v.engine,
    request: req,
    iterations: v.iterations,
    ipBet: v.ipBet,
    oopCall: v.oopCall,
    nashConv: gap,
  }
}

function table(n: number) {
  const no = new Float64Array(n),
    yes = no.slice(),
    diff = no.slice(),
    sum = no.slice(),
    p = no.slice().fill(0.5)
  function update(t: number) {
    for (let i = 0; i < n; i++) {
      sum[i] += p[i] * t
      yes[i] = Math.max(0, yes[i] + (1 - p[i]) * diff[i])
      no[i] = Math.max(0, no[i] - p[i] * diff[i])
      p[i] = yes[i] + no[i] ? yes[i] / (yes[i] + no[i]) : 0.5
      diff[i] = 0
    }
  }
  return { diff, p, update, avg: (n: number) => Array.from(sum, (x) => (x * 2) / (n * (n + 1))) }
}
export const pocketCFR: SolverProvider = {
  id: 'Pocket CFR+',
  supports: (q) => q.game === game,
  async solve(request) {
    const pairs = deals(request),
      a = table(request.ip.length),
      b = table(request.oop.length)
    const iterations = 6000
    for (let t = 1; t <= iterations; t++) {
      for (const d of pairs) a.diff[d.i] += d.fold + b.p[d.j] * (d.called - d.fold) - d.check
      a.update(t)
      for (const d of pairs) b.diff[d.j] += a.p[d.i] * (d.fold - d.called)
      b.update(t)
      if (t % 1000 === 0) await new Promise((r) => setTimeout(r, 0))
    }
    const ipBet = a.avg(iterations),
      oopCall = b.avg(iterations)
    return {
      format: 'pocket.result.v1',
      engine: this.id,
      request,
      iterations,
      ipBet,
      oopCall,
      nashConv: metrics(request, ipBet, oopCall).nashConv,
    }
  },
}

// A separate whole-hand handoff preserves information a future provider may need.
// It contains no account data, player names, notes, cash rates or session IDs.
export function handoff(h: Hand, r?: Rule) {
  const pos = new Set(['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'MP', 'CO'])
  return {
    format: 'pocket.review.v1',
    game: 'NLHE',
    unit: 'chips',
    blinds: r ? (blindsOf(r) ?? null) : null,
    cap: r?.cap ?? null,
    board: parseCards(h.board) ?? [],
    seats: h.rows.map((row, i) => ({
      seat: i,
      position: pos.has(row.pos.toUpperCase()) ? row.pos.toUpperCase() : null,
      cards: parseCards(row.cards) ?? [],
      stack: h.timeline?.stacks[i] ?? null,
      invested: row.streets,
    })),
    actions:
      h.timeline?.actions.map(({ seat, kind, amount, street }) => ({ seat, kind, amount, street })) ?? [],
  }
}

export type Draft = { board: string; pot: string; bet: string; stack: string; ip: string; oop: string }
export function fromHand(h: Hand, r?: Rule): Draft {
  const rows = h.rows,
    events = h.timeline?.actions ?? []
  const board = parseCards(h.board) ?? []
  const hu = rows.length === 2
  const reached = hu && !events.some((a) => a.street < 3 && (a.kind === 'allin' || a.kind === 'fold'))
  const known = reached && rows.every((row) => row.streets.slice(0, 3).every((x) => x !== null))
  const pot = rows.map((row) => row.streets.slice(0, 3).reduce<number>((s, n) => s + (n ?? 0), 0))
  const left = rows.map((_, i) => Math.min(h.timeline?.stacks[i] ?? Infinity, r?.cap || Infinity) - pot[i])
  const stack = h.timeline?.stacks.every((v) => v !== null) ? Math.min(...left) : NaN
  const first = events.find((a) => a.street === 3)
  const bettor = rows.findIndex((row) => ['BTN', 'SB'].includes(row.pos.trim().toUpperCase()))
  const ip =
    first?.kind === 'check'
      ? 1 - first.seat
      : bettor !== -1
        ? bettor
        : rows[0]?.pos.toUpperCase() === 'BB'
          ? 1
          : 0
  const cards = (i: number) => {
    const v = parseCards(rows[i]?.cards ?? '')
    return reached && v?.length === 2 ? v.join('') : ''
  }
  const bet = events.find(
    (a) => a.seat === ip && a.street === 3 && (a.kind === 'bet' || a.kind === 'allin'),
  )
  return {
    board: board.slice(0, 5).join(' '),
    pot: known ? String(pot[0] + pot[1]) : '',
    stack: known && Number.isFinite(stack) && stack > 0 ? String(stack) : '',
    bet: reached && first?.kind === 'check' && bet ? String(bet.amount) : '',
    ip: cards(ip),
    oop: cards(1 - ip),
  }
}
