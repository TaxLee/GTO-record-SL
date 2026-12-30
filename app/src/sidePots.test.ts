import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateEquity, type EquitySeat } from './equity'
import { exampleHand, exampleRule } from './examples'
import type { Hand } from './model'
import {
  applyTimeline,
  decisions,
  decisionOptions,
  describeDecision,
  equitySeed,
  potSnapshot,
  replayFrames,
  validateTimeline,
} from './replay'
import { splitPots } from './sidePots'

const cards = (v: string) => v.split(' ')
const exact = (v: string) => ({ cards: cards(v) })
const board = cards('2c 5d 8h 9s Jc')
const players = [exact('As Ac'), exact('Kh Kc'), exact('Qs Qd')]
const close = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-7, x + ' vs ' + y)

test('边池按可获奖者分层，弃牌者贡献可跨层，未跟部分只退一次', () => {
  const contributions = { live: [60, 150, 200], folded: [30] }
  assert.deepEqual(splitPots(contributions), {
    total: 440,
    pots: [
      { amount: 210, eligible: [0, 1, 2] },
      { amount: 180, eligible: [1, 2] },
    ],
    refunds: [0, 0, 50],
  })
  const { settlement: s } = calculateEquity({ board, players, contributions })
  assert.deepEqual(s?.expected, [210, 180, 50])
  assert.deepEqual(s?.net, [150, 30, -150])
  assert.deepEqual(
    s?.pots.map((p) => p.equity),
    [
      [1, 0, 0],
      [0, 1, 0],
    ],
  )
  assert.equal(s?.foldedChips, 30)
  const mixed = splitPots({ live: [60, 150, 200], folded: [30, 90, 180] })
  assert.deepEqual(mixed.pots, [
    { amount: 330, eligible: [0, 1, 2] },
    { amount: 300, eligible: [1, 2] },
    { amount: 60, eligible: [2] },
  ])
  assert.deepEqual(mixed.refunds, [0, 0, 20])
})
test('只允许在局玩家获奖，每个池分别均分，同花顺公共牌保留非整筹码', () => {
  const input = {
    board: cards('As Ks Qs Js Ts'),
    players: [exact('3h 4h'), exact('2h 8h'), exact('9h 6d')],
    contributions: { live: [60, 150, 200], folded: [1] },
  }
  const s = calculateEquity(input).settlement!
  assert.deepEqual(s.pots[0].equity, [1 / 3, 1 / 3, 1 / 3])
  assert.deepEqual(s.pots[1].equity, [0, 1 / 2, 1 / 2])
  close(s.expected[0], 181 / 3)
  close(s.expected[1], 181 / 3 + 90)
  close(s.expected[2], 181 / 3 + 90 + 50)
  close(
    s.expected.reduce((a, b) => a + b),
    411,
  )
  close(
    s.net.reduce((a, b) => a + b),
    s.foldedChips,
  )
})
test('边池保留短码玩家的阻断效应，带权组合逐手归一化', () => {
  const weighted: EquitySeat[] = [exact('As Ac'), exact('Kh Kc'), { range: 'AA:50, QQ' }]
  const s = calculateEquity({
    board,
    players: weighted,
    contributions: { live: [10, 20, 20], folded: [] },
  }).settlement!
  close(s.pots[0].equity[0], 12.5 / 13)
  close(s.pots[0].equity[2], 0.5 / 13)
  close(s.pots[1].equity[1], 12 / 13)
  close(s.pots[1].equity[2], 1 / 13)
  close(
    s.expected.reduce((a, b) => a + b),
    50,
  )
})
test('多人抽样中每个池权益均为 1，期望回收及净额守恒', () => {
  let x = 323
  const rng = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const res = calculateEquity(
    {
      board: [],
      players: [...players, { random: true }, { random: true }],
      contributions: { live: [50, 120, 170, 90, 320], folded: [40, 125] },
      samples: 5000,
    },
    rng,
  )
  const s = res.settlement!
  assert.equal(res.exact, false)
  for (const p of s.pots)
    close(
      p.equity.reduce((a, b) => a + b),
      1,
    )
  close(
    s.net.reduce((a, b) => a + b),
    s.foldedChips,
  )
  close(
    s.expected.reduce((a, b) => a + b),
    s.total,
  )
})
test('非法筹码、无在局者可领的边池或玩家数不匹配会被拒绝', () => {
  for (const live of [[1, NaN], [], [0, 1], [1, -1], [1, 1.5], Array(11).fill(1)])
    assert.throws(() => splitPots({ live, folded: [] }))
  assert.throws(() => splitPots({ live: [1, 1], folded: [3] }), /弃牌/)
  assert.throws(
    () => calculateEquity({ board, players, contributions: { live: [1, 1], folded: [] } }),
    /人数/,
  )
})
const blank: Hand = {
  id: 'test',
  board: board.join(' '),
  note: '',
  rows: ['短码', '弃牌', '中码', '大码'].map((name) => ({
    name,
    pos: '',
    cards: '',
    streets: [null, null, null, null],
  })),
}
test('回放仅在投入明确后预填，自动发牌不重复退回，已知弃牌单独排除', () => {
  const hand = applyTimeline(blank, {
    stacks: [60, 500, 150, 200],
    actions: [
      { street: 0, seat: 1, kind: 'bet', amount: 30 },
      { street: 0, seat: 3, kind: 'allin', amount: 200 },
      { street: 0, seat: 0, kind: 'allin', amount: 60 },
      { street: 0, seat: 1, kind: 'fold', amount: 0 },
      { street: 0, seat: 2, kind: 'allin', amount: 150 },
      { street: 0, seat: 3, kind: 'return', amount: 50 },
    ],
  })
  assert.equal(validateTimeline(hand, exampleRule), '')
  const frames = replayFrames(hand, 5, exampleRule)
  assert.equal(potSnapshot(frames[4]).settlement, undefined)
  assert.deepEqual(potSnapshot(frames[5]).settlement?.refunds, [0, 0, 50])
  assert.deepEqual(potSnapshot(frames[6]).settlement?.refunds, [0, 0, 0])
  const seed = equitySeed(hand, frames.at(-1)!, board, [
    players[0].cards,
    cards('Jh Jd'),
    players[1].cards,
    players[2].cards,
  ])
  assert.deepEqual(seed.contributions, { live: [60, 150, 150], folded: [30] })
  assert.deepEqual(seed.dead, ['Jh', 'Jd'])
  assert.deepEqual(
    seed.players.map((p) => p.name),
    ['短码', '中码', '大码'],
  )
  assert.equal(
    potSnapshot(replayFrames({ ...hand, timeline: undefined }, 5, exampleRule).at(-1)!).settlement,
    undefined,
  )
})
test('盲练定位到动作前一帧，忽略盲注和退回，全下按跟注、开注或加注归类', () => {
  const f = replayFrames(exampleHand, 5, exampleRule)
  const selected = decisions(f, 0)
  assert.deepEqual(
    selected.map((i) => f[i].action?.kind),
    ['raise', 'bet', 'bet', 'bet'],
  )
  assert.equal(f[selected[0] - 1].pot, 15)
  assert.deepEqual(decisionOptions(f[selected[0] - 1], 0, 1000, exampleRule).options, [
    '弃牌',
    '跟注',
    '加注',
  ])
  assert.deepEqual(decisionOptions(f[selected[1] - 1], 0, 1000, exampleRule).options, ['过牌', '下注'])
  assert.equal(describeDecision({ kind: 'allin', street: 0, amount: 5, seat: 0 }, f[2]), '跟注')
  assert.equal(describeDecision({ kind: 'allin', street: 0, amount: 10, seat: 0 }, f[2]), '加注')
  assert.equal(
    describeDecision({ kind: 'allin', street: 1, amount: 10, seat: 0 }, f[selected[1] - 1]),
    '下注',
  )
})
test('短码跟注扣除超额后再算保本权益，尚有后续街或多人行动不套用单池门槛', () => {
  const hand = applyTimeline(
    { ...blank, rows: blank.rows.slice(0, 2) },
    {
      stacks: [60, 200],
      actions: [
        { seat: 1, street: 0, kind: 'allin', amount: 200 },
        { seat: 0, street: 0, kind: 'allin', amount: 60 },
      ],
    },
  )
  const f = replayFrames(hand, 5, exampleRule)
  const options = decisionOptions(f[1], 0, 60, exampleRule)
  assert.deepEqual(options.options, ['弃牌', '跟注'])
  assert.deepEqual(options.price, { contested: 120, threshold: 0.5 })
  const demo = replayFrames(exampleHand, 5, exampleRule)
  assert.equal(decisionOptions(demo[2], 0, 1000, exampleRule).price, undefined)
  const river = decisionOptions(demo.at(-2)!, 1, 1000, exampleRule)
  assert.deepEqual(river.price, { contested: 560, threshold: 0.25 })
})
test('短加注尚未重新开放加注权时，盲练不提供再加注选项', () => {
  const hand = applyTimeline(
    { ...blank, rows: blank.rows.slice(0, 3) },
    {
      stacks: [500, 500, 130],
      actions: [
        { seat: 0, street: 0, kind: 'bet', amount: 100 },
        { seat: 1, street: 0, kind: 'call', amount: 100 },
        { seat: 2, street: 0, kind: 'allin', amount: 130 },
        { seat: 0, street: 0, kind: 'call', amount: 30 },
      ],
    },
  )
  const f = replayFrames(hand, 0, exampleRule)
  assert.deepEqual(decisionOptions(f[3], 0, 500, exampleRule).options, ['弃牌', '跟注'])
  assert.equal(decisionOptions(f[3], 0, 500, exampleRule).price, undefined)
})
