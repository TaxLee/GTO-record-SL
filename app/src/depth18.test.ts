import test from 'node:test'
import assert from 'node:assert/strict'
import { extendedGames, bank, graded, reference, restore } from './evPractice'
import { audit, score, situation, validMatch } from './evLogic'
import panel from './analysis18.json'

test('1.8 六期同树证据、原平均轨迹、逐手合法行动和历史隔离', () => {
  const [g] = extendedGames
  assert.equal(g.id, 'D200v18')
  assert.equal(extendedGames.length, 1)
  assert.ok(validMatch(g))
  assert.deepEqual(g.steps, [450, 600, 800])
  assert.deepEqual(g.osSteps, [1600, 2000, 2400])
  assert.deepEqual(g.ts, panel.ts.map(x => x.root))
  assert.deepEqual(g.os, panel.os.map(x => x.root))
  assert.ok(g.os[0].nash > .09 && g.os[2].nash <= .09 && g.ts[2].nash <= .09)
  assert.equal(g.osWeight, undefined)
  const fresh = graded.filter(e => e.game === g)
  assert.deepEqual([3,4,5].map(n => fresh.filter(e => e.spot.board.length === n).length), [48,72,0])
  assert.equal(fresh.length, g.spots.length)
  assert.equal(graded.length, 866)
  assert.equal(reference.length, 200)
  for (const e of fresh) {
    assert.equal(audit(e).level, 'pass')
    assert.deepEqual(situation(e).legal, e.spot.actions)
    for (const i of e.spot.actions.keys()) assert.ok(score(e, i)?.points != null)
  }
  const prior = reference.filter(e => e.game.id === 'D200')
  assert.equal(prior.length, 8)
  for (const e of prior) assert.equal(score(e, 0)?.points, null)
  const round = { ids: [prior[0].id, fresh[0].id], cursor: 1, choices: [0], title: '兼容' }
  assert.deepEqual(restore(JSON.stringify({log: [], round})).round, round)
})

test('1.8 缺少早期快照、混入其他轨迹或更改后验即停用', () => {
  const e = bank.get('D200v18-' + extendedGames[0].spots[0].id)!
  for (const mutate of [
    (c: typeof e) => c.spot.os.shift(),
    (c: typeof e) => { c.game.osSteps![0] = 1200 },
    (c: typeof e) => { c.spot.opponentTV = 0.101 },
    (c: typeof e) => { c.spot.ts[0].q[0] += 0.00001 },
    (c: typeof e) => { c.spot.os[0].reach = 0 },
  ]) {
    const copy = structuredClone(e)
    mutate(copy)
    assert.ok(score(copy, 0)?.points == null)
  }
})
