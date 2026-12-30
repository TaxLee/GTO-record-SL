import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { exampleJob, outline, trace, unpack, validateJob, type Job, type Tree } from './tree'
import { study } from './treeCFR'

const near = (a: number, b: number, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b} by at least ${eps}`)
const read = (flop: boolean) =>
  JSON.parse(
    readFileSync(new URL(flop ? '../public/flop.json' : '../public/turn.json', import.meta.url), 'utf8'),
  )
const river = (bet = 50): Job => ({
  ...exampleJob(false),
  board: ['Qh', '8s', '6s', '2c', '7h'],
  pot: 280,
  stack: 860,
  oop: ['KdQd'],
  bets: [bet],
  raises: [],
  steps: 6000,
})

// Create a deterministic policy, independent of CFR+, for exact best-response tests.
function pure(q: Job, aggressive: boolean): Tree {
  const { nodes } = outline(q)
  for (const m of Object.values(nodes)) {
    const n = m.actions.length
    const count = 52 ** m.depth * (m.seat ? q.oop : q.ip).length
    m.p = new Float64Array(n * count)
    const a = aggressive && m.actions[0] === 'x' ? 1 : 0
    for (let i = 0; i < count; i++) m.p[i * n + a] = 1
  }
  return { request: q, reportedGap: 0, nodes }
}

test('tree: bet, check-raise, re-raise and stack cap use incremental chips', () => {
  const q = exampleJob(false)
  const t = pure(q, false)
  assert.deepEqual(t.nodes.t.actions, ['x', 'b40', 'b90'])
  assert.deepEqual(t.nodes.t01.actions, ['c', 'r120', 'r200', 'f'])
  assert.deepEqual(t.nodes.t011.actions, ['c', 'r224', 'r260', 'f'])
  const p = trace(t, ['x', 'b40', 'r120', 'r224'])
  assert.deepEqual(p.paid, [264, 120])
  assert.equal(p.pot, 504)
  assert.deepEqual(p.m?.actions, ['c', 'r180', 'f'])
  const all = trace(t, ['x', 'b40', 'r120', 'r224', 'r180', 'c'])
  assert.deepEqual(all.paid, [300, 300])
  assert.equal(all.pot, 720)
  assert.equal(all.left, 0)
  assert.ok(all.end)
  assert.deepEqual(trace(t, ['x', 'b40', 'c']).paid, [40, 40])
  assert.equal(trace(t, ['x', 'b40', 'c']).pot, 200)
})

test('tree: rejects collisions, duplicate pairs, invalid sizing and invalid streets', () => {
  const q = exampleJob(false)
  for (const bad of [
    { board: ['Qh', '8s', '6s', 'Qh'] },
    { ip: ['AsQs', 'QsAs'] },
    { ip: ['QhQs'] },
    { ip: ['KdAs'], oop: ['KdQd'] },
    { steps: 4 },
    { raises: [25] },
    { bets: [75, 33] },
    { stack: 1.2 },
    { pot: 9 },
    { bets: [] },
    { bets: [NaN] },
  ])
    assert.throws(() => validateJob({ ...q, ...bad }))
})

test('trace: card removal conditions the two ranges, including cards held in every deal', () => {
  const q = exampleJob(false)
  const t = pure(q, false)
  const p = trace(t, ['x', 'x', 'As', 'x'])
  assert.equal(p.pairCount, 2)
  assert.deepEqual(
    p.hands.map((h) => h.h),
    ['JsTs'],
  )
  near(p.hands[0].weight, 1)
  assert.throws(() => trace(t, ['x', 'x', 'Qh']))
  const blocked = pure({ ...q, ip: ['AsQs', 'AsTs'] }, false)
  assert.ok(!trace(blocked, ['x', 'x']).cards.includes('As'))
  assert.throws(() => trace(blocked, ['x', 'x', 'As']))
  near(trace(t, ['b40']).reach, 0)
})

test('CFR+: three polar river games approach the analytic IP bluff and OOP call frequencies', () => {
  for (const b of [50, 100, 150]) {
    const q = river(b)
    const t = study(q)
    const size = 'b' + (q.pot * b) / 100
    const ip = trace(t, ['x'])
    const oop = trace(t, ['x', size])
    near(trace(t, []).mix[0], 1, 1e-5)
    near(ip.hands[0].freq[1], 1, 1e-5)
    near(ip.hands[1].freq[1], b / (100 + b), 3e-4)
    near(oop.hands[0].freq[0], 100 / (100 + b), 3e-4)
    assert.ok(t.reportedGap < 0.02)
  }
})

test('best response sums over hidden hands before maximizing, excluding a blocked deal', () => {
  const q = { ...river(33), pot: 101, stack: 85, ip: ['AsQs', 'JsTs', 'KdQc'], oop: ['KdQd', '8d8c'] }
  const t = pure(q, false)
  const checkO = [0.6, 0.9],
    callO = [0.2, 0.7],
    checkI = [0.1, 0.3, 0.8],
    callI = [0.7, 0.1, 0.45]
  for (const [key, rows] of Object.entries({ t: checkO, t0: checkI, t01: callO, t1: callI }))
    t.nodes[key].p = Float64Array.from(rows.flatMap((x) => [x, 1 - x]))
  // KdQc cannot meet KdQd. Each other pair is equally likely.
  const pairs = [
    [0, 0, 1],
    [0, 1, -1],
    [1, 0, -1],
    [1, 1, -1],
    [2, 1, -1],
  ]
  const policies = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ]
  const h = q.pot / 2
  function payoff(sign: number, xI: number, cI: number, xO: number, cO: number) {
    const called = sign * (h + 33)
    return (
      xO * (xI * sign * h + (1 - xI) * (cO * called + (1 - cO) * h)) + (1 - xO) * (cI * called - (1 - cI) * h)
    )
  }
  const ip = q.ip.map((_, i) =>
    Math.max(
      ...policies.map(([x, c]) =>
        pairs.reduce((s, [u, j, sign]) => s + (i === u ? payoff(sign, x, c, checkO[j], callO[j]) : 0), 0),
      ),
    ),
  )
  const oop = q.oop.map((_, j) =>
    Math.min(
      ...policies.map(([x, c]) =>
        pairs.reduce((s, [i, v, sign]) => s + (j === v ? payoff(sign, checkI[i], callI[i], x, c) : 0), 0),
      ),
    ),
  )
  const sum = (a: number[]) => a.reduce((s, x) => s + x, 0)
  near(study(q, t).reportedGap, (100 * (sum(ip) - sum(oop))) / (pairs.length * q.pot))
  const p = trace(t, ['x'])
  near(p.hands[2].weight, 0.9 / (2 * 0.6 + 3 * 0.9))
})

test('all-in: two sizes collapse into one and every ordered runout is weighted once', () => {
  // AsQs vs KdQd, independently enumerated with treys.
  // Flop 1824 wins, 132 losses, 24 ties. Turn 42 wins and 2 losses.
  for (const flop of [true, false]) {
    const q = { ...exampleJob(flop), ip: ['AsQs'], oop: ['KdQd'], bets: [50, 100], raises: [], stack: 60 }
    const t = pure(q, true)
    assert.deepEqual(t.nodes.t.actions, ['x', 'b60'])
    const expectation = flop ? (1824 - 132) / 1980 : (42 - 2) / 44
    // Against a forced shove IP calls. Against IP shoving/calling OOP can check-fold.
    near(study(q, t).reportedGap, 100 * (expectation - 0.5))
  }
})

test('board plays: both checking and always calling is an equilibrium on a public royal flush', () => {
  const q = { ...river(), board: ['As', 'Ks', 'Qs', 'Js', 'Ts'], ip: ['2h3c'], oop: ['3d4c'] }
  near(study(q, pure(q, false)).reportedGap, 0)
})

test('local turn CFR+ handles dead cards, odd pot, repeated raises and an unequal range size', () => {
  const q = {
    ...exampleJob(false),
    pot: 101,
    stack: 178,
    ip: ['AsQs', 'JsTs', 'KdQc'],
    bets: [33],
    raises: [40],
    steps: 120,
  }
  const t = study(q)
  // Independent NumPy/treys evaluation after quantizing this local policy to uint16.
  near(t.reportedGap, 0.288342486231, 0.002)
  near(study(q, t).reportedGap, t.reportedGap)
  assert.equal(trace(t, []).pairCount, 5)
})

test('local flop CFR+ evaluates a 45 × 44 deck with one all-in size on all streets', () => {
  const q = { ...exampleJob(true), bets: [50], raises: [], stack: 60, steps: 40 }
  const t = study(q)
  near(t.reportedGap, 0.04636254162, 0.002)
  near(study(q, t).reportedGap, t.reportedGap)
})

test('compact strategies: exact independent full-deck best-response values, ignoring claimed gap', () => {
  for (const flop of [true, false]) {
    const q = exampleJob(flop)
    const raw = read(flop)
    raw.reportedGap = 999
    const t = unpack(raw, q)
    assert.equal(Object.keys(t.nodes).length, flop ? 154 : 132)
    // solver/check_profile.py, evaluated on the actual uint16 files.
    near(study(q, t).reportedGap, flop ? 0.06379865951412267 : 0.023541930495885783)
    near(
      trace(t, []).mix.reduce((s, p) => s + p, 0),
      1,
    )
  }
})

test('compact strategies reject changed requests, missing nodes, malformed CDF and truncated data', () => {
  const q = exampleJob(false)
  assert.throws(() => unpack(read(false), { ...q, steps: q.steps + 1 }))
  assert.throws(() => unpack(read(false), { ...q, ip: q.ip.slice().reverse() }))
  const raw = read(false)
  delete raw.nodes.t0
  assert.throws(() => unpack(raw, q))
  const bytes = read(false)
  bytes.nodes.t[3] = Buffer.from([255, 255, 0, 0, 0, 0, 0, 0]).toString('base64')
  assert.throws(() => unpack(bytes, q))
  bytes.nodes.t[3] = ''
  assert.throws(() => unpack(bytes, q))
})

import { pack } from './treeShelf'
test('saved strategies round-trip through compact JSON without storing names or accounts', () => {
  const q = exampleJob(false)
  const raw = read(false)
  assert.deepEqual(pack(unpack(raw)), raw)
  const sample = study({ ...q, steps: 30 })
  const saved = unpack(pack(sample))
  near(sample.reportedGap, study(saved.request, saved).reportedGap, 0.01)
})

import { diagnoseNode, reviewNode } from './treeReview'
import { deck } from './cards'

test('action Q uses current decision cost, fixed continuation, and the posterior at each action', () => {
  const q = river()
  const t = pure(q, false)
  // OOP check / IP pot fraction 50%. With equal prior, 1 and 1/3
  // betting frequencies make the catcher exactly indifferent to calling.
  t.nodes.t0.p = Float64Array.of(0, 1, 2 / 3, 1 / 3)
  // Downstream OOP responds with certainty. This is deliberately not a BR.
  t.nodes.t01.p = Float64Array.of(1, 0)
  const u = study(q, t)
  const h = trace(u, ['x']).hands
  near(h[0].ev![0], 280)
  near(h[0].ev![1], 420)
  near(h[1].ev![0], 0)
  near(h[1].ev![1], -140)
  const path = ['x', 'b140']
  const decision = trace(u, path)
  near(decision.hands[0].reach, 2 / 3)
  near(decision.hands[0].ev![0], 0)
  near(decision.hands[0].ev![1], 0)
  const row = reviewNode(u, path, decision.hands[0], decision.pot)
  assert.ok(row.issues.length > 0)
  assert.equal(row.rows.length, 1)
  assert.equal(row.diff, null)
  assert.ok(row.losses!.every((v) => v < 1e-9))
  // An impossible path has no conditional EV at all.
  const impossible = trace(u, ['b140'])
  assert.equal(impossible.hands[0].ev, null)
  assert.equal(reviewNode(u, ['b140'], impossible.hands[0], impossible.pot).losses, null)
})

test('action Q integrates blockers, all-ins, chance reach and ordered public cards', () => {
  for (const flop of [false, true]) {
    const q = { ...exampleJob(flop), ip: ['AsQs'], oop: ['KdQd'], bets: [50], raises: [], stack: 60 }
    const t = study(q, pure(q, true))
    const x = trace(t, ['b60']).hands[0]
    const eq = flop ? (1824 + 12) / 1980 : 42 / 44
    near(x.ev![0], 240 * eq - 60)
    near(x.ev![1], 0)
  }
  const q = exampleJob(true)
  const t = study(q, pure(q, false))
  const late = trace(t, ['x', 'x', '2c', 'x', 'x', '7h', 'x'])
  near(late.hands[0].reach, 0.5 / (45 * 44))
  near(late.hands[0].pathReach, 1)
  const only = trace(t, ['x', 'x', 'Qd', 'x', 'x', '7h', 'x'])
  near(only.hands[0].reach, 0.25 / (45 * 44))
  near(only.hands[0].ev![0], 0)
  near(only.hands[0].ev![1], -40)
})

test('mobile checkpoints match fresh solves exactly, ignore untrusted EV and leave exported strategy compact', () => {
  const q = { ...river(), steps: 120 }
  const t = study(q)
  const path = ['x', 'b140']
  const spot = trace(t, path)
  const review = reviewNode(t, path, spot.hands[0], spot.pot)
  assert.deepEqual(
    review.rows.map((e) => e.step),
    [30, 60, 120],
  )
  for (const check of review.rows.slice(0, 2)) {
    const fromScratch = study({ ...q, steps: check.step })
    near(check.gapPct, fromScratch.reportedGap)
    assert.deepEqual(check.hand, trace(fromScratch, path).hands[0])
  }
  const raw = { ...pack(t), reportedGap: 700, checkpoints: [{ step: 8 }], q: [300] }
  const imported = study(q, unpack(raw, q))
  assert.notEqual(imported.reportedGap, 700)
  assert.equal(imported.checkpoints, undefined)
  const hand = trace(imported, path).hands[0]
  assert.equal(reviewNode(imported, path, hand, spot.pot).diff, null)
  assert.ok(!('checkpoints' in pack(imported)))
  assert.equal(pack(imported).nodes.t.length, 4)
})

test('diagnostics separate unstable frequencies, unstable Q, low reach, missing data and ties', () => {
  const first = {
    step: 10,
    gapPct: 0.07,
    hand: { h: 'AsQs', reach: 0.01, pathReach: 0.1, weight: 0.5, ev: [45.2, 45], freq: [0.5, 0.5] },
  }
  const last = { ...first, step: 20 }
  const assess = (changes: Partial<typeof first.hand>) =>
    diagnoseNode([first, { ...last, hand: { ...first.hand, ...changes } }], 100)
  const stable = assess({})
  assert.equal(stable.issues.length, 0)
  near(stable.value!, 45.1)
  assert.ok(stable.losses!.every((x) => x <= stable.tolerance))
  assert.equal(assess({ reach: 1e-7 }).label, '到达率低')
  assert.ok(assess({ freq: [0.6, 0.4] }).issues.length)
  assert.ok(assess({ ev: [44, 45] }).issues.length)
  assert.equal(assess({ ev: [NaN, 45] }).losses, null)
  assert.equal(diagnoseNode([first, { ...last, gapPct: 2 }], 100).label, '误差偏高')
})

test('wide ranges support 8 / 16 / 48 combinations by street and respect unequal overlapping ranges', () => {
  for (const [size, board] of [
    [8, exampleJob(true).board],
    [16, exampleJob(false).board],
    [48, river().board],
  ] as const) {
    const cards = deck.filter((c) => !board.includes(c))
    const ip = [1, 2, 3].flatMap((step) => cards.map((c, i) => c + cards[(i + step) % cards.length]))
    const job = { ...river(), board, ip: ip.slice(0, size), oop: ip.slice(44, 44 + size) }
    validateJob(job)
    assert.throws(() => validateJob({ ...job, ip: ip.slice(0, size + 1) }))
    if (size === 48) {
      const u = study(job, pure(job, false))
      const v = trace(u, [])
      assert.ok(v.pairCount > 0 && v.pairCount < size * size)
      assert.ok(v.hands.every((h) => h.ev && h.ev.every(Number.isFinite)))
      near(
        v.hands.reduce((n, h) => n + h.reach, 0),
        1,
      )
      near(
        v.hands.reduce((n, h) => n + h.ev![0] * h.reach, 0) +
          trace(u, ['x']).hands.reduce((n, h) => n + h.ev![0] * h.reach, 0),
        job.pot,
      )
    }
  }
})
