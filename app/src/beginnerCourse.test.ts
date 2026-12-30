import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BeginnerExample } from './BeginnerExamples'
import {
  beginnerLessons,
  findTerms,
  firstHand,
  glossary,
  handRanks,
  positions,
  readBeginner,
  startingHands,
  streets,
} from './beginnerCourse'
import { evaluate7, rangeCombos } from './equity'
import { seats } from './lessons'

test('入门课每课有独立进度、牌例、练习、解析和参考资料', () => {
  assert.equal(beginnerLessons.length, 8)
  assert.equal(new Set(beginnerLessons.map((l) => l.id)).size, beginnerLessons.length)
  for (const lesson of beginnerLessons) {
    assert.ok(lesson.title && lesson.intro && lesson.note && lesson.quiz && lesson.why)
    assert.ok(renderToStaticMarkup(createElement(BeginnerExample, { id: lesson.id })))
    assert.ok(lesson.options.length >= 2 && lesson.options[lesson.answer])
    assert.equal(new Set(lesson.options).size, lesson.options.length)
    assert.equal(new URL(lesson.source[1]).protocol, 'https:')
  }
  assert.deepEqual(streets.map((s) => s.count), [0, 3, 4, 5])
  assert.deepEqual(positions.map((p) => p.short), [...seats.map((s) => s.id), 'BB'])
  for (const { short, cards } of startingHands) {
    assert.ok(rangeCombos(short).some((combo) => combo.cards.join(' ') === cards), short)
  }
})

test('九组牌型由强到弱，首课选出的五张和末课踢脚牌与复盘引擎一致', () => {
  // 给每组牌例补两张不改变牌型的散牌，交给应用的七张牌比较器。
  const extras = ['Ah 2d', 'Ad 2s', 'Ah Kd', '3d 4s', '2c 3h', '3d 2h', '2c 3s', '2s 3h', '4c 5d']
  assert.equal(handRanks.length, extras.length)
  const scores = handRanks.map(({ cards }, i) => evaluate7((cards + ' ' + extras[i]).split(' ')))
  assert.ok(scores.every((score, i) => i === 0 || scores[i - 1] > score))
  const { hero, opponent, board } = firstHand
  assert.equal(new Set([...hero, ...opponent, ...board]).size, 9)
  const ours = evaluate7([...hero, ...board])
  const theirs = evaluate7([...opponent, ...board])
  assert.equal(ours, evaluate7('As Ah Ks 9c 6d 4d 2h'.split(' ')))
  assert.equal(theirs, evaluate7('Ad Ah Qd 9c 6d 4d 2h'.split(' ')))
  assert.ok(ours > theirs)
  const answer = (id: string) => {
    const lesson = beginnerLessons.find((l) => l.id === id)!
    return lesson.options[lesson.answer]
  }
  assert.equal(answer('goal'), '0 张')
  assert.equal(answer('streets'), streets[2].count + ' 张')
  assert.equal(answer('ranks'), '我的同花')
  assert.equal(answer('seats'), '大盲 BB')
  assert.equal(answer('actions'), '跟注 20')
  assert.equal(answer('hands'), 'JTo')
  assert.equal(answer('raises'), String(110 - 25))
  assert.equal(answer('showdown'), '我赢')
})

test('术语支持中英文和缩写，精确缩写优先于长词中的字母', () => {
  const search = (q: string) => findTerms(q).flatMap(({ terms }) => terms.map((t) => t.name))
  assert.equal(search('').length, 50)
  for (const { terms } of glossary) {
    for (const t of terms) {
      assert.ok(t.name && t.english && t.meaning)
      if (t.short) assert.deepEqual(search(t.short.toLowerCase()), [t.name])
    }
  }
  assert.deepEqual(search('under the gun'), ['枪口位'])
  assert.deepEqual(search(' 3 BET '), ['再加注'])
  assert.deepEqual(search('大盲位'), ['大盲位'])
  assert.deepEqual(search('no-such-term'), [])
})

test('损坏或过期的入门记录只恢复有效题目和选项', () => {
  for (const raw of [null, '{', 'null', 'false', '{"current":"retired","answers":null}']) {
    assert.deepEqual(readBeginner(raw), { current: 'goal', answers: {} })
  }
  const answers = { goal: 0, seats: 1, raises: '2', actions: -1, streets: 3, hands: 0.1, unknown: 2 }
  assert.deepEqual(readBeginner(JSON.stringify({ current: 'hands', answers })), {
    current: 'hands',
    answers: { goal: 0, seats: 1 },
  })
})
