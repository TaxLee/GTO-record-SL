import { deck, parseCards } from './cards'
export type Job = {
  format: 'pocket.tree.request.1'
  board: string[]
  pot: number
  stack: number
  ip: string[]
  oop: string[]
  bets: number[]
  raises: number[]
  steps: number
}
export type Move = {
  seat: number
  actions: string[]
  depth: number
  paid: number[]
  p: Float64Array
  q?: Float64Array
}
export type Tree = {
  request: Job
  reportedGap: number
  nodes: Record<string, Move>
  // Recomputed in the current process only. Files deliberately carry neither
  // EVs nor a convergence certificate. Quantization alters payoffs on reimport.
  checkpoints?: { step: number; reportedGap: number; nodes: Record<string, Move> }[]
}
export const maxHands = (boardLength: number) => (boardLength === 5 ? 48 : boardLength === 4 ? 16 : 8)
export const exampleJob = (flop: boolean): Job => ({
  format: 'pocket.tree.request.1',
  board: flop ? ['Qh', '8s', '6s'] : ['Qh', '8s', '6s', '2c'],
  pot: 120,
  stack: flop ? 150 : 300,
  ip: ['AsQs', 'JsTs'],
  oop: ['KdQd', '8d8c'],
  bets: [33.333333, 75],
  raises: [40, 80],
  steps: flop ? 401 : 2001,
})
export const holes = (s: string) => [s.slice(0, 2), s.slice(2)]
export function validateJob(q: Job) {
  if (
    q?.format !== 'pocket.tree.request.1' ||
    !Array.isArray(q.board) ||
    q.board.length < 3 ||
    q.board.length > 5 ||
    q.board.some((c) => !deck.includes(c)) ||
    new Set(q.board).size !== q.board.length
  )
    throw Error('请选择 3 至 5 张不同的公共牌。')
  if (
    ![q.pot, q.stack, q.steps].every((x) => Number.isInteger(x) && x > 0 && x <= 100000) ||
    q.pot < 10 ||
    q.steps < 5
  )
    throw Error('底池至少 10，后手至少 1，迭代至少 5，均为不超过 10 万的整数。')
  for (const range of [q.ip, q.oop]) {
    if (!Array.isArray(range) || !range.length || range.length > maxHands(q.board.length))
      throw Error('每个位置填写 1 至 ' + maxHands(q.board.length) + ' 组具体底牌。')
    const used = new Set()
    for (const h of range) {
      const c = parseCards(h)
      if (
        c?.length !== 2 ||
        c.join('') !== h ||
        new Set([...q.board, ...c]).size !== q.board.length + 2 ||
        used.has(c.slice().sort().join(''))
      )
        throw Error('底牌有重复或与公共牌冲突。')
      used.add(c.slice().sort().join(''))
    }
  }
  for (const [a, b] of [
    [q.ip, q.oop],
    [q.oop, q.ip],
  ])
    if (a.some((h) => !b.some((k) => new Set([...holes(h), ...holes(k)]).size === 4)))
      throw Error('部分底牌没有合法对手。')
  for (const s of [q.bets, q.raises])
    if (
      !Array.isArray(s) ||
      s.length > 2 ||
      (s === q.bets && !s.length) ||
      s.some(
        (v, i) => !Number.isFinite(v) || v < (s === q.bets ? 10 : 40) || v > 200 || (i > 0 && v <= s[i - 1]),
      )
    )
      throw Error('填写至多两档递增的百分比。下注 10–200，加注 40–200 或留空。')
}
export const ranges = (q: Job) => [q.ip, q.oop]
export function advance(m: Move, a: string) {
  const paid = m.paid.slice()
  if (a === 'c') paid[m.seat] = Math.max(...paid)
  if (a.startsWith('b') || a.startsWith('r')) paid[m.seat] += Number(a.slice(1))
  return paid
}
export function outline(q: Job) {
  validateJob(q)
  const nodes: Record<string, Move> = {}
  let cells = 0,
    visits = 0
  function create(path: string, seat: number, paid: number[], depth: number, raises: number) {
    const high = Math.max(...paid),
      diff = high - paid[seat]
    const sizes = (diff ? q.raises : q.bets).map((s) =>
      Math.min(q.stack - paid[seat], diff + Math.round((Math.fround(s) / 100) * (q.pot + 2 * high))),
    )
    const add = Array.from(new Set(sizes))
      .filter((n) => n > diff && raises < 4)
      .map((n) => (diff ? 'r' : 'b') + n)
    const actions = diff ? ['c', ...add, 'f'] : ['x', ...add]
    const move: Move = { seat, paid, actions, depth, p: new Float64Array(0) }
    nodes[path] = move
    const slots = 52 ** depth * ranges(q)[seat].length * actions.length
    cells += slots
    visits += slots * ranges(q)[1 - seat].length
    if (cells > 8500000) throw Error('行动树过大。请减少尺度、组合或从转牌起算。')
    actions.forEach((a, i) => {
      if (a === 'f') return
      const next = advance(move, a)
      if (a === 'c' || (a === 'x' && seat === 0)) {
        if (depth + q.board.length < 5 && next[0] < q.stack) create(path + i, 1, next, depth + 1, 0)
      } else create(path + i, 1 - seat, next, depth, raises + Number(a !== 'x'))
    })
  }
  create('t', 1, [0, 0], 0, 0)
  return { nodes, cells, visits }
}
export function unpack(raw: unknown, expected?: Job): Tree {
  const v = raw as {
    format: string
    request: Job
    reportedGap: number
    nodes: Record<string, [number, string[], number, string]>
  }
  if (v?.format !== 'pocket.tree.1' || !Number.isFinite(v.reportedGap) || v.reportedGap < -0.0001 || !v.nodes)
    throw Error('不是 Pocket 多街策略文件。')
  const q = v.request
  const { nodes } = outline(q)
  if (
    expected &&
    (Object.keys(expected) as (keyof Job)[]).some((k) => JSON.stringify(q[k]) !== JSON.stringify(expected[k]))
  )
    throw Error('结果与当前参数不一致，请核对牌面、范围顺序、尺度和迭代数。')
  if (Object.keys(nodes).length !== Object.keys(v.nodes).length) throw Error('决策树不完整或行动规则有差异。')
  for (const [key, m] of Object.entries(nodes)) {
    const data = v.nodes[key]
    if (
      !data ||
      data[0] !== m.seat ||
      JSON.stringify(data[1]) !== JSON.stringify(m.actions) ||
      data[2] !== m.depth ||
      typeof data[3] !== 'string'
    )
      throw Error('行动、位置或街次与请求不符。')
    const n = m.actions.length,
      count = 52 ** m.depth * ranges(q)[m.seat].length
    const bytes = atob(data[3])
    if (bytes.length !== count * (n - 1) * 2) throw Error('缺少策略数据。')
    m.p = new Float64Array(count * n)
    for (let i = 0, b = 0; i < m.p.length; i += n) {
      let before = 0
      for (let k = 0; k < n; k++) {
        const x = k === n - 1 ? 65535 : bytes.charCodeAt(b++) + bytes.charCodeAt(b++) * 256
        if (x < before) throw Error('行动概率无效。')
        m.p[i + k] = (x - before) / 65535
        before = x
      }
    }
  }
  return { request: q, reportedGap: v.reportedGap, nodes }
}
export function frequency(q: Job, m: Move, idx: number, runout: number) {
  const size = m.actions.length,
    offset = (runout * ranges(q)[m.seat].length + idx) * size
  return Array.from(m.p.subarray(offset, offset + size))
}
export const actionName = (a: string) =>
  a === 'x'
    ? '过牌'
    : a === 'f'
      ? '弃牌'
      : a === 'c'
        ? '跟注'
        : (a[0] === 'b' ? '下注 ' : '加注 +') + a.slice(1)
export function trace(t: Tree, steps: string[]) {
  const q = t.request,
    rs = ranges(q)
  let pairs = q.ip
    .flatMap((h, i) => q.oop.map((k, j) => ({ idx: [i, j], dead: [...holes(h), ...holes(k)], w: 1 })))
    .filter((p) => new Set(p.dead).size === 4)
  const base = pairs.length
  const board = q.board.slice(),
    history: string[] = []
  let key = 't',
    runout = 0,
    paid = [0, 0],
    end = ''
  for (const s of steps) {
    const m = t.nodes[key]
    if (!m) throw Error('已到达终点。')
    if (m.depth > board.length - q.board.length) {
      if (!deck.includes(s) || board.includes(s)) throw Error('无效发牌。')
      board.push(s)
      pairs = pairs.filter((p) => !p.dead.includes(s))
      if (!pairs.length) throw Error('没有合法的底牌配对。')
      runout = runout * 52 + deck.indexOf(s)
      history.push(s)
      continue
    }
    const index = m.actions.indexOf(s)
    if (index < 0) throw Error('无效路径。')
    for (const p of pairs) p.w *= frequency(q, m, p.idx[m.seat], runout)[index]
    paid = advance(m, s)
    history.push((m.seat ? 'OOP ' : 'IP ') + actionName(s))
    key += index
    if (s === 'f') paid = [Math.min(...paid), Math.min(...paid)]
    if (!t.nodes[key])
      end =
        s === 'f'
          ? (m.seat ? '后位' : '前位') + '赢得底池'
          : board.length === 5
            ? '进入摊牌'
            : '双方全下，发完剩余公共牌'
  }
  const m: Move | undefined = t.nodes[key]
  const chance = !!m && m.depth > board.length - q.board.length
  const cards = chance ? deck.filter((c) => !board.includes(c) && pairs.some((p) => !p.dead.includes(c))) : []
  const mass = pairs.reduce((s, p) => s + p.w, 0)
  const player = m?.seat ?? 0
  const issued = board.length - q.board.length
  const chanceDenom = issued === 2 ? 45 * 44 : issued === 1 ? 48 - q.board.length : 1
  const hands =
    !m || chance
      ? []
      : rs[player].flatMap((h, i) => {
          const possible = pairs.filter((p) => p.idx[player] === i)
          if (!possible.length) return []
          const sum = possible.reduce((s, v) => s + v.w, 0)
          const off = (runout * rs[player].length + i) * m.actions.length
          const values = sum > 0 && m.q ? Array.from(m.q.subarray(off, off + m.actions.length)) : []
          return [
            {
              h,
              weight: sum / (mass || 1),
              reach: sum / base / chanceDenom,
              pathReach: sum / possible.length,
              freq: frequency(q, m, i, runout),
              ev: values.length === m.actions.length && values.every(Number.isFinite) ? values : null,
            },
          ]
        })
  return {
    key,
    m,
    history,
    paid,
    board,
    cards,
    player,
    hands,
    end,
    reach: mass / pairs.length,
    pairCount: pairs.length,
    base,
    pot: q.pot + paid[0] + paid[1],
    left: q.stack - Math.max(...paid),
    mix: m?.actions.map((_, j) => hands.reduce((s, h) => s + h.weight * h.freq[j], 0)) ?? [],
  }
}
