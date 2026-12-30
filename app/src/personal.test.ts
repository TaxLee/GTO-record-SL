import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personalStats, snapshotBB } from './personal'
import type { Rule, Session } from './model'

const rule: Rule = { id: '1', name: '示例', rate: 100, lot: 3, sb: 1, bb: 2, cap: 0 }
const game = (id: string, change: Partial<Session> = {}): Session => ({
  id,
  date: '2026-12-10',
  created: 0,
  rule,
  title: '',
  note: '',
  hands: [],
  ...change,
})
const bb = (s: Session) => {
  const result = snapshotBB(s)
  if ('reason' in result) throw Error(result.reason)
  return result.value
}
const table = [
  { id: 'me', name: '甲', buys: [{ id: 'a', at: 0, chips: 100 }], out: 101 },
  { id: 'other', name: '乙', buys: [{ id: 'b', at: 0, chips: 100 }], out: 99 },
]

test('逐场大盲计算优先使用未取整筹码，原现金按该场比例精确换算', () => {
  assert.equal(bb(game('a', { chips: 1, quick: 33 })), 0.5)
  assert.equal(bb(game('b', { quick: 33 })), 0.495)
  assert.equal(bb(game('c', { quick: -2000, rule: { ...rule, rate: 10, lot: 1, sb: 5, bb: 10 } })), -20)
  assert.equal(
    bb(game('d', { quick: 100, rule: { ...rule, sb: undefined, bb: undefined, blinds: '5 ／ 10' } })),
    0.3,
  )
})
test('已核平整桌覆盖速记，未核平保留速记，缺失项单列，重复 ID 只取一次', () => {
  const s = game('a', { players: table, me: 'me', closed: true, quick: 100 })
  assert.equal(bb(s), 0.5)
  assert.equal(bb({ ...s, closed: false }), 1.5)
  const r = personalStats([
    s,
    s,
    game('b', { players: table }),
    game('c', { rule: { ...rule, rate: null, lot: undefined }, quick: 1200 }),
    game('d', { quick: 0, rule: { ...rule, sb: undefined, bb: undefined, blinds: '1/2 转 2/5' } }),
  ])
  assert.equal(r.total, 0.5)
  assert.equal(r.eligible, 4)
  assert.equal(r.count, 1)
  assert.equal(r.sd, null)
  assert.deepEqual(
    r.excluded.map((x) => x.reason),
    ['个人结果未确认', '缺少兑换比例', '缺少明确盲注'],
  )
})
test('分盲注汇总与样本标准差使用每场大盲，空记录或只有一场不推断波动', () => {
  const r = personalStats([
    game('a', { chips: 20 }),
    game('b', { chips: -20 }),
    game('c', { chips: 0, rule: { ...rule, sb: 5, bb: 10 } }),
  ])
  assert.equal(r.total, 0)
  assert.equal(r.mean, 0)
  assert.equal(r.sd, 10)
  assert.deepEqual(
    r.groups.map((g) => [g.blind, g.count, g.total]),
    [
      ['1/2', 2, 0],
      ['5/10', 1, 0],
    ],
  )
  assert.equal(personalStats([]).mean, null)
  assert.equal(personalStats([]).sd, null)
  assert.equal(personalStats([game('a', { chips: 1 })]).sd, null)
})
test('最近五场的分界日若有多场，全部纳入以免假设当日顺序', () => {
  const rows = ['01', '02', '02', '03', '04', '05', '06']
    .map((d, i) => game(String(i), { date: '2026-12-' + d, chips: i * 2 }))
    .reverse()
  const r = personalStats(rows)
  assert.equal(r.recent.count, 6)
  assert.equal(r.recent.total, 21)
  assert.deepEqual(
    r.recent.days.map((d) => d.total),
    [3, 3, 4, 5, 6],
  )
  assert.equal(rows[0].id, '6')
})
