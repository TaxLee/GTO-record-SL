import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { deck, parseCards } from './cards'
import { evaluate7 } from './equity'
import { seats } from './lessons'
import { Trainer } from './Trainer'
import {
  beginTraining,
  chooseAnswer,
  clearTraining,
  drill,
  nextDrill,
  readTraining,
  topics,
} from './trainerEngine'

const fixed = () => 0.125
const seeds = Array.from({ length: 120 }, (_, i) => Math.imul(i, 2654435761) >>> 0)
const amount = (s: string) => parseFloat(s.replaceAll(',', ''))
const pct = (n: number) => Number((100 * n).toFixed(1)) + '%'

test('专项训练损坏轮次不清空有效累计、待重练题和题目种子', () => {
  const started = beginTraining(clearTraining(), 'mixed', fixed)
  const q = drill(started.round!.items[0])
  const state = chooseAnswer(started, (q.correct + 1) % q.options.length)
  const { counts, missed, round } = state
  assert.equal(missed.length, 1)
  for (const bad of [null, 1, {}, { ...round, index: 6 }, { ...round, choices: [-1] }]) {
    const restored = readTraining(JSON.stringify({ counts, missed, round: bad }))
    assert.deepEqual(restored, { counts, missed })
    assert.deepEqual(beginTraining(restored, 'retry').round!.items, missed)
  }
  const restored = readTraining(JSON.stringify({ ...state, missed: [null, ...missed, {}] }))
  assert.deepEqual(restored, state)
  const badCounts = [...counts]
  badCounts[(missed[0].topic + 1) % counts.length] = { hits: 2, seen: 0 }
  assert.deepEqual(readTraining(JSON.stringify({ ...state, counts: badCounts })), state)
})

test('ten drills deal legal cards with deterministic answers and distinct choices', () => {
  for (const [topic, n] of [2, 3, 2, 3].entries()) {
    for (let variant = 0; variant < n; variant++) {
      const answers = new Set()
      for (const seed of seeds) {
        const key = { topic, variant, seed }
        const q = drill(key)
        assert.deepEqual(q, drill(key))
        const cards = [...(q.hero ?? []), ...(q.board ?? [])]
        assert.equal(new Set(cards).size, cards.length)
        assert.ok(cards.every((c) => deck.includes(c)))
        assert.equal(new Set(q.options).size, q.options.length)
        assert.ok(q.options[q.correct])
        assert.ok(q.reason && q.lesson)
        assert.ok(q.dial ? q.options.length === 101 : [2, 3].includes(q.options.length))
        answers.add(q.options[q.correct])
      }
      assert.ok(answers.size >= 3)
    }
  }
})

test('opening decisions use the course table and card removal matches enumeration', () => {
  for (const seed of seeds) {
    const open = drill({ topic: 0, variant: 0, seed })
    const seat = seats.find((s) => open.facts[0][1].startsWith(s.id))!
    const [a, b] = open.hero!
    const hand = a[0] + b[0] + (a[0] === b[0] ? '' : a[1] === b[1] ? 's' : 'o')
    assert.equal(open.options[open.correct] !== '弃牌', seat.open.has(hand))
    const q = drill({ topic: 0, variant: 1, seed })
    const [hi, lo, suffix] = q.facts[0][1]
    const left = deck.filter((c) => !q.hero!.includes(c))
    const pairs = left
      .filter((c) => c[0] === hi)
      .flatMap((c) => left.filter((d) => d[0] === lo && (c[1] === d[1]) === (suffix === 's')))
    assert.equal(q.options[q.correct], pairs.length + ' 种')
  }
})

test('pot odds count the folded small blind, cap and prior callers', () => {
  for (const seed of seeds) {
    const pre = drill({ topic: 1, variant: 0, seed })
    const [open, raise] = pre.facts.map((f) => amount(f[1]))
    assert.equal(pre.options[pre.correct], pct((raise - open) / (0.5 + raise * 2)))
    const spr = drill({ topic: 1, variant: 1, seed })
    const [us, them, pot] = spr.facts.map((f) => amount(f[1]))
    assert.equal(amount(spr.options[spr.correct]), +(Math.min(us, them, 12000 - pot / 2) / pot).toFixed(2))
    const multi = drill({ topic: 1, variant: 2, seed })
    const [p, b, n] = multi.facts.map((f) => amount(f[1]))
    assert.equal(multi.options[multi.correct], pct(b / (p + (n + 2) * b)))
  }
})

test('blocker decisions agree with seven-card showdown over every stated combination', () => {
  const actions = new Set()
  for (const seed of seeds) {
    const q = drill({ topic: 2, variant: 1, seed })
    const known = [...q.hero!, ...q.board!]
    const left = deck.filter((c) => !known.includes(c))
    const sets = q.context.match(/99|44|22|88/g)!
    const values = left.flatMap((a, i) =>
      left
        .slice(i + 1)
        .filter((b) => sets.includes(a[0] + b[0]))
        .map((b) => [a, b]),
    )
    const bluffs = q.context
      .match(/[A-Z2-9][♠♥♦♣][A-Z2-9][♠♥♦♣]/gu)!
      .map((h) => parseCards(h)!)
      .filter((h) => h.every((c) => left.includes(c)))
    const score = evaluate7(known)
    const [pot, bet] = q.facts.map((f) => amount(f[1]))
    let net = 0,
      wins = 0
    for (const villain of [...values, ...bluffs]) {
      const other = evaluate7([...villain, ...q.board!])
      assert.notEqual(score, other)
      net += score > other ? pot + bet : -bet
      wins += Number(score > other)
    }
    assert.equal(wins, bluffs.length)
    const split = drill({ topic: 2, variant: 0, seed })
    assert.equal(split.options[split.correct], pct(wins / (values.length + bluffs.length)))
    assert.equal(q.options[q.correct], net > 0 ? '跟注' : net < 0 ? '弃牌' : '两者等价')
    actions.add(q.options[q.correct])
  }
  assert.equal(actions.size, 3)
})

test('river targets use exact indifference before rounding to the slider step', () => {
  for (const seed of seeds) {
    const m = drill({ topic: 3, variant: 0, seed })
    const [pot, bet] = m.facts.map((f) => amount(f[1]))
    assert.equal(m.correct, Math.round((100 * pot) / (pot + bet)))
    const v = drill({ topic: 3, variant: 1, seed })
    const x = drill({ topic: 3, variant: 2, seed })
    const [strong, weak] = x.context.match(/\d+/g)!.map(Number)
    const bluffs = amount(v.options[v.correct])
    assert.equal(bluffs * (pot + bet) - strong * bet, 0)
    assert.equal(x.correct, Math.round((100 * bluffs) / weak))
  }
})

test('progress is resumable, locks decisions and retries exact missed items without inflating scores', () => {
  let state = beginTraining(clearTraining(), 'mixed', fixed)
  const items = state.round!.items
  assert.equal(items.length, 8)
  for (const i of topics.keys()) assert.equal(items.filter((k) => k.topic === i).length, 2)
  assert.equal(nextDrill(state), state)
  assert.equal(chooseAnswer(state, -1), state)
  for (const [i, key] of items.entries()) {
    const q = drill(key)
    state = chooseAnswer(state, (q.correct + (i % 2)) % q.options.length)
    assert.equal(chooseAnswer(state, q.correct), state)
    assert.deepEqual(readTraining(JSON.stringify(state)), state)
    state = nextDrill(state)
  }
  assert.equal(nextDrill(state), state)
  assert.equal(chooseAnswer(state, 0), state)
  const counts = state.counts
  assert.equal(
    counts.reduce((n, c) => n + c.hits, 0),
    4,
  )
  const misses = items.filter((_, i) => i % 2 === 1)
  assert.deepEqual(state.missed, misses)
  state = beginTraining(state, 'retry')
  assert.deepEqual(state.round!.items, misses)
  for (const k of misses) state = nextDrill(chooseAnswer(state, drill(k).correct))
  assert.deepEqual(state.counts, counts)
  assert.deepEqual(state.missed, [])
  assert.equal(beginTraining(state, 'retry'), state)
})

test('specialist rounds cover each variant, malformed storage cannot break grading', () => {
  for (const topic of topics.keys()) {
    const state = beginTraining(clearTraining(), topic, fixed)
    const round = state.round!
    assert.equal(round.items.length, 6)
    assert.equal(new Set(round.items.map((k) => k.variant)).size, [2, 3, 2, 3][topic])
    for (const bad of [
      { index: 5 },
      { choices: [200] },
      { items: [{ topic, seed: 5, variant: 100 }] },
      { mode: 'bad' },
    ]) {
      assert.deepEqual(
        readTraining(JSON.stringify({ ...state, round: { ...round, ...bad } })),
        clearTraining(),
      )
    }
  }
  assert.deepEqual(readTraining('broken'), clearTraining())
  const html = renderToStaticMarkup(createElement(Trainer))
  for (const t of topics) assert.ok(html.includes(t.title))
  assert.ok(html.includes('开始综合训练') && html.includes('错题重练'))
})

test('wrong answers enter a bounded retry queue and misses rotate to the back', () => {
  let state = clearTraining()
  for (let i = 1; i <= 17; i++) {
    state = beginTraining(state, 2, () => i / 20)
    for (const item of state.round!.items) {
      const q = drill(item)
      state = nextDrill(chooseAnswer(state, (q.correct + 1) % q.options.length))
    }
  }
  assert.deepEqual(state.counts[2], { seen: 102, hits: 0 })
  assert.equal(state.missed.length, 100)
  const queue = state.missed
  state = beginTraining(state, 'retry')
  assert.deepEqual(state.round!.items, queue.slice(0, 8))
  const q = drill(queue[0])
  state = chooseAnswer(state, (q.correct + 1) % q.options.length)
  assert.deepEqual(state.missed, [...queue.slice(1), queue[0]])
  assert.deepEqual(state.counts[2], { seen: 102, hits: 0 })
  assert.deepEqual(readTraining(JSON.stringify(state)), state)
})
