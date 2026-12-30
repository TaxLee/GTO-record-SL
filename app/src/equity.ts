import { potAccumulator, type Contributions, type PotResult } from './sidePots'

// Hold'em showdown evaluator. Each rank has four consecutive card IDs, 2..A.
const ranks = '23456789TJQKA'
const suits = 'shdc'
const cardNames = Array.from(ranks).flatMap((r) => Array.from(suits, (s) => r + s))
const ids = new Map(cardNames.map((value, i) => [value, i]))
const highest = (m: number) => 1 << (31 - Math.clz32(m))
const sortedBits = (n: number) =>
  Uint16Array.from({ length: 8192 }, (_, mask) => {
    let bits = 0
    for (let i = 0; i < n && mask; i++) {
      const b = highest(mask)
      bits |= b
      mask ^= b
    }
    return bits
  })
const high2 = sortedBits(2),
  high3 = sortedBits(3),
  high5 = sortedBits(5)
const straights = Uint16Array.from({ length: 8192 }, (_, m) => {
  const runs = m & (m >> 1) & (m >> 2) & (m >> 3) & (m >> 4)
  if (runs) return highest(runs) << 4
  return (m & 0x100f) === 0x100f ? 8 : 0 // ace-to-five wheel
})
const tier = 1 << 26
function score(seven: number[]): number {
  let all = 0,
    pairs = 0,
    trips = 0,
    quads = 0,
    s = 0,
    h = 0,
    d = 0,
    c = 0
  for (let i = 0; i < 7; i++) {
    const id = seven[i],
      bit = 1 << (id >> 2)
    quads |= trips & bit
    trips |= pairs & bit
    pairs |= all & bit
    all |= bit
    switch (id & 3) {
      case 0:
        s |= bit
        break
      case 1:
        h |= bit
        break
      case 2:
        d |= bit
        break
      case 3:
        c |= bit
        break
    }
  }
  const flush = hasFive(s) ? s : hasFive(h) ? h : hasFive(d) ? d : hasFive(c) ? c : 0
  if (flush && straights[flush]) return 8 * tier + straights[flush]
  if (quads) return 7 * tier + quads * 8192 + highest(all ^ quads)
  if (trips) {
    const best = highest(trips)
    if (pairs ^ best) return 6 * tier + best * 8192 + highest(pairs ^ best)
  }
  if (flush) return 5 * tier + high5[flush]
  if (straights[all]) return 4 * tier + straights[all]
  if (trips) return 3 * tier + trips * 8192 + high2[all ^ trips]
  if (pairs & (pairs - 1)) {
    const two = high2[pairs]
    return 2 * tier + two * 8192 + highest(all ^ two)
  }
  if (pairs) return tier + pairs * 8192 + high3[all ^ pairs]
  return high5[all]
}
function hasFive(bits: number) {
  bits &= bits - 1
  bits &= bits - 1
  bits &= bits - 1
  bits &= bits - 1
  return bits !== 0
}
function cardID(name: string) {
  const value = ids.get(name)
  if (value === undefined) throw Error('无法识别牌面 ' + name)
  return value
}
export function evaluate7(cards: string[]) {
  if (cards.length !== 7 || new Set(cards).size !== 7) throw Error('需要 7 张不同的牌')
  return score(cards.map(cardID))
}

// A range is a set of classes with a per-combination weight in percent.
// For overlapping declarations the last explicit weight wins.
type ClassPoint = { hi: number; lo: number; suffix: string }
function point(text: string): ClassPoint {
  const m = text.toUpperCase().match(/^([2-9TJQKA])([2-9TJQKA])([SO]?)$/)
  if (!m) throw Error('无法识别范围「' + text + '」')
  const hi = ranks.indexOf(m[1]),
    lo = ranks.indexOf(m[2])
  if (hi < lo || (hi === lo && m[3])) throw Error('请将高牌写在前面，对子不加 s 或 o')
  return { hi, lo, suffix: m[3].toLowerCase() }
}
export function parseRange(input: string): Map<string, number> {
  const weights = new Map<string, number>()
  if (input.length > 4000) throw Error('范围文本过长')
  const terms = input
    .trim()
    .split(/[，,;；\s]+/)
    .filter(Boolean)
  for (const term of terms) {
    const m = term.match(/^([^:：%]+)(?:[:：]([0-9]{1,3})%?)?$/)
    if (!m || m[2] === '0') throw Error('范围格式示例：QQ+, AJs+, AKo:50')
    const weight = m[2] === undefined ? 100 : +m[2]
    if (weight < 1 || weight > 100) throw Error('权重须为 1 至 100 的整数')
    const plus = m[1].endsWith('+')
    const parts = (plus ? m[1].slice(0, -1) : m[1]).replace(/10/g, 'T').split(/[-–—]/)
    if (parts.length > 2 || (plus && parts.length !== 1)) throw Error('请检查区间「' + term + '」')
    const a = point(parts[0]),
      pair = a.hi === a.lo
    const b = plus
      ? { ...a, hi: pair ? 12 : a.hi, lo: pair ? 12 : a.hi - 1 }
      : parts.length === 2
        ? point(parts[1])
        : a
    if (a.suffix !== b.suffix || pair !== (b.hi === b.lo) || (a.hi !== b.hi && a.hi - a.lo !== b.hi - b.lo))
      throw Error('区间请写成 77-JJ、A2s-A5s 或 T9s-76s')
    const n = Math.abs(a.lo - b.lo)
    for (let i = 0; i <= n; i++) {
      const hi = a.hi + i * Math.sign(b.hi - a.hi)
      const lo = a.lo + i * Math.sign(b.lo - a.lo)
      const prefix = ranks[hi] + ranks[lo]
      if (pair || a.suffix) weights.set(prefix + a.suffix, weight)
      else for (const suffix of ['s', 'o']) weights.set(prefix + suffix, weight)
    }
  }
  if (!weights.size) throw Error('请填写范围或在矩阵中选牌')
  return weights
}
type Pair = [number, number]
type Option = { cards: Pair; weight: number }
function options(weights: Map<string, number>): Option[] {
  const result: Option[] = []
  for (const [key, weight] of weights) {
    const hi = ranks.indexOf(key[0]) * 4,
      lo = ranks.indexOf(key[1]) * 4
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++) {
        if (hi === lo ? a >= b : key[2] === 's' ? a !== b : a === b) continue
        result.push({ cards: [hi + a, lo + b], weight })
      }
  }
  return result
}
export function rangeCombos(input: string): { cards: [string, string]; weight: number }[] {
  return options(parseRange(input)).map(({ cards: [a, b], weight }) => ({
    cards: [cardNames[a], cardNames[b]],
    weight,
  }))
}

export type EquitySeat = { cards: string[] } | { range: string } | { random: true }
export type EquityInput = {
  board: string[]
  players: EquitySeat[]
  samples?: number
  dead?: string[]
  contributions?: Contributions
}
export type EquityResult = {
  settlement?: PotResult
  exact: boolean
  trials: number
  shares: { win: number; tie: number; equity: number }[]
}
type RangeSeat = { index: number; options: Option[] }
type Group = { seats: RangeSeat[]; combos: { values: number[]; sum: number }[]; total: number }
function choose(n: number, k: number) {
  let count = 1
  for (let i = 1; i <= k; i++) count = (count * (n - i + 1)) / i
  return Math.round(count)
}

// Enumerate small groups of narrow ranges first. This handles most heavy
// blocker effects exactly, keeping the sampler's rejection rate reasonable.
function makeGroups(ranges: RangeSeat[]): Group[] {
  const groups: Group[] = []
  let product = 1
  for (const range of ranges.sort((a, b) => a.options.length - b.options.length)) {
    if (!groups.length || product * range.options.length > 16000) {
      groups.push({ seats: [], combos: [], total: 0 })
      product = 1
    }
    groups.at(-1)!.seats.push(range)
    product *= range.options.length
  }
  const used = new Uint8Array(52)
  for (const g of groups) {
    const picked: number[] = []
    function visit(i: number, w: number) {
      if (i === g.seats.length) {
        g.total += w
        g.combos.push({ values: [...picked], sum: g.total })
        return
      }
      for (const {
        cards: [a, b],
        weight,
      } of g.seats[i].options) {
        if (used[a] || used[b]) continue
        picked.push(a, b)
        used[a] = used[b] = 1
        visit(i + 1, (w * weight) / 100)
        used[a] = used[b] = 0
        picked.length -= 2
      }
    }
    visit(0, 1)
    if (!g.combos.length) throw Error('玩家范围互相冲突，无法同时发出合法底牌')
  }
  return groups
}
function pickGroup(g: Group, rng: () => number) {
  const target = rng() * g.total
  let lo = 0,
    hi = g.combos.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (g.combos[mid].sum > target) hi = mid
    else lo = mid + 1
  }
  return g.combos[lo].values
}

// When many very tight ranges overlap, whole-tuple rejection can be slow.
// On at most 16 distinct cards, a bit mask has only 65,536 states. Cache
// completion weights so each seat can be sampled conditional on *all* others.
function* tightSampler(
  ranges: RangeSeat[],
  pairs: Pair[],
  occupied: Uint8Array,
  rng: () => number,
  progress: number,
): Generator<number, (() => void) | undefined> {
  const pool = new Set(ranges.flatMap((r) => r.options.flatMap((o) => o.cards)))
  if (pool.size < 2 * ranges.length) throw Error('玩家范围互相冲突，没有足够的牌可发')
  if (pool.size > 16) return
  const bit = new Map([...pool].map((id, i) => [id, 1 << i]))
  const choices = ranges.map((r) =>
    r.options.map((o) => ({
      ...o,
      mask: bit.get(o.cards[0])! | bit.get(o.cards[1])!,
    })),
  )
  const sums = new Float64Array(1 << pool.size).fill(-1)
  let work = 0
  function* mass(index: number, used: number): Generator<number, number> {
    // Each seat adds exactly two bits, so used determines the index as well.
    if (sums[used] >= 0) return sums[used]
    if (index === ranges.length) return (sums[used] = 1)
    let sum = 0
    for (const { weight, mask } of choices[index]) {
      if (++work % 16384 === 0) yield progress
      if (!(used & mask)) sum += weight * (yield* mass(index + 1, used | mask))
    }
    return (sums[used] = sum)
  }
  if (!(yield* mass(0, 0))) throw Error('玩家范围互相冲突，无法同时发出合法底牌')
  return () => {
    let used = 0
    for (let i = 0; i < ranges.length; i++) {
      const p = pairs[ranges[i].index]
      const target = rng() * sums[used]
      let sum = 0
      for (const { weight, mask, cards } of choices[i]) {
        if (used & mask) continue
        sum += weight * sums[used | mask]
        if (sum > target) {
          p[0] = cards[0]
          p[1] = cards[1]
          occupied[p[0]] = occupied[p[1]] = 1
          used |= mask
          break
        }
      }
    }
  }
}
export const EXACT_LIMIT = 250_000
export function* equitySteps(
  input: EquityInput,
  rng: () => number = Math.random,
): Generator<number, EquityResult> {
  const { board, players, dead = [] } = input
  const samples = input.samples ?? 40_000
  if (!Number.isSafeInteger(samples) || samples <= 0 || samples > 1_000_000) throw Error('请检查抽样次数')
  if (players.length < 2 || players.length > 10) throw Error('需要 2 至 10 位玩家')
  if (![0, 3, 4, 5].includes(board.length)) throw Error('公共牌应为 0、3、4 或 5 张')
  if (dead.length + 2 * players.length + 5 > 52) throw Error('排除的牌过多，无法发出所有底牌和公共牌')
  const pots = input.contributions ? potAccumulator(input.contributions, players.length) : null
  const scores = players.map(() => 0)
  const fixed = new Uint8Array(52)
  const seven = new Array<number>(7)
  const pairs: Pair[] = players.map(() => [0, 0])
  const randoms: number[] = [],
    ranges: RangeSeat[] = []
  function claim(name: string) {
    const id = cardID(name)
    if (fixed[id]) throw Error('已知牌重复：' + name)
    fixed[id] = 1
    return id
  }
  dead.forEach(claim)
  board.forEach((card, i) => {
    seven[i] = claim(card)
  })
  players.forEach((p, i) => {
    if ('cards' in p) {
      if (p.cards.length !== 2) throw Error('玩家 ' + (i + 1) + ' 需要两张底牌')
      pairs[i] = [claim(p.cards[0]), claim(p.cards[1])]
    } else if ('random' in p) randoms.push(i)
  })
  players.forEach((p, index) => {
    if (!('range' in p)) return
    try {
      const combos = options(parseRange(p.range)).filter(({ cards: [a, b] }) => !fixed[a] && !fixed[b])
      if (!combos.length) throw Error('范围被已知牌完全阻断')
      ranges.push({ index, options: combos })
    } catch (e) {
      throw Error('玩家 ' + (index + 1) + '：' + (e as Error).message)
    }
  })
  const groups = makeGroups(ranges)
  const occupied = new Uint8Array(fixed)
  let free = 52 - 2 * players.length - board.length - dead.length
  let bound = choose(free, 5 - board.length)
  for (const _ of randoms) {
    free += 2
    bound *= choose(free, 2)
  }
  for (const g of groups) bound *= g.combos.length
  const exact = bound <= EXACT_LIMIT
  const win = players.map(() => 0),
    tie = players.map(() => 0),
    share = players.map(() => 0),
    winners = players.map(() => 0)
  let total = 0,
    trials = 0
  function settle(weight: number) {
    let top = -1,
      count = 0
    for (let i = 0; i < pairs.length; i++) {
      seven[5] = pairs[i][0]
      seven[6] = pairs[i][1]
      const n = score(seven)
      if (pots) scores[i] = n
      if (n > top) {
        top = n
        count = 0
      }
      if (n === top) winners[count++] = i
    }
    for (let i = 0; i < count; i++) {
      const j = winners[i]
      if (count > 1) tie[j] += weight
      else win[j] += weight
      share[j] += weight / count
    }
    pots?.score(scores, weight)
    total += weight
    trials++
  }
  function place(g: Group, v: number[]) {
    for (let j = 0; j < v.length; j++) if (occupied[v[j]]) return false
    for (let i = 0; i < g.seats.length; i++) {
      const p = pairs[g.seats[i].index]
      p[0] = v[i * 2]
      p[1] = v[i * 2 + 1]
      occupied[p[0]] = occupied[p[1]] = 1
    }
    return true
  }
  function* visitBoard(depth: number, start: number, w: number): Generator<number> {
    if (depth === 5) {
      settle(w)
      if (trials % 1024 === 0) yield trials / bound
      return
    }
    for (let a = start; a < 52; a++)
      if (!occupied[a]) {
        seven[depth] = a
        yield* visitBoard(depth + 1, a + 1, w)
      }
  }
  function* visitRandom(i: number, w: number): Generator<number> {
    if (i === randoms.length) {
      yield* visitBoard(board.length, 0, w)
      return
    }
    const p = pairs[randoms[i]]
    for (let a = 0; a < 51; a++)
      if (!occupied[a]) {
        p[0] = a
        occupied[a] = 1
        for (let b = a + 1; b < 52; b++)
          if (!occupied[b]) {
            p[1] = b
            occupied[b] = 1
            yield* visitRandom(i + 1, w)
            occupied[b] = 0
          }
        occupied[a] = 0
      }
  }
  function* visitGroup(i: number, w: number): Generator<number> {
    if (i === groups.length) {
      yield* visitRandom(0, w)
      return
    }
    const g = groups[i]
    let prev = 0
    for (const { values, sum } of g.combos) {
      if (place(g, values)) {
        yield* visitGroup(i + 1, w * (sum - prev))
        for (const id of values) occupied[id] = 0
      }
      prev = sum
    }
  }
  if (exact) yield* visitGroup(0, 1)
  else {
    const draw = () => {
      let x
      do {
        x = Math.floor(rng() * 52)
      } while (occupied[x])
      occupied[x] = 1
      return x
    }
    // Sample all ranges independently by weight. Reject the WHOLE tuple on
    // any collision. Sampling later ranges conditionally would bias earlier seats.
    let sampleTight: (() => void) | undefined
    attempts: for (let attempts = 0; trials < samples; attempts++) {
      if (attempts === 8192 && trials * 16 < attempts)
        sampleTight = yield* tightSampler(ranges, pairs, occupied, rng, trials / samples)
      if (!sampleTight && attempts >= 40_000 && trials * 150 < attempts)
        throw Error('范围间冲突过多，无法可靠抽样。请检查或放宽范围。')
      if (attempts && attempts % 1024 === 0) yield trials / samples
      occupied.set(fixed)
      if (sampleTight) sampleTight()
      else for (const g of groups) if (!place(g, pickGroup(g, rng))) continue attempts
      for (const i of randoms) {
        pairs[i][0] = draw()
        pairs[i][1] = draw()
      }
      for (let j = board.length; j < 5; j++) seven[j] = draw()
      settle(1)
    }
  }
  if (!trials) throw Error('没有合法的联合发牌，请检查范围是否冲突')
  return {
    exact,
    trials,
    ...(pots && { settlement: pots.result(total) }),
    shares: players.map((_, i) => ({ win: win[i] / total, tie: tie[i] / total, equity: share[i] / total })),
  }
}
export function calculateEquity(input: EquityInput, rng: () => number = Math.random): EquityResult {
  const steps = equitySteps(input, rng)
  for (;;) {
    const action = steps.next()
    if (action.done) return action.value
  }
}
