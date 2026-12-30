import test from 'node:test'
import assert from 'node:assert/strict'
import { balance, checkHand, invested, net, result, stats, validChips } from './logic'
import { blank, presets } from './model'
import type { Player, Session } from './model'

const [half, halfCap, full, fullCap] = presets
function player(id: string, amounts: number[], out: number | null): Player {
  return { id, name: '玩家' + id, buys: amounts.map((chips, at) => ({ id: id + at, at, chips })), out }
}
function game(i: number, patch: Partial<Session> = {}): Session {
  return {
    id: 's' + i,
    date: '2026-12-' + String(i).padStart(2, '0'),
    created: 1000 - i,
    title: '',
    note: '',
    rule: blank,
    hands: [],
    ...patch,
  }
}
function table() {
  const a = player('甲', [10000, 5000], 17000)
  const b = player('乙', [10000], 8000)
  const s = game(1, { rule: halfCap, players: [a, b], closed: true, me: a.id })
  return { a, b, s }
}

test('速记不要求模板、时长或整桌数据，补录单价不改变原始人民币金额', () => {
  const quick = game(1, { quick: -35000 })
  assert.equal(result(quick), -35000)
  assert.equal(stats([quick]).days[0].date, quick.date)
  assert.equal(result({ ...quick, quick: 35101, rule: half }), 35101)
  assert.equal(result(game(2, { quick: 0 })), 0)
  assert.equal(result(game(3, { chips: -150 })), null)
  assert.equal(result(game(4, { chips: -150, rule: full })), -15000)
})

test('整桌按玩家 ID 结算，封顶不限制累计买入或离桌筹码', () => {
  const { a, b, s } = table()
  assert.equal(invested(a), 15000)
  assert.equal(net(a), 2000)
  assert.equal(net(b), -2000)
  assert.deepEqual(balance(s), { ok: true, diff: 0, missing: [] })
  assert.equal(result(s), 100000)
  assert.equal(result({ ...s, me: b.id }), -100000)
  assert.equal(result({ ...s, rule: fullCap }), 200000)
  b.name = a.name
  assert.equal(result({ ...s, me: b.id }), -100000)
  assert.equal(result({ ...s, me: a.name }), null)
})

test('缺数据、差额、未关闭、缺少我或未知单价都不能自动结算', () => {
  const { b, s } = table()
  for (const patch of [{ closed: false }, { me: undefined }, { rule: blank }]) {
    assert.equal(result({ ...s, ...patch }), null)
  }
  b.out = null
  assert.equal(net(b), null)
  assert.deepEqual(balance(s).missing, [b.name])
  assert.equal(result(s), null)
  b.out = 7900
  assert.deepEqual(balance(s), { ok: false, diff: -100, missing: [] })
  assert.equal(result(s), null)
  b.out = 8150
  assert.deepEqual(balance(s), { ok: false, diff: 150, missing: [] })
  assert.equal(result(s), null)
  assert.equal(balance(game(2, { players: [] })).ok, false)
})

test('明确填 0 与未登记区分，差额为 0 仍须检查登记是否完整', () => {
  const { s, a, b } = table()
  a.out = 25000
  b.out = null
  assert.equal(balance(s).diff, 0)
  assert.equal(balance(s).ok, false)
  b.out = 0
  assert.equal(net(b), -10000)
  assert.equal(balance(s).ok, true)
  a.out = 15000
  b.buys = []
  assert.equal(net(b), null)
  assert.deepEqual(balance(s).missing, [b.name])
  b.buys.push({ id: 'buy', at: 1, chips: 0 })
  assert.equal(net(b), 0)
  assert.equal(balance(s).ok, true)
  b.id = a.id
  assert.equal(balance(s).ok, false)
})

test('速记补充整桌：核对中保留原值，确认后替换，只计算一次，并可撤销', () => {
  const { s } = table()
  const original = game(1, { quick: -1099 })
  const draft = { ...s, quick: original.quick, closed: false }
  assert.equal(result(draft), -1099)
  assert.equal(result({ ...draft, closed: true, me: undefined }), -1099)
  const pending = stats([draft])
  assert.equal(pending.total, -1099)
  assert.deepEqual(pending.pending, [draft])
  const closed = { ...draft, closed: true }
  const confirmed = stats([closed, structuredClone(closed)])
  assert.equal(confirmed.count, 1)
  assert.equal(confirmed.total, 100000)
  assert.equal(confirmed.pending.length, 0)
  assert.equal(stats([original]).total, -1099)
  assert.equal(stats([game(2, { ...original, id: 's2' }), original]).count, 2)
})

test('已结算但修改后差额不为零时回退到速记，独立整桌单列', () => {
  const { s, b } = table()
  b.out = 7900
  assert.equal(result({ ...s, quick: 1234 }), 1234)
  assert.equal(result({ ...s, quick: 0 }), 0)
  assert.equal(result({ ...s, chips: -5 }), -250)
  assert.deepEqual(stats([s]).pending, [s])
  assert.equal(stats([s]).count, 0)
})

test('手牌明细独立于个人盈亏', () => {
  const { s } = table()
  s.hands.push({
    id: 'h1',
    board: '',
    note: '',
    rows: [
      { name: '甲', cards: '', pos: '', streets: [12000, 0, 0, 0] },
      { name: '乙', cards: '', pos: '', streets: [12000, 0, 0, 0] },
    ],
  })
  assert.equal(stats([s]).total, 100000)
})

test('整数与金额安全性：拒绝负数筹码、非整数、非有限数与换算/加总溢出', () => {
  const max = Math.floor(Number.MAX_SAFE_INTEGER / 100)
  assert.equal(validChips(max), true)
  assert.equal(validChips(0), true)
  for (const invalid of [-1, 0.1, NaN, Infinity, max + 1]) {
    assert.equal(validChips(invalid), false)
    assert.throws(() => invested(player('A', [invalid], 0)), RangeError)
    assert.equal(net(player('A', [1], invalid)), null)
    assert.ok(checkHand([0, 0, invalid, null], 0).error)
  }
  assert.throws(() => invested(player('A', [max, 1], 0)), RangeError)
  assert.equal(result(game(1, { rule: full, chips: max + 1 })), null)
  assert.equal(result(game(1, { quick: 1.001 })), null)
  assert.throws(
    () => stats([game(1, { quick: Number.MAX_SAFE_INTEGER }), game(2, { quick: 1 })]),
    RangeError,
  )
})

test('个人四街自由分配，超限不截断，提示当前街可填上限', () => {
  const streets = [2000, 0, 7500, 2500]
  assert.deepEqual(checkHand(streets, 12000), { sum: 12000, remaining: 0, error: '', complete: true })
  streets[3] = 2501
  const bad = checkHand(streets, 12000)
  assert.equal(bad.sum, 12001)
  assert.match(bad.error, /河牌最多可填 2500 分/)
  assert.match(checkHand(streets, 12000, 2).error, /转牌最多可填 7499 分/)
  assert.equal(streets[3], 2501)
  streets[3] = 500
  assert.equal(checkHand(streets, 12000).remaining, 2000)
})

test('每人每手额度独立，单街可用尽，下一手自动重置', () => {
  for (let i = 0; i < 4; i++) {
    const streets = [0, 0, 0, 0]
    streets[i] = 12000
    assert.equal(checkHand(streets, 12000).remaining, 0)
    assert.equal(checkHand(streets, 12000).error, '')
  }
  assert.match(checkHand([12000, 1, 0, 0], 12000).error, /最多可填 0 分/)
  assert.equal(checkHand([0, 0, 0, 0], 12000).remaining, 12000)
  assert.equal(checkHand([15000, 0, 0, 0], 0).error, '')
  assert.equal(checkHand([15000, 0, 0, 0], 0).remaining, null)
})

test('空街保留未知，仍校验已知四街之和，明确 0 为已填', () => {
  assert.deepEqual(checkHand([null, 8000, null, null], 12000), {
    sum: 8000,
    remaining: 4000,
    error: '',
    complete: false,
  })
  assert.equal(checkHand([0, 8000, 0, 0], 12000).complete, true)
  assert.equal(checkHand([], 12000).complete, false)
  assert.ok(checkHand([null, 7000, null, 5001], 12000).error)
  assert.ok(checkHand([0, 0, 0, 0, 0], 0).error)
  assert.equal(checkHand([123], null).remaining, null)
})

test('四日跨单价：先换算，按发生日期而非录入顺序汇总，时薪仅含已记时长场次', () => {
  const input = [
    game(4, { quick: 10000, minutes: 60 }),
    game(3, { quick: 0, minutes: 60 }),
    game(1, { chips: 1000, rule: half, minutes: 120 }),
    game(2, { chips: -400, rule: full }),
  ]
  const before = structuredClone(input)
  const s = stats(input)
  assert.deepEqual(input, before)
  assert.deepEqual([s.total, s.count, s.wins, s.losses, s.ties, s.winRate], [20000, 4, 2, 1, 1, 0.5])
  assert.deepEqual([s.mean, s.median, s.maxDrawdown], [5000, 5000, 40000])
  assert.deepEqual([s.timedCount, s.minutes, s.hourly], [3, 240, 15000])
  assert.deepEqual(
    s.days.map((d) => d.cumulative),
    [50000, 10000, 10000, 20000],
  )
  assert.equal(s.months[0].month, '2026-12')
  assert.equal(s.months[0].total, s.total)
  assert.equal(stats(input.filter((g) => g.rule.rate === null)).count, 2)
})

test('同日合并后再算回撤，包含起点 0，按月可追溯，筛选后重置', () => {
  const gain = game(1, { quick: 50000 })
  const loss = game(2, { date: gain.date, quick: -50000 })
  const sameDay = stats([loss, gain])
  assert.deepEqual([sameDay.count, sameDay.total, sameDay.maxDrawdown], [2, 0, 0])
  assert.deepEqual(sameDay.days[0].sessions, [loss, gain])
  const backfill = game(3, { date: '2026-11-30', quick: -35000 })
  const all = stats([gain, loss, backfill])
  assert.deepEqual(
    all.months.map((m) => m.total),
    [-35000, 0],
  )
  assert.deepEqual(all.months[0].sessions, [backfill])
  assert.equal(all.maxDrawdown, 35000)
  assert.equal(stats([loss]).maxDrawdown, 50000)
  assert.equal(stats([gain]).maxDrawdown, 0)
})

test('空样本和单场不生成剔除分析，均值与中位数保留分数', () => {
  const empty = stats([])
  assert.equal(empty.count, 0)
  assert.equal(empty.hourly, null)
  assert.equal(empty.comparison, null)
  const first = game(1, { quick: 1, minutes: 0 })
  assert.equal(stats([first]).withoutBest, null)
  const second = game(2, { quick: 2, minutes: -1 })
  const positive = stats([first, second])
  assert.equal(positive.median, 1.5)
  assert.equal(positive.mean, 1.5)
  assert.equal(positive.withoutWorst, null)
  assert.equal(positive.hourly, null)
  assert.equal(stats([first, second, game(3, { quick: -500 })]).median, 1)
  const s = stats([80000, -20000, -10000, 0].map((quick, i) => game(i + 1, { quick })))
  assert.deepEqual([s.total, s.median, s.withoutBest, s.withoutWorst], [50000, -5000, -30000, 70000])
})

test('近十场比较：两处边界跨越同日且不同额时提示，不臆测先后顺序', () => {
  const games = Array.from({ length: 21 }, (_, i) => game(i + 1, { quick: i + 1 }))
  assert.equal(stats(games.slice(0, 19)).comparison, null)
  assert.deepEqual(stats(games).comparison, { previous: 65, recent: 165 })
  for (const i of [1, 11]) {
    const changed = structuredClone(games)
    changed[i].date = changed[i - 1].date
    assert.equal(stats(changed).comparison, 'ambiguous')
    changed[i].quick = changed[i - 1].quick
    assert.notEqual(stats(changed).comparison, 'ambiguous')
  }
  games[5].date = games[4].date
  assert.deepEqual(stats(games).comparison, { previous: 65, recent: 165 })
})
