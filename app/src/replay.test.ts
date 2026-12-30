import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exampleHand, exampleRule } from './examples'
import {
  applyTimeline,
  equitySeed,
  replayFrames,
  seatPoints,
  validateTimeline,
  visibleBoard,
} from './replay'
import type { Hand, HandAction, Rule } from './model'

const rule = exampleRule
const blank = (n = 2): Hand => ({
  id: 'h',
  board: '',
  note: '',
  rows: Array.from({ length: n }, (_, i) => ({
    name: 'P' + i,
    pos: '',
    cards: '',
    streets: [null, null, null, null],
  })),
})
const a = (seat: number, kind: HandAction['kind'], amount = 0, street = 0): HandAction => ({
  seat,
  kind,
  amount,
  street,
})
const withActions = (actions: HandAction[], stacks: (number | null)[] = [null, null]) =>
  applyTimeline(blank(stacks.length), { stacks, actions })
const message = (actions: HandAction[], stacks?: (number | null)[], r: Rule = rule) =>
  validateTimeline(withActions(actions, stacks), r)

test('示例逐步重放，每街开始时底池延续且仅发出当街公共牌', () => {
  const hand = exampleHand
  assert.equal(validateTimeline(hand, rule), '')
  const frames = replayFrames(hand, 5, rule)
  assert.equal(frames.length, hand.timeline!.actions.length + 4)
  assert.deepEqual(
    frames.slice(0, 5).map((f) => f.pot),
    [0, 5, 15, 40, 60],
  )
  assert.deepEqual(
    frames.filter((f) => !f.action).map((f) => f.pot),
    [0, 60, 140, 280],
  )
  assert.deepEqual(
    frames.filter((f) => !f.action).map((f) => visibleBoard(f, hand.board.split(' ')).length),
    [0, 3, 4, 5],
  )
  assert.equal(frames.at(-1)!.pot, 560)
  assert.deepEqual(frames.at(-1)!.total, [280, 280])
  assert.deepEqual(frames[1].round, [5, null])
})

test('旧手牌不推断动作或弃牌，补录只改动对应街，删除整街恢复未知', () => {
  const old = blank()
  old.rows[0].streets = [50, null, 40, null]
  old.rows[1].streets = [50, 0, null, null]
  assert.equal(validateTimeline(old, rule), '')
  const frames = replayFrames(old, 0, rule)
  assert.deepEqual(
    frames.map((f) => f.pot),
    [100, 100, 140],
  )
  assert.ok(frames.every((f) => f.aggregate && !f.action && !f.folded.some(Boolean)))
  assert.deepEqual(frames[1].round, [null, 0])
  const next = applyTimeline(old, {
    stacks: [100, 120],
    actions: [a(0, 'bet', 40, 2), a(1, 'fold', 0, 2), a(0, 'return', 40, 2)],
  })
  assert.deepEqual(
    next.rows.map((r) => r.streets),
    [
      [50, null, 0, null],
      [50, 0, 0, null],
    ],
  )
  assert.equal(validateTimeline(next, rule), '')
  assert.deepEqual(
    replayFrames(next, 0, rule).map((f) => f.pot),
    [100, 100, 100, 140, 140, 100],
  )
  const reverted = applyTimeline(next, { stacks: [null, null], actions: [] })
  assert.deepEqual(reverted.rows[0].streets, [50, null, null, null])
  assert.equal(reverted.timeline, undefined)
  assert.equal(old.rows[0].streets[2], 40)
})

test('多人 Equity 仅带当前牌面和未弃牌玩家，全下仍保留', () => {
  const hand = withActions(
    [a(0, 'bet', 120, 1), a(1, 'fold', 0, 1), a(2, 'allin', 80, 1), a(0, 'return', 40, 1)],
    [200, 150, 80],
  )
  assert.equal(validateTimeline(hand, rule), '')
  const frames = replayFrames(hand, 5, rule)
  const pockets = [['As', 'Ks'], ['Ah', 'Kh'], []],
    board = ['2h', '3d', '4s', '5c', '6h']
  assert.equal(equitySeed(hand, frames[0], board, pockets).players.length, 3)
  assert.deepEqual(equitySeed(hand, frames[0], board, pockets).dead, [])
  const snap = frames.find((f) => f.action?.kind === 'return')!
  assert.deepEqual(equitySeed(hand, snap, board, pockets), {
    board: '2h 3d 4s',
    dead: ['Ah', 'Kh'],
    players: [
      { name: 'P0', cards: 'As Ks' },
      { name: 'P2', cards: '' },
    ],
  })
  assert.deepEqual(equitySeed(hand, snap, board, [pockets[0], ['Ah'], []]).dead, ['Ah'])
  assert.equal(snap.pot, 160)
  assert.deepEqual(snap.allin, [false, false, true])
  assert.deepEqual(frames[0].folded, [false, false, false])
})

test('行动和净投入须匹配，拒绝畸形时间线及越界座位', () => {
  const base = blank()
  const h = withActions([a(0, 'blind', 5)])
  assert.equal(validateTimeline(h, rule), '')
  h.rows[0].streets[0] = 10
  assert.match(validateTimeline(h, rule), /不一致/)
  for (const timeline of [
    null,
    [],
    { stacks: [1], actions: [] },
    { stacks: [1, 2], actions: null },
    { stacks: [null, 0], actions: [] },
    ...[
      null,
      a(2, 'check'),
      a(-1, 'check'),
      a(0.5, 'blind', 10),
      a(0, 'bet', 1, 4),
      a(0, 'fold', 1),
      a(0, 'blind', NaN),
      a(0, 'bet', -1),
      { ...a(0, 'blind', 1), kind: 'toString' },
    ].map((bad) => ({ stacks: [10, 20], actions: [bad] })),
  ])
    assert.ok(validateTimeline({ ...base, timeline } as Hand, rule))
  assert.ok(message([a(0, 'bet', 50, 2), a(1, 'call', 50, 1)]))
})

test('拒绝非法过牌、少跟、重复下注、未足额加注及弃牌后行动', () => {
  const pre = [a(0, 'blind', 5), a(1, 'blind', 10)]
  assert.match(message([...pre, a(0, 'check')]), /不能过牌/)
  assert.match(message([...pre, a(0, 'call', 10)]), /应再投入 5/)
  assert.match(message([...pre, a(0, 'bet', 10)]), /已有下注/)
  assert.match(message([...pre, a(0, 'raise', 10)]), /至少需要投入 15/)
  assert.equal(message([...pre, a(0, 'call', 5), a(1, 'check')]), '')
  assert.match(message([...pre, a(0, 'fold'), a(0, 'call', 5)]), /弃牌后/)
  assert.match(message([a(0, 'check'), a(0, 'bet', 10)]), /新的下注/)
  assert.match(message([a(0, 'check'), a(1, 'blind', 10)]), /盲注/)
  assert.match(message([a(0, 'bet', 9, 1)]), /至少/)
})

test('退回金额严格等于无人跟注的部分，不能提前退或退还已跟注的筹码', () => {
  const pre = [a(0, 'blind', 5), a(1, 'blind', 10)]
  assert.match(message([...pre, a(1, 'return', 5)]), /先记录/)
  assert.match(message([...pre, a(0, 'fold'), a(1, 'return', 10)]), /退回 5/)
  assert.equal(message([...pre, a(0, 'fold'), a(1, 'return', 5)]), '')
  assert.match(message([...pre, a(0, 'call', 5), a(1, 'return', 5)]), /没有多投/)
  const returned = withActions([a(0, 'allin', 100), a(1, 'call', 80), a(0, 'return', 20)], [100, 80])
  assert.equal(validateTimeline(returned, rule), '')
  assert.deepEqual(replayFrames(returned, 0, rule).at(-1)!.allin, [false, true])
})

test('起始后手及封顶按四街累计核对，短码全下不重新开放加注', () => {
  const capped: Rule = { ...rule, cap: 12000 }
  const pre = [a(0, 'bet', 11000), a(1, 'call', 11000)]
  assert.match(message([...pre, a(0, 'bet', 1001, 1)], undefined, capped), /最多可再投 1000/)
  assert.equal(message([...pre, a(0, 'allin', 1000, 1), a(1, 'call', 1000, 1)], [17000, 18000], capped), '')
  assert.match(message([a(0, 'allin', 30)], [100, 200]), /全下应再投入 100/)
  assert.match(message([a(0, 'bet', 100), a(1, 'call', 100), a(0, 'check', 0, 1)], [100, 200]), /已经全下/)
  assert.match(message([a(0, 'allin', 100), a(1, 'raise', 200)], [100, 300]), /对手均已/)
  const short = [a(0, 'bet', 100), a(1, 'call', 100), a(2, 'allin', 130)]
  assert.match(message([...short, a(0, 'raise', 150)], [500, 500, 130]), /短筹码全下/)
  assert.equal(message([...short, a(0, 'call', 30), a(1, 'call', 30)], [500, 500, 130]), '')
  const aggregate = blank()
  aggregate.rows[1].streets = [100, 200, null, null]
  assert.match(
    validateTimeline(applyTimeline(aggregate, { stacks: [null, 260], actions: [] }), rule),
    /起始筹码/,
  )
})

test('1 至 10 席不重合，牌桌外围不遮挡中央牌面', () => {
  for (let n = 1; n <= 10; n++) {
    const points = seatPoints(n)
    assert.equal(points.length, n)
    for (const [i, [x, y]] of points.entries()) {
      assert.ok(x <= 13 || x >= 87 || y <= 13 || y >= 87)
      assert.ok(points.slice(i + 1).every(([u, v]) => Math.abs(u - x) > 22 || Math.abs(y - v) > 22))
    }
  }
})
