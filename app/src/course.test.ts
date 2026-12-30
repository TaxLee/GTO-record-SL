import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lessons } from './lessons'

function key(number: number) {
  const { options, answer } = lessons[number - 1]
  return options[answer]
}

test('each of the four study units has four distinct, self-contained lessons', () => {
  assert.equal(lessons.length, 16)
  for (const field of ['title', 'quiz'] as const) {
    assert.equal(new Set(lessons.map((l) => l[field])).size, lessons.length)
  }
  for (const lesson of lessons) {
    assert.ok(lesson.text.length >= 2)
    assert.ok(lesson.subtitle && lesson.why)
    assert.ok(lesson.options.length >= 2)
    assert.equal(new Set(lesson.options).size, lesson.options.length)
    assert.ok(lesson.options[lesson.answer])
    assert.ok(lesson.sources.length > 0)
    for (const [label, href] of lesson.sources) {
      assert.ok(label)
      assert.equal(new URL(href).protocol, 'https:')
    }
  }
})

test('preflop exercises count visible cards, incremental calls and effective capped stacks', () => {
  const suits = ['♠', '♥', '♦', '♣']
  const available = suits
    .flatMap((a) => suits.map((k) => ['A' + a, 'K' + k]))
    .filter((hand) => !hand.includes('A♣') && !hand.includes('K♦'))
  assert.equal(key(5), available.length + ' 种')
  assert.equal(key(6), 11 - 3 + ' BB')
  assert.equal(key(7), '+' + (5.5 * 0.35 * 0.8 - 1.5).toFixed(2) + ' BB')
  assert.equal(key(8), String(Math.min(12000 - 2000, 6000, 24000) / 4000))
})

test('postflop exercises use conditional combo counts and joint folds', () => {
  assert.equal(key(9), (4 / (4 + 4)) * 100 + '%')
  assert.equal(key(10), 4 - 1 + ' 种')
  const bluffs = ['A♠Q♠', 'A♠J♠', 'Q♠J♠'].filter((cards) => !cards.includes('A♠')).length
  assert.equal(key(11), ((100 * bluffs) / (bluffs + 6)).toFixed(1) + '%')
  assert.equal(key(12), Math.round(100 * 0.6 * 0.75) + '%')
})

test('river exercises distinguish range composition, defense and candidate mixing', () => {
  const requiredBluffs = (value: number, pot: number, bet: number) => (value * bet) / (pot + bet)
  assert.equal(key(13), requiredBluffs(12, 100, 100) + ' 种')
  assert.equal(key(14), (100 / (100 + 150)) * 100 + '%')
  assert.equal(key(15), (requiredBluffs(8, 100, 100) / 16) * 100 + '%')
  assert.equal(key(16), ((2 + 12 - 8) / 12) * 100 + '%')
})
