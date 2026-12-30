import test from 'node:test'
import assert from 'node:assert/strict'
import { audit, canGrade, score, situation, validMatch, validSpot, loss, two, cut } from './evLogic'
import {
  additions,
  exercises,
  games,
  graded,
  reference,
  restore,
  nextSet,
  answer,
  advanceEv,
  summarize,
  planned,
  bank,
} from './evPractice'
import { evaluate7 } from './equity'
import source from './evData.json'
const near = (a: number, b: number, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, [a, b].join(' vs '))
test('逐行检查所有牌面、冲突配对、信息集、行动菜单、策略、后验和 EV', () => {
  assert.equal(games.length, source.length + additions.length)
  assert.equal(
    exercises.length,
    games.reduce((a, g) => a + g.spots.length, 0),
  )
  assert.equal(exercises.length, bank.size)
  for (const g of games) {
    assert.ok(validMatch(g))
    assert.ok(g.infosets >= g.spots.length)
    assert.equal(g.metrics.length, g.mode === 'depth' || g.mode === 'resolve' ? 1 : g.steps.length)
    if (g.linear && g.dcfr) {
      const pick = g.linear.at(-1)!.nash <= g.dcfr.at(-1)!.nash ? 'linear' : 'dcfr'
      assert.equal(g.tsEngine, pick)
      for (const [i, r] of g.ts.entries()) near(r.nash, g[pick]![i].nash)
    }
  }
  for (const e of exercises) {
    assert.ok(validSpot(e), e.id)
    const r = situation(e),
      s = e.spot
    assert.equal(r.names.length, s.actions.length)
    assert.ok(r.left > 0 && r.other >= 0)
    for (const [i, a] of s.actions.entries()) {
      const x = score(e, i)!
      assert.equal(x.points !== null, canGrade(e))
      if (x.points !== null) assert.ok(x.points >= 0 && x.points <= 100)
      if (a === 'f') near(s.ts.at(-1)!.q[i], 0)
    }
  }
  assert.ok(graded.length > 5 && reference.length > 0)
})
test('按实际后验和七张牌力独立复核河牌跟注与过牌摊牌的行动 EV', () => {
  let count = 0
  for (const e of exercises) {
    const s = e.spot
    if (s.board.length !== 5 || !s.post) continue
    const { due } = situation(e)
    if (!due && s.seat === 'OOP') continue
    const a = s.actions.indexOf(due ? 'c' : 'x')
    const my = evaluate7([...s.board, ...two(s.hand)])
    const opp = s.seat === 'IP' ? e.game.oop : e.game.ip
    let eq = 0
    s.post.forEach((p, i) => {
      if (p) eq += (p * (1 + Math.sign(my - evaluate7([...s.board, ...two(opp[i])])))) / 2
    })
    near(s.ts.at(-1)!.q[a], eq * (s.pot + due) - due)
    count++
  }
  assert.ok(count > 0)
})
test('低频高 EV 和近似无差异行动同分，超差后按损失比例扣分，不能靠模仿频率得分', () => {
  const ex = structuredClone(graded.find((e) => !e.spot.history.length && e.spot.actions.length >= 2)!)
  const s = ex.spot
  for (const r of [...s.os, ...s.ts]) {
    r.p = r.p.map((_, i) => Number(i === 0))
    r.q = r.q.map((_, i) => s.pot * (i === 0 ? 0.495 : 0.5))
  }
  assert.equal(score(ex, 1)?.points, 100)
  assert.equal(score(ex, 0)?.points, 100)
  for (const r of [...s.os, ...s.ts]) r.q[0] = s.pot * 0.445
  assert.equal(score(ex, 0)?.points, 80)
  for (const r of [...s.os, ...s.ts]) r.q[0] = 0
  assert.equal(score(ex, 0)?.points, 0)
  assert.throws(() => score(ex, -1))
})
test('没有检查点、零到达、全局未达标、时间漂移和跨引擎分歧都不能评分', () => {
  const e = () => structuredClone(graded[0])
  let x = e()
  x.spot.ts.pop()
  assert.equal(score(x, 0), null)
  x = e()
  x.spot.os.at(-1)!.reach = 0
  assert.equal(audit(x).level, 'low')
  x = e()
  x.game.ts.at(-1)!.nash = x.game.pot * 0.002
  assert.equal(audit(x).level, 'gap')
  x = e()
  x.spot.ts.at(-1)!.q[0] = NaN
  assert.equal(audit(x).level, 'invalid')
  x = e()
  const staticP = (j: number) => x.spot.actions.map((_, i) => +(i === j))
  for (const r of x.spot.ts) r.p = staticP(0)
  for (const r of x.spot.os) r.p = staticP(1)
  assert.equal(audit(x).level, 'conflict')
  x.spot.ts.at(-1)!.p = staticP(1)
  assert.equal(audit(x).level, 'unstable')
  for (const y of reference)
    for (const [i] of y.spot.actions.entries()) assert.equal(score(y, i)?.points, null)
})
test('LP 反例不受全局误差小、两套引擎给出相近跟注率的影响', () => {
  const e = reference.find((e) => e.game.id === 'anchor')!,
    r = audit(e)
  assert.ok(r.gap < cut.gap && r.crossTV < cut.tv)
  assert.equal(r.level, 'bound')
  near(e.spot.bounds!.min, 0.7532236, 1e-6)
  assert.equal(score(e, 0)?.points, null)
})
test('作答仅记一次，恢复进行中的练习，观察题不计错，重练后清除错题', () => {
  const e = graded.find((e) => e.spot.actions.some((a, i) => score(e, i)?.ok === false))!
  const a = e.spot.ts.at(-1)!,
    bad = a.q.indexOf(Math.min(...a.q)),
    good = a.q.indexOf(Math.max(...a.q))
  let s = nextSet({ log: [] }, '测试', [e.id, reference[0].id])
  s = answer(s, bad)
  assert.ok(loss(a, bad) > 0)
  assert.equal(answer(s, good), s)
  assert.deepEqual(restore(JSON.stringify(s)), s)
  s = answer(advanceEv(s), 0)
  assert.equal(summarize(s.log).count, 1)
  assert.equal(summarize(s.log).redo[0].e.id, e.id)
  s = answer(nextSet(s, '重练', [e.id]), good)
  assert.equal(summarize(s.log).redo.length, 0)
  assert.equal(restore('{').log.length, 0)
  assert.equal(restore('{"log":[null,{},{"id":"error"}]}').log.length, 0)
  assert.equal(restore(JSON.stringify({ log: s.log, round: { ...s.round, cursor: 6 } })).round, undefined)
  assert.equal(new Set(planned(graded, s, 6, () => 0.5)).size, 6)
})

test('四组扩展训练、完整翻牌首动、三级题库及抽样数能够对照', () => {
  const targets = games.filter((g) => !g.mode && g.id !== 'anchor')
  assert.deepEqual(
    targets.map((g) => [g.ip.length, g.oop.length, g.pairs]),
    [
      [6, 6, 30],
      [14, 14, 169],
      [32, 32, 916],
      [36, 36, 1105],
    ],
  )
  assert.equal(
    targets.reduce((v, g) => v + g.reviewed!.total, 0),
    19222,
  )
  assert.equal(
    targets.reduce((v, g) => v + g.reviewed!.passed, 0),
    1387,
  )
  assert.deepEqual(
    [3, 4, 5].map(
      (n) => exercises.filter((e) => !e.game.mode && canGrade(e) && e.spot.board.length === n).length,
    ),
    [4, 52, 72],
  )
  assert.equal(
    exercises.filter((e) => e.game.id === 'flopQ' && !canGrade(e) && !e.spot.history.length).length,
    6,
  )
  assert.equal(exercises.filter((e) => !e.game.mode && !canGrade(e)).length, 67)
  for (const g of targets) {
    assert.ok(g.ts.at(-1)!.nash < g.old!.nash)
    assert.ok(g.os.at(-1)!.nash / g.pot <= cut.gap)
    for (const x of g.metrics)
      for (const v of [x.tv, x.absQ, x.absV]) assert.equal(v.length, 6 - g.board.length)
  }
})
test('历史金额与 LP 边界缺失时停用题目，浮点表示误差不影响判定', () => {
  const e = structuredClone(graded.find((x) => x.game.id === 'turnK' && x.spot.history.join() === 'b60')!)
  e.spot.history[0] = 'b61'
  e.spot.pot++
  assert.equal(audit(e).level, 'invalid')
  const x = structuredClone(reference.find((x) => x.game.id === 'anchor')!)
  x.spot.bounds!.index = 3
  assert.equal(score(x, 0), null)
  delete x.spot.bounds
  assert.equal(score(x, 0), null)
  const z = structuredClone(graded.find((x) => x.spot.actions.length === 2)!)
  for (const t of [...z.spot.os, ...z.spot.ts]) {
    t.p = [0.5, 0.5]
    t.q = [0, 0]
  }
  z.spot.ts.at(-1)!.p = [0.47, 0.53]
  assert.equal(audit(z).level, 'pass')
  z.spot.ts.at(-1)!.p = [0.46999, 0.53001]
  assert.equal(audit(z).level, 'unstable')
})
test('连续观察超过 500 次仍保留计分和重练记录', () => {
  const e = graded.find((e) => e.spot.actions.some((a, i) => score(e, i)?.ok === false))!
  const choice = e.spot.actions.findIndex((a, i) => score(e, i)?.ok === false)
  const state = restore(
    JSON.stringify({ log: [{ id: e.id, choice }, ...Array(500).fill({ id: reference[0].id, choice: 0 })] }),
  )
  const next = answer(nextSet(state, '观察', [reference[0].id]), 0)
  assert.equal(next.log.length, 501)
  const summary = summarize(next.log)
  assert.equal(summary.count, 1)
  assert.equal(summary.redo[0].e.id, e.id)
})
