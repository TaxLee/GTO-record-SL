import test from 'node:test'
import assert from 'node:assert/strict'
import { additions, bank, games, exercises, graded, retired, reference } from './evPractice'
import { audit, canGrade, score, validMatch, cut, seatLabel, situation, two } from './evLogic'
import { parseScenario, geometry } from './preflop15.ts'
test('位置和原始权重覆盖所有入库组合，篡改权重、缺失底牌、错配底池会被拒绝', () => {
  for (const g of additions) {
    assert.ok(validMatch(g), g.id)
    if (!g.scenario) continue
    const g0 = geometry(parseScenario(g.scenario))
    assert.equal(seatLabel('IP', g), g0.ipSeat)
    assert.equal(seatLabel('OOP', g), g0.oopSeat)
    assert.equal(g0.pot * 4, g.pot)
    assert.equal(validMatch({ ...g, pot: g.pot + 1 }), false)
    assert.equal(validMatch({ ...g, wip: [g.wip![0] + 0.001, ...g.wip!.slice(1)] }), false)
    assert.equal(validMatch({ ...g, ip: g.ip.slice(1) }), false)
    assert.equal(validMatch({ ...g, seats: g.seats!.slice().reverse() }), false)
  }
})
test('Python 与浏览器逐个判定一致，同一翻牌历史只保留最新题，筛选后仍覆盖先手、后手和防守', () => {
  const fresh = exercises.filter((e) => e.game.mode)
  assert.equal(
    fresh.length,
    additions.reduce((n, g) => n + g.spots.length, 0),
  )
  const unique = new Set<string>()
  for (const e of [...graded, ...reference]) {
    const s = e.spot
    const id = [
      e.game.id === 'deepQ' ? 'flopQ' : e.game.id,
      s.board.join(''),
      s.seat,
      s.hand,
      s.history.join('-'),
    ].join(':')
    assert.ok(!unique.has(id), id)
    unique.add(id)
    if (e.game.mode) assert.equal(audit(e).level, s.status, e.id)
    assert.equal(retired(e), false)
  }
  for (const g of additions.filter((g) => g.mode === 'closed')) {
    const rows = graded.filter((e) => e.game === g)
    assert.ok(rows.length >= 30)
    assert.ok(rows.some((e) => !e.spot.history.length))
    assert.ok(rows.some((e) => situation(e).due > 0))
    assert.ok(rows.some((e) => e.spot.seat === 'IP'))
    assert.ok(g.reviewed!.passed >= rows.length)
  }
})
test('未行动时对手后验等于其翻前路径权重剔除阻断后重新归一化', () => {
  let n = 0
  for (const e of graded.filter((e) => e.game.scenario && !e.spot.history.length)) {
    const { game: g, spot: s } = e
    assert.equal(s.seat, 'OOP')
    const w = g.ip.map((h, i) => (two(h).some((c) => two(s.hand).includes(c)) ? 0 : g.wip![i]))
    const total = w.reduce((a, b) => a + b, 0)
    w.forEach((x, i) => assert.ok(Math.abs(x / total - s.post![i]) < 1e-8, e.id))
    n++
  }
  assert.ok(n > 5)
})
test('新增训练的三期六份结果必须一致，前一个区间大幅变化、单动损失漂移和容差跨界均停用', () => {
  const e = structuredClone(graded.find((e) => e.game.mode === 'closed' && !e.spot.history.length)!)
  const { spot: s } = e
  for (const x of [...s.ts, ...s.os]) {
    x.q = x.q.map((_, i) => s.pot * (0.3 - (i ? 0.01 : 0)))
    x.p = x.p.map((_, i) => +(i === 0))
  }
  assert.ok(canGrade(e))
  const pre = s.ts.at(-3)!
  pre.q[1] -= 0.006 * s.pot
  assert.equal(audit(e).level, 'unstable')
  assert.equal(score(e, 0)?.points, null)
  pre.q[1] = 0.295 * s.pot
  assert.equal(audit(e).level, 'border')
  pre.q[1] = 0.29 * s.pot
  pre.reach = cut.reach / 2
  assert.equal(audit(e).level, 'low')
})

import { latest, restore, summarize } from './evPractice'
test('1.4 旧翻牌保留原成绩，错题、未答与回访只导向相同决策的 3200 轮策略', () => {
  const old = exercises.filter(retired)
  assert.equal(old.length, 36)
  assert.equal(old.filter(canGrade).length, 4)
  for (const e of old) {
    assert.equal(latest(e).game.id, 'deepQ')
    assert.deepEqual(latest(e).spot.actions, e.spot.actions)
    if (canGrade(e)) assert.ok(canGrade(latest(e)))
  }
  const e = old.find((e) => canGrade(e) && e.spot.actions.some((_, j) => score(e, j)?.ok === false))!
  const choice = e.spot.actions.findIndex((_, j) => score(e, j)?.ok === false)
  const x = restore(
    JSON.stringify({
      log: [{ id: e.id, choice }],
      round: { title: '翻牌', ids: [e.id], cursor: 0, choices: [] },
    }),
  )
  assert.equal(x.log[0].id, e.id)
  const current = latest(e)
  assert.equal(x.round!.ids[0], current.id)
  assert.equal(summarize(x.log).redo[0].e.id, current.id)
  x.log.push({ id: current.id, choice: current.spot.actions.findIndex((_, j) => score(current, j)?.ok) })
  assert.equal(summarize(x.log).redo.length, 0)
  assert.equal(summarize(x.log).distinct, 1)
})
test('三街盲检与控制组分开，低到达和引擎分歧都不能判分', () => {
  const deep = games.find((g) => g.id === 'deepQ')!,
    m = games.find((g) => g.id === 'M40')!
  assert.equal(deep.reviewed?.passed, 11)
  assert.equal(deep.spots.filter((s) => s.status === 'low').length, 18)
  assert.equal(m.reviewed?.passed, 4)
  const c = m.control!.node!
  const hand = m.spots.find((s) => s.hand === c.hand && !s.history.length)!
  assert.equal(hand.actions[c.action], 'b68')
  assert.equal(hand.ts.at(-1)!.p[c.action], c.open)
  assert.equal(hand.os.at(-1)!.p[c.action], c.openOS)
  assert.ok(c.closed - c.open > 0.45 && c.closedOS - c.openOS > 0.45)
  assert.notEqual(hand.status, 'pass')
  assert.ok(!games.some((g) => g.id === 'M40C'))
  assert.ok(graded.filter((e) => e.game === m || e.game === deep).length === 15)
})

test('四棵完整范围树都按花色等价类去重，题库没有把三街比较例或已替换决策重复计分', () => {
  const closed = additions.filter((g) => g.mode === 'closed')
  assert.equal(closed.length, 4)
  assert.equal(
    closed.reduce((a, g) => a + g.pairs, 0),
    567357,
  )
  assert.equal(
    closed.reduce((a, g) => a + g.reviewed!.total, 0),
    27523,
  )
  assert.equal(
    closed.reduce((a, g) => a + g.reviewed!.passed, 0),
    2235,
  )
  for (const g of closed) {
    const rows = graded.filter((e) => e.game === g)
    assert.equal(rows.length, 64)
    const orbit = new Set<string>()
    const suits = 'shcd'.split('')
    function perm(xs: string[]): string[][] {
      return xs.length ? xs.flatMap((s) => perm(xs.filter((q) => q !== s)).map((p) => [s, ...p])) : [[]]
    }
    const rename = perm(suits)
      .map((p) => (c: string) => c[0] + p[suits.indexOf(c[1])])
      .filter((f) => g.board.map(f).sort().join() === g.board.slice().sort().join())
    for (const { spot: s } of rows) {
      const rep = rename.map((f) => two(s.hand).map(f).sort().join()).sort()[0]
      const key = s.seat + s.history.join('/') + rep
      assert.ok(!orbit.has(key), key)
      orbit.add(key)
    }
  }
  const legacy = (e: (typeof exercises)[number]) =>
    !['depth', 'resolve', 'full', 'conditional'].includes(e.game.mode || '')
  assert.deepEqual(
    [3, 4, 5].map((n) => graded.filter((e) => legacy(e) && e.spot.board.length === n).length),
    [271, 52, 72],
  )
  assert.equal(graded.filter(legacy).length, 395)
  assert.equal(reference.filter(legacy).length, 138)
})
