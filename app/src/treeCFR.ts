import { deck } from './cards'
import { evaluate7 } from './equity'
import { type Job, type Tree, type Move, outline, advance, ranges, holes } from './tree'

// Counterfactual traversal, one own hand at a time. The opponent's probability
// vector is kept intact until after each own action is evaluated. Never use a
// separate maximizer for each hidden opponent hand.
type Branch = {
  key: string
  move: Move
  children: (Branch | null)[]
  matched: number[]
  reg: Float64Array
  avg: Float64Array
}
export function study(q: Job, source?: Tree, progress?: (i: number) => void): Tree {
  const layout = outline(q)
  const nodes = source?.nodes ?? layout.nodes,
    rs = ranges(q)
  if (!source && (layout.cells > 2300000 || layout.visits * q.steps > 380000000))
    throw Error('超出手机试算规模，请减少迭代、尺度或改用电脑导出求解。')
  if (layout.visits > 22000000) throw Error('组合过多，无法在浏览器中复核。')
  const nSeats = rs.map((h) => h.length),
    hands = rs.map((s) => s.map(holes))
  const remain = 5 - q.board.length
  const buffers = Array.from({ length: 24 }, () => new Float64Array(Math.max(...nSeats)))
  const deckSize = 52,
    slots = deckSize ** remain
  const legal = new Map<number, number[]>()
  const signs = new Float64Array(slots * nSeats[0] * nSeats[1])
  let deals = 0
  const cards = new Set(q.board)
  function precompute(index: number, depth: number) {
    if (depth < remain) {
      const valid: number[] = []
      legal.set(depth * 3000 + index, valid)
      deck.forEach((c, id) => {
        if (!cards.has(c)) {
          cards.add(c)
          valid.push(id)
          precompute(index * deckSize + id, depth + 1)
          cards.delete(c)
        }
      })
      return
    }
    const board = Array.from(cards)
    const scores = hands.map((hs) =>
      hs.map((h) => (h.some((c) => cards.has(c)) ? null : evaluate7([...board, ...h]))),
    )
    for (let i = 0; i < nSeats[0]; i++)
      for (let j = 0; j < nSeats[1]; j++) {
        const a = scores[0][i],
          b = scores[1][j]
        if (a != null && b != null) signs[(index * nSeats[0] + i) * nSeats[1] + j] = Math.sign(a - b)
      }
  }
  precompute(0, 0)
  const accum = signs
  // If all in, no more actions: average over all legal outstanding cards.
  const allins = Array.from({ length: remain }, (_, d) => new Float64Array(52 ** d * nSeats[0] * nSeats[1]))
  for (let k = 0; k < signs.length; k++) {
    for (let d = 0; d < remain; d++) {
      const stride = nSeats[0] * nSeats[1],
        offset = Math.floor(k / stride / 52 ** (remain - d)) * stride + (k % stride)
      allins[d][offset] += signs[k] / (remain - d === 2 ? 1980 : 44)
    }
  }
  const list: Branch[] = []
  function compile(key: string): Branch | null {
    const m = nodes[key]
    if (!m) return null
    const length = 52 ** m.depth * nSeats[m.seat] * m.actions.length
    if (!source) m.p = new Float64Array(length).fill(1 / m.actions.length)
    const b: Branch = {
      key,
      move: m,
      children: m.actions.map((_, i) => compile(key + i)),
      matched: m.actions.map((a) => Math.min(...advance(m, a)) + q.pot / 2),
      reg: new Float64Array(source ? 0 : length),
      avg: new Float64Array(source ? 0 : length),
    }
    list.push(b)
    return b
  }
  const root = compile('t')!
  const byCard = hands.map((hs) => hs.map((h) => new Set(h.map((c) => deck.indexOf(c)))))
  const init = hands.map((hs, seat) =>
    hs.map((h) => Float64Array.from(hands[1 - seat].map((o) => Number(!h.some((c) => o.includes(c)))))),
  )
  for (const r of init[0]) deals += r.reduce((a, v) => a + v, 0)
  let hero = 0,
    h = 0,
    opp = 1,
    it = 0,
    best = false,
    evaluate = false
  function walk(b: Branch, index: number, reach: Float64Array, own: number, level: number): number {
    const m = b.move,
      actor = m.seat,
      mine = actor === hero,
      N = m.actions.length,
      otherN = nSeats[opp]
    const off = (index * nSeats[actor] + (mine ? h : 0)) * N
    let value = best && mine ? -Infinity : 0
    // The opponent reach vector includes card probabilities. Own reach is
    // constant across these hidden hands, so only tests whether we got here.
    let mass = 0
    if (mine && evaluate && own > 0) {
      for (let k = 0; k < otherN; k++) mass += reach[k]
    }
    for (let j = 0; j < N; j++) {
      let r = reach
      if (!mine) {
        r = buffers[level]
        for (let k = 0; k < otherN; k++) r[k] = reach[k] * m.p[off + k * N + j]
      }
      const eps = mine ? m.p[off + j] : 1
      const child = b.children[j]
      let payoff = 0
      if (!child) {
        const fold = m.actions[j] === 'f'
        const signTable = m.depth === remain ? accum : allins[m.depth]
        for (let k = 0; k < otherN; k++) {
          if (!r[k]) continue
          const sign = fold
            ? mine
              ? -1
              : 1
            : hero === 0
              ? signTable[(index * nSeats[0] + h) * nSeats[1] + k]
              : -signTable[(index * nSeats[0] + k) * nSeats[1] + h]
          payoff += r[k] * sign * b.matched[j]
        }
      } else if (child.move.depth === m.depth) payoff = walk(child, index, r, own * eps, level + 1)
      else {
        const tmp = buffers[level + 1],
          denom = 48 - q.board.length - m.depth
        for (const id of legal.get(m.depth * 3000 + index)!) {
          if (byCard[hero][h].has(id)) continue
          for (let k = 0; k < otherN; k++) tmp[k] = byCard[opp][k].has(id) ? 0 : r[k] / denom
          payoff += walk(child, index * 52 + id, tmp, own * eps, level + 2)
        }
      }
      if (best && mine) value = Math.max(value, payoff)
      else value += payoff * eps
      if (mine && evaluate && mass > 0) {
        // Exclude sunk cost: fold is zero, not -(half pot + previous investment).
        m.q![off + j] = m.actions[j] === 'f' ? 0 : payoff / mass + q.pot / 2 + m.paid[actor]
      }
      if (mine && !best && !evaluate) {
        b.avg[off + j] += it * own * eps
        b.reg[off + j] += payoff
      }
    }
    if (mine && !best && !evaluate) {
      let mass = 0
      for (let j = 0; j < N; j++) mass += b.reg[off + j] = Math.max(0, b.reg[off + j] - value)
      for (let j = 0; j < N; j++) m.p[off + j] = mass ? b.reg[off + j] / mass : 1 / N
    }
    return value
  }
  function traverse() {
    let total = 0
    for (hero = 0; hero < 2; hero++) {
      opp = 1 - hero
      for (h = 0; h < nSeats[hero]; h++) total += walk(root, 0, init[hero][h], 1, 0)
    }
    return total / deals
  }
  const checkpoints: NonNullable<Tree['checkpoints']> = []
  const points = [Math.floor(q.steps / 4), Math.floor(q.steps / 2), q.steps]
  function snapshot() {
    // Read averages without perturbing the current policy used by training.
    const profile: Record<string, Move> = {}
    for (const b of list) {
      const m = nodes[b.key],
        n = m.actions.length
      const p = source ? m.p : new Float64Array(m.p.length)
      if (!source) {
        for (let i = 0; i < p.length; i += n) {
          let sum = 0
          for (let j = 0; j < n; j++) sum += b.avg[i + j]
          for (let j = 0; j < n; j++) p[i + j] = sum ? b.avg[i + j] / sum : 1 / n
        }
      }
      profile[b.key] = b.move = { ...m, p, q: new Float64Array(p.length).fill(NaN) }
    }
    best = true
    const reportedGap = Math.max(0, (100 * traverse()) / q.pot)
    best = false
    evaluate = true
    traverse()
    evaluate = false
    for (const b of list) b.move = nodes[b.key]
    return { nodes: profile, reportedGap }
  }
  if (source) return { request: q, ...snapshot() }
  for (it = 1; it <= q.steps; it++) {
    traverse()
    if (it % Math.max(1, Math.floor(q.steps / 100)) === 0) progress?.(it)
    if (it === points[0] || it === points[1]) checkpoints.push({ step: it, ...snapshot() })
  }
  return { request: q, ...snapshot(), checkpoints }
}
