import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audit, canGrade, score, validMatch, type Exercise, type Snapshot } from './evLogic'
import { deepGames, prepareGames, graded, reference } from './evPractice'

const sample = (id = 'T100') => structuredClone(graded.find(e => e.game.id === id)!)
function rejected(e: Exercise) {
  assert.equal(audit(e).level, 'invalid', e.id)
  assert.equal(canGrade(e), false)
  assert.equal(score(e, 0), null)
}

test('1.7 双父策略来源和正权范围与独立 case.json 逐项一致', () => {
  for (const g of deepGames) {
    const base = '../solver/full17/data/' + g.depth + '/'
    const read = (path: string) => JSON.parse(readFileSync(new URL(base + path, import.meta.url), 'utf8'))
    const local = g.mode === 'resolve'
    const street = g.board.length === 4 ? 'turn/' : 'river/'
    const input = read(local ? street + 'ts/case.json' : 'case.json')
    for (const key of ['board', 'pot', 'stack', 'ip', 'oop', 'wip', 'woop'] as const)
      assert.deepEqual(g[key], input[key], g.id + ' ' + key)
    if (local) {
      const other = read(street + 'os/case.json')
      for (const key of ['board', 'pot', 'stack', 'ip', 'oop', 'steps', 'originHistory'] as const)
        assert.deepEqual(g[key], other[key], g.id + ' ' + key)
      assert.deepEqual(g.steps, input.steps)
      assert.equal(g.parent, input.source)
      assert.equal(g.alternate?.parent, other.source)
      assert.equal(g.parentReach, input.parentReach)
      assert.equal(g.alternate?.parentReach, other.parentReach)
    } else {
      const main = read('main/analysis.json')
      assert.deepEqual(g.steps, main.ts.map((r: { n: number }) => r.n))
      assert.deepEqual(g.osSteps, main.os.map((r: { n: number }) => r.n))
    }
  }
})

test('条件题缺少任一引擎的另一组证据不能继承主组，也不影响下一题', () => {
  for (const e of graded.filter(x => x.spot.alt)) {
    for (const partial of [{}, { ts: e.spot.alt!.ts }, { os: e.spot.alt!.os }]) {
      const spot = { ...e.spot, alt: partial as unknown as typeof e.spot.alt }
      rejected({ ...e, spot })
    }
    assert.ok(canGrade(e))
  }
})

test('错配主树、条件父策略或检查点编号禁止计分', () => {
  for (const change of [
    (e: Exercise) => { e.game.alternate!.parent = 'os1200' },
    (e: Exercise) => { e.game.origin = 800; e.game.parent = 'ts800' },
    (e: Exercise) => { e.game.alternate!.parentReach! *= 0.5 },
    (e: Exercise) => { e.game.steps[1]++ },
    (e: Exercise) => { e.game.originHistory![0] = 'b60' },
  ]) {
    const e = sample()
    change(e)
    assert.equal(validMatch(e.game), false)
    rejected(e)
  }
  const d = sample('D100')
  d.game.osSteps![2] = 1200
  assert.equal(validMatch(d.game), false)
  rejected(d)
})

test('单个权重变化、私牌与权重同步调序也不能复用原证据', () => {
  for (const id of ['T100', 'R1009h2d', 'T200', 'R2009h2d', 'D100']) {
    for (const side of ['ip', 'oop'] as const) {
      const key = side === 'ip' ? 'wip' : 'woop'
      const e = sample(id)
      e.game[key]![0] *= 0.5
      assert.equal(validMatch(e.game), false)
      rejected(e)
      const swapped = sample(id)
      for (const list of [swapped.game[side], swapped.game[key]!]) list.reverse()
      assert.equal(validMatch(swapped.game), false)
      rejected(swapped)
    }
  }
})

test('受损快照、重复动作、缺少检查点或非有限值仅隔离当前题', () => {
  for (const change of [
    (e: Exercise) => { e.spot.actions[1] = e.spot.actions[0] },
    (e: Exercise) => { e.spot.alt!.ts.pop() },
    (e: Exercise) => { e.spot.alt!.ts[0].q[0] = Infinity },
    (e: Exercise) => { e.spot.os[1].p[0] = NaN },
    (e: Exercise) => { e.game.alternate!.os[1].nash = NaN },
    (e: Exercise) => { e.spot.original![0] = null as unknown as Snapshot },
    (e: Exercise) => { e.spot.original![1].reach = NaN },
    (e: Exercise) => { delete e.spot.ts[1] },
  ]) {
    const e = sample()
    change(e)
    rejected(e)
  }
})

test('根节点、引擎及原父策略的根证据被替换时，直接判分也必须拒绝', () => {
  for (const change of [
    (e: Exercise) => { e.game.alternate!.os = structuredClone(e.game.os) },
    (e: Exercise) => { e.game.tsEngine = 'linear' },
    (e: Exercise) => { e.game.before = [] },
    (e: Exercise) => { e.game.ts[0].ip += 1e-8 },
    (e: Exercise) => { e.game.os[0].nash *= 0.5 },
    (e: Exercise) => { e.game.before![1].ip += 1e-8 },
    (e: Exercise) => { e.game.alternate!.ts[0].ip += 1e-8 },
  ]) {
    const e = sample()
    change(e)
    rejected(e)
    assert.equal(validMatch(e.game), false)
  }
})

test('数值仍在阈值内也不能复用任一条件轨迹或倒置原始低到达证据', () => {
  for (const change of [
    (s: Exercise['spot']) => { s.alt = structuredClone({ ts: s.ts, os: s.os }) },
    (s: Exercise['spot']) => { s.ts[1] = structuredClone(s.ts[0]) },
    (s: Exercise['spot']) => { s.original!.reverse() },
    (s: Exercise['spot']) => { s.original![0].reach *= 0.5 },
    (s: Exercise['spot']) => { s.os[1].q[0] += 1e-8 },
    (s: Exercise['spot']) => { s.alt!.ts[1].reach *= 0.99 },
    (s: Exercise['spot']) => { s.alt!.os[0].p[0] += 1e-8 },
  ]) {
    const e = sample()
    change(e.spot)
    rejected(e)
  }
})

test('后验 TV、对手条件分布与精度对照不能被另一组合理数值替换', () => {
  const main = sample('D100')
  main.spot.opponentTV = 0.01
  rejected(main)
  const post = sample()
  const p = post.spot.post!
  const indices = p.flatMap((v, i) => v > 0.00001 ? [i] : [])
  p[indices[0]] += 1e-8
  p[indices[1]] -= 1e-8
  rejected(post)
  const prior = sample()
  const key = prior.spot.board.join('') + ':' + prior.spot.history.join('/')
  prior.game.basePost![key][0] += 1e-8
  rejected(prior)
  const full = sample('F40')
  full.spot.precision![1].reach *= 0.99
  rejected(full)
})

test('题号与发布时的结论绑定，伪造通过标签不可启用观察题', () => {
  const e = structuredClone(reference.find(x => x.game.id === 'D200' && x.spot.status === 'gap')!)
  e.spot.status = 'pass'
  assert.equal(canGrade(e), false)
  const wrong = sample()
  wrong.spot.status = 'low'
  rejected(wrong)
  const moved = sample()
  moved.id = e.id
  rejected(moved)
})

test('展开对手后验时隔离损坏行，其他题仍可独立审查', () => {
  const { game, spot } = sample()
  const broken = [null, { ...spot, board: null }, { ...spot, history: null }, { ...spot, hand: null }]
  const mixed = { ...game, spots: [...broken, spot] }
  const [result] = prepareGames([mixed])
  assert.deepEqual(result.spots, [spot])
  const key = spot.board.join('') + ':' + spot.history.join('/')
  game.basePost![key] = { length: spot.post!.length } as unknown as number[]
  assert.ok(!prepareGames([game])[0].spots.find(s => s.id === spot.id)?.post)
})

test('载入时隔离损坏的题组和非数组容器', () => {
  const { game } = sample()
  for (const raw of [null, {}, 'bad', [null, 1, 'bad', {}, { ...game, spots: {} }]])
    assert.deepEqual(prepareGames(raw), [])
  for (const key of ['ip', 'oop', 'steps', 'before', 'wip', 'counts', 'originHistory']) {
    const [valid, ...rest] = prepareGames([{ ...game, [key]: {} }, game])
    assert.equal(valid.id, game.id)
    assert.equal(rest.length, 0)
  }
})
