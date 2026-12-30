import test from 'node:test'
import assert from 'node:assert/strict'
import { deepGames, graded, reference, bank } from './evPractice'
import { audit, score, validMatch, canGrade, cut, situation } from './evLogic'
import data from './analysis17.json'
test('1.7 位置权重完整，下注菜单、筹码上限和发牌计数逐一检查', () => {
  assert.equal(deepGames.length, 6)
  for (const [i, n] of [100, 200].entries()) {
    const gs = deepGames.filter((g) => g.depth === n)
    const g = gs.find((g) => g.mode === 'depth')!
    assert.equal(g.seats?.join(), 'UTG,BB')
    assert.deepEqual([g.ip.length, g.oop.length, g.pairs], i ? [174, 316, 48904] : [174, 293, 44996])
    assert.equal(g.stack, (n - 11) * 4)
    assert.deepEqual(g.counts, i ? [4410, 1013320, 114413040] : [3736, 658470, 61588894])
    assert.equal(g.reviewed?.streets?.[2].low, g.counts![2])
    assert.equal(g.osSteps?.length, 3)
    const main = graded.filter((e) => e.game === g)
    if (Math.max(g.ts.at(-1)!.nash, g.os.at(-1)!.nash) <= 0.09) assert.ok(main.length > 0)
    else assert.equal(main.length, 0)
    assert.equal(gs.length, 3)
    for (const x of gs) {
      assert.ok(validMatch(x), x.id)
      assert.equal(validMatch({ ...x, stack: x.stack + 1 }), false)
      assert.equal(validMatch({ ...x, depth: n === 100 ? 200 : 100 }), false)
      assert.equal(validMatch({ ...x, raises: [[100]].concat(x.raises) }), false)
      for (const s of x.spots) {
        const e = bank.get(x.id + '-' + s.id)!
        assert.equal(audit(e).level, s.status, e.id)
        assert.deepEqual(situation(e).legal, s.actions)
        if (x.mode === 'resolve') {
          assert.ok(s.original!.every((z) => z.reach > 0 && z.reach < cut.reach))
          assert.equal(x.parent, 'ts' + g.steps.at(-1))
          assert.equal(x.alternate!.parent, 'os' + g.osSteps!.at(-1))
          assert.equal(x.board.length, s.board.length)
        }
      }
    }
  }
})
test('1.7 修改检查点、对手后验或条件输入会撤销量化判分', () => {
  const main = graded.find((e) => e.game.mode === 'depth')!
  const conditional = graded.find((e) => e.game.mode === 'resolve')!
  const row = structuredClone(main)
  row.game.osSteps![1] = row.game.osSteps![0]
  assert.equal(audit(row).level, 'invalid')
  const changed = structuredClone(main)
  changed.spot.opponentTV = 0.10001
  assert.equal(audit(changed).level, 'posterior')
  assert.equal(score(changed, 0)?.points, null)
  delete changed.spot.opponentTV
  assert.equal(audit(changed).level, 'invalid')
  const alt = structuredClone(conditional)
  alt.spot.alt!.os[1].reach = 1e-9
  assert.equal(audit(alt).level, 'sensitive')
  assert.equal(score(alt, 0)?.points, null)
  alt.spot.original![1].reach = 0.01
  assert.equal(audit(alt).level, 'invalid')
  assert.ok(reference.some((e) => e.game.mode === 'resolve' && !canGrade(e)))
})
test('1.7 逐街分母与三次连续下注的路径概率守恒，按手牌权益分档', () => {
  for (const p of data.panels)
    for (const x of [...p.ts, ...p.os]) {
      const eq = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8)
      eq(
        x.lead.reduce((a, b) => a + b),
        1,
      )
      eq(x.barrels[1].net, x.triple[1].mass)
      for (const y of [...x.barrels, ...x.xr]) eq(y.net, y.mass * y.rate)
      for (const y of [...x.river, ...x.triple]) eq(y.extreme + y.bins[1], 1)
      for (const [j, v] of x.xr.entries()) assert.ok(v.mass <= x.faced[j] + 1e-10)
      assert.equal(x.riverSizing[0].amount, p.depth === 100 ? 226 : 350)
      assert.equal(x.riverSizing[0].raiseAllowed, p.depth === 200)
      eq(x.root.upper - x.root.lower, x.root.nash)
    }
})
