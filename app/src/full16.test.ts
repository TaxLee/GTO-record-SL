import test from 'node:test'
import assert from 'node:assert/strict'
import { graded, reference, fullGames, games } from './evPractice'
import { audit, cut, score, situation, validMatch, type Match } from './evLogic'

const [g, r] = fullGames
const picked = (m: Match) => graded.filter((e) => e.game === m)
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
test('F40 与仅翻牌组逐组合对齐，完整树总数与逐街筛查一致', () => {
  const u = games.find((x) => x.id === 'U40')!
  for (const key of ['ip', 'oop', 'wip', 'woop', 'pot', 'stack', 'scenario', 'board', 'pairs'] as const)
    assert.deepEqual(g[key], u[key], key)
  assert.deepEqual(g.bets[0], u.bets[0])
  assert.deepEqual(g.raises[0], u.raises[0])
  assert.ok(validMatch(g) && validMatch(r))
  assert.equal(g.pairs * 45 * 44, 64254960)
  assert.equal(g.infosets, 13510320)
  const detail = g.reviewed!.streets!
  assert.deepEqual(
    detail.map((z) => Object.values(z).reduce((a, b) => a + b, 0)),
    g.counts,
  )
  assert.equal(detail[2].low, g.counts![2])
  assert.equal(detail[2].pass, 0)
  assert.ok([3, 4].every((n) => picked(g).some((e) => e.spot.board.length === n)))
  for (const e of picked(g)) {
    const check = audit(e)
    assert.ok(check.gap <= cut.gap && check.reach >= cut.reach - 1e-10)
    assert.equal(check.level, 'pass')
    assert.deepEqual(situation(e).legal, e.spot.actions)
  }
  const bad = structuredClone(picked(g)[0])
  bad.spot.os.at(-1)!.reach = 1e-8
  assert.equal(audit(bad).level, 'low')
  assert.equal(score(bad, 0)!.points, null)
})
test('同树翻牌比较保留各自到达率与双边最佳回应区间，支付总和等于起始池', () => {
  for (const [i, m] of g.matched!.entries()) {
    const t = (i ? g.os : g.ts).at(-1)!
    close(m.ipOpen, t.ip)
    assert.ok(m.lowerDelta <= m.delta && m.delta <= m.upperDelta && m.upperDelta < 0)
    assert.equal(m.nodes.length, 10)
    const start = m.nodes[0]
    close(start.probClosed, 1)
    close(start.probOpen, 1)
    for (const q of m.nodes) {
      for (const group of [q.fClosed, q.fOpen]) {
        close(
          group.reduce((s, x) => s + x),
          1,
        )
        assert.equal(group.length, q.actions.length)
      }
    }
    for (const [n, x] of start.actions.entries()) {
      const next = m.nodes.find((y) => y.history.length === 1 && y.history[0] === x)!
      close(next.probOpen, start.fOpen[n])
      close(next.probClosed, start.fClosed[n])
    }
  }
  for (const field of ['tsIP_osOOP', 'osIP_tsOOP'] as const) {
    const v = g.metrics.at(-1)![field]
    const [a, b] = field === 'tsIP_osOOP' ? [g.ts, g.os] : [g.os, g.ts]
    assert.ok(v >= a.at(-1)!.ip - a.at(-1)!.nash - 1e-8 && v <= b.at(-1)!.ip + b.at(-1)!.nash + 1e-8)
  }
})
test('河牌复算不回写原树，独立输入、误差上界、容差和损失均能阻止计分', () => {
  assert.equal(r.pairs, 28362)
  assert.ok(r.before![0].nash > r.ts.at(-1)!.nash)
  assert.ok(r.before![1].nash > r.alternate!.os.at(-1)!.nash)
  assert.ok(r.reviewed!.passed < r.reviewed!.nominal!)
  assert.ok(picked(r).length >= 20)
  for (const e of picked(r)) {
    assert.ok(e.spot.original!.every((y) => y.reach < cut.reach))
    assert.ok(e.spot.alt!.ts.slice(-3).every((y) => y.reach >= cut.reach - 1e-10))
    assert.equal(e.spot.board.length, 5)
    assert.equal(audit(e).level, 'pass')
    e.spot.actions.forEach((_, j) => assert.ok(score(e, j)!.points != null))
  }
  const sensitive = reference.filter((e) => e.game === r && audit(e).level === 'sensitive')
  assert.ok(sensitive.length)
  for (const e of sensitive) assert.equal(score(e, 0)!.points, null)
  const e = structuredClone(picked(r)[0])
  e.spot.alt!.ts.at(-1)!.reach = 0
  assert.equal(audit(e).level, 'sensitive')
  assert.equal(score(e, 0)!.points, null)
  delete e.spot.alt
  assert.equal(score(e, 0), null)
  assert.equal(validMatch({ ...r, stack: 87 }), false)
  const malformed = structuredClone(picked(r)[1])
  malformed.game.alternate!.os.at(-1)!.nash = 1
  assert.equal(score(malformed, 0)!.points, null)
})
test('完整三街题先复核精度轨迹，旧算术超出 1% 的 AA 仅供观察', () => {
  const e = reference.find((x) => x.game === g && x.spot.hand === 'AsAc' && x.spot.status === 'precision')!
  assert.equal(audit(e).level, 'precision')
  assert.equal(score(e, 1)!.points, null)
  const z = structuredClone(picked(g)[0])
  delete z.spot.precision
  assert.equal(score(z, 0), null)
})
