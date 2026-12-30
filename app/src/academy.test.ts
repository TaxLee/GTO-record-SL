import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { deck, parseCards } from './cards'
import { evaluate7, calculateEquity } from './equity'
import { academyCases, units } from './academyCases'
import { AcademyLab, RiverTest } from './AcademyLab'
import {
  academyQuestions,
  readAcademy,
  beginAcademy,
  advanceAcademy,
  markAcademy,
  answerCoach,
  summarizeAcademy,
  academySummary,
  weightedRange,
  geometry,
  updateRange,
  bluffMix,
  academyOptionOrder,
} from './academyEngine'
const same = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-10, a + ' vs ' + b)
test('教练单题只更新作答记录，原案例和错题轮次保留游标、已选答案和判分锁', () => {
  const ids = ['mix-1', 'mix-2', 'mix-3']
  const correct = academyQuestions[0].solution
  for (const retry of [false, true]) {
    const first = markAcademy(beginAcademy(readAcademy(null), ids, retry), (correct + 1) % 3)
    for (const paused of [first, advanceAcademy(first)]) {
      const original = structuredClone(paused.round)
      const single = beginAcademy(paused, ['mix-1'], true).round!
      const result = answerCoach(paused, single, correct)!
      assert.deepEqual(result.round.choices, [correct])
      assert.equal(answerCoach(result.progress, result.round, correct), undefined)
      const restored = readAcademy(JSON.stringify(result.progress))
      assert.deepEqual(restored.round, original)
      assert.deepEqual(restored.answers['mix-1'], { seen: 2, hits: 1, correct: true })
      if (!restored.round!.cursor) assert.equal(markAcademy(restored, correct), restored)
    }
  }
  const empty = readAcademy(null)
  const single = beginAcademy(empty, ['mix-1'], true).round!
  assert.equal(answerCoach(empty, single, correct)!.progress.round, undefined)
})
test('Academy lessons reference chapters and contain 48 legal, uniquely keyed decisions', () => {
  assert.equal(academyCases.length, 16)
  assert.equal(new Set(academyQuestions.map((q) => q.id)).size, 48)
  for (const q of academyQuestions) {
    assert.ok(units[q.item.unit])
    assert.match(q.item.source, /§.+PDF [0-9]/)
    assert.ok(q.item.principle && q.situation && q.why && q.options[q.solution])
    assert.equal(new Set(q.options).size, 3)
    const cards = parseCards(q.board + (q.item.hero ?? ''))!
    assert.equal(new Set(cards).size, cards.length)
    assert.ok(cards.every((c) => deck.includes(c)))
    for (let n = 0; n < 6; n++) {
      const order = academyOptionOrder(q.id, n)
      assert.deepEqual([...order].sort(), [0, 1, 2])
      assert.notDeepEqual(order, academyOptionOrder(q.id, n + 1))
    }
  }
})
test('Academy practice survives refresh, prevents answer changes and removes corrected mistakes', () => {
  const ids = academyQuestions.map((q) => q.id)
  let state = beginAcademy(readAcademy(null), ids)
  assert.deepEqual(markAcademy(state, NaN), state)
  assert.deepEqual(advanceAcademy(state), state)
  for (const q of academyQuestions) {
    const next = markAcademy(state, (q.solution + 1) % 3)
    assert.deepEqual(next, markAcademy(next, q.solution))
    state = advanceAcademy(readAcademy(JSON.stringify(next)))
  }
  assert.equal(state.round, undefined)
  const summary = academySummary(JSON.stringify(state))
  assert.equal(summary.missed.length, 48)
  assert.equal(summary.mastered, 0)
  state = beginAcademy(
    state,
    summary.missed.map((m) => m.id),
    true,
  )
  for (const q of academyQuestions) state = advanceAcademy(markAcademy(state, q.solution))
  assert.deepEqual(summarizeAcademy(state), { seen: 96, hits: 48, mastered: 48, total: 48, missed: [] })
  assert.deepEqual(readAcademy('{bad'), { answers: {} })
  assert.deepEqual(
    readAcademy(
      '{"answers":{"mix-1":{"hits":3,"seen":1,"correct":true}},"round":{"ids":["bad-id"],"choices":[]}}',
    ),
    { answers: {} },
  )
})
test('Academy range interpolation agrees with exact enumeration, runouts match both turn examples', () => {
  const board = ['Qh', '8s', '6s']
  for (const w of [0, 5, 25, 50, 75, 100]) {
    const range = w ? 'QQ,88,66,KQ:' + w + ',AQ:' + w : 'QQ,88,66'
    const r = calculateEquity({ board, players: [{ cards: ['As', 'Qs'] }, { range }] })
    assert.ok(r.exact)
    same(weightedRange(w).equity, r.shares[0].equity)
  }
  for (const [table, hero, opp, wins] of [
    [[...board, '2c'], ['As', 'Qs'], ['8d', '8c'], 8] as const,
    [['9h', '8h', '4d', '5s'], ['7d', '6d'], ['Ah', 'Kh'], 35] as const,
  ]) {
    const dead = new Set<string>([...table, ...hero, ...opp])
    const pool = deck.filter((c) => !dead.has(c))
    assert.equal(pool.length, 44)
    assert.equal(
      pool.filter((c) => evaluate7([...table, ...hero, c]) > evaluate7([...table, ...opp, c])).length,
      wins,
    )
  }
})
test('Academy river removal and showdown order agree with hand evaluation', () => {
  const table = ['Qh', '8s', '6s', '2c', '7h']
  const opp = ['AdQd', 'AcQc', 'KsJs', 'JsTs'].map((s) => parseCards(s)!)
  for (const [hand, expected] of [
    ['KhQs', 1 / 2],
    ['KsQs', 1 / 3],
  ] as const) {
    const hero = parseCards(hand)!
    const allowed = opp.filter((c) => !c.some((card) => hero.includes(card)))
    const wins = allowed.filter((c) => evaluate7([...table, ...hero]) > evaluate7([...table, ...c]))
    same(wins.length / allowed.length, expected)
  }
})
test('Academy interactive models respect stack conservation, branch probabilities and feasibility', () => {
  for (let stack = 50; stack <= 1000; stack += 25)
    for (const n of [1, 2, 3]) {
      const r = geometry(stack, n)
      same(
        r.bets.reduce((s, b) => s + b.bet, 0),
        stack,
      )
    }
  for (let s = 0; s <= 100; s += 5)
    for (let o = 0; o <= 100; o += 5) {
      const b = updateRange(s, o)
      same(b.bet * (b.afterBet ?? 0) + (100 - b.bet) * (b.afterCheck ?? 0), 20)
    }
  assert.equal(updateRange(0, 0).afterBet, null)
  assert.equal(updateRange(100, 100).afterCheck, null)
  const m = bluffMix(50, 1)
  same(m.bluffShare, 1 / 4)
  same(m.bluffRate, 1 / 3)
  same(m.defence, 2 / 3)
  assert.equal(bluffMix(100, 0.25).possible, false)
  for (const unit of units.keys())
    assert.match(renderToStaticMarkup(createElement(AcademyLab, { unit })), /type="range"/)
  assert.equal(
    renderToStaticMarkup(createElement(RiverTest, { outs: true })).match(/aria-pressed=/g)?.length,
    44,
  )
})
