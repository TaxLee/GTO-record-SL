import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Equity } from './Equity.tsx'
import { calculateEquity, equitySteps, evaluate7, parseRange, rangeCombos } from './equity'
import { matrix } from './lessons'

const cards = (s: string) => s.split(' ')
const fixed = (s: string) => ({ cards: cards(s) })
const river = cards('2c 5d 8h 9s Jc')
const random = { random: true as const }
function seeded(x = 31) {
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 2 ** 32
  }
}
function near(actual: number, target: number, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - target) < tolerance, actual + ' vs ' + target)
}

test('Seven-card showdown sorts every category and handles wheels, three pairs and two trips', () => {
  const hands = [
    'As 8d 6d 5h Kc 3s 2d',
    'As Ad Qd 9h Kc 3s 2d',
    'As Ad Qd Qh Kc 3s 2d',
    'As Ad Ah Qh Kc 3s 2d',
    'As 4d 5d Qh Kc 3s 2d',
    '6s 4d 5d Qh Kc 3s 2d',
    'As 8s 6d 5s Ks 3s 2d',
    'As Ah Ad Kh Ks Kd 2d',
    'As Ah Ad Ac Ks Kd 2d',
    'As 2s 3s 4s 5s Kh Qd',
    'As Ks Qs Js Ts Kh Qd',
  ].map((h) => evaluate7(cards(h)))
  assert.ok(hands.every((n, i) => i === 0 || n > hands[i - 1]))
  assert.equal(evaluate7(cards('As Ac Kh Kd Qs Qh 3d')), evaluate7(cards('As Ad Kh Kd Qd 7d 3s')))
  assert.equal(evaluate7(cards('As Ah Ad Kh Ks Kd 2d')), evaluate7(cards('As Ah Ad Kh Ks 8d 7d')))
  assert.throws(() => evaluate7(cards('As As Qd 9h Kc 3s 2d')))
})

test('Range syntax expands 169 hand classes to 1,326 unique hands with last assignment winning', () => {
  const all = rangeCombos(matrix.map((c) => c.hand).join(' '))
  assert.equal(new Set(all.map((x) => x.cards.slice().sort().join(' '))).size, 1326)
  assert.equal(rangeCombos('AA, KK, 1010').length, 18)
  assert.equal(rangeCombos('AA, AK, AKs, AKo').length, 22)
  assert.equal(rangeCombos('AKs').length, 4)
  assert.equal(rangeCombos('AKo').length, 12)
  assert.equal(rangeCombos('QQ+, AJs+, AKo:50').length, 42)
  assert.equal(rangeCombos('T9s-76s A2s-A5s, 99-77').length, 4 * 4 * 2 + 3 * 6)
  assert.deepEqual(
    [...parseRange('ajs+：25%，AKs:100 AQs:50')],
    [
      ['AJs', 25],
      ['AQs', 50],
      ['AKs', 100],
    ],
  )
  for (const term of ['', '22s', 'ZA', 'KAo', 'AA:101', 'KQo:0', 'AJs-ATo', '76s-KQs+', 'AA-KJ', 'AJs-KQs'])
    assert.throws(() => parseRange(term))
})

test('Exact flop enumeration counts 990 runouts, including the tied boards', () => {
  const result = calculateEquity({ board: cards('Ts Js Ad'), players: [fixed('Qs Ks'), fixed('Ah Ac')] })
  assert.equal(result.exact, true)
  assert.equal(result.trials, 990)
  near(result.shares[0].win, 693 / 990)
  near(result.shares[0].tie, 9 / 990)
  near(result.shares[0].equity, 697.5 / 990)
})

test('Multiway splitting handles a tie among just two seats and a board playing for all', () => {
  const players = [fixed('Qs Qd'), fixed('Qc Qh'), fixed('Ts Th')]
  const split = calculateEquity({ board: river, players })
  assert.deepEqual(split.shares, [
    { win: 0, tie: 1, equity: 0.5 },
    { win: 0, tie: 1, equity: 0.5 },
    { win: 0, tie: 0, equity: 0 },
  ])
  const ten = calculateEquity(
    { board: cards('As Ks Qs Js Ts'), players: Array(10).fill(random), samples: 1000 },
    seeded(),
  )
  for (const s of ten.shares) {
    near(s.equity, 0.1)
    assert.equal(s.tie, 1)
  }
})

test('Exact weighted ranges, known blockers, uniform random seats and overlapping ranges', () => {
  const weighted = calculateEquity({ board: river, players: [fixed('Kc Kh'), { range: 'AA:50, QQ' }] })
  near(weighted.shares[0].equity, 2 / 3)
  const blocked = calculateEquity({ board: river, players: [fixed('As Ac'), { range: 'AA, KK' }] })
  assert.equal(blocked.trials, 7)
  near(blocked.shares[0].equity, 6.5 / 7)
  const oneRandom = calculateEquity({ board: river, players: [fixed('As Ac'), random] })
  assert.equal(oneRandom.trials, (45 * 44) / 2)
  const joint = calculateEquity({ board: river, players: [{ range: 'AA,QQ' }, { range: 'AA,KK' }] })
  // AA vs AA has only 6 legal assignments. The other three pairs have 36 each.
  assert.equal(joint.trials, 114)
  near(joint.shares[0].win, 36 / 114)
  near(joint.shares[0].tie, 6 / 114)
  near(joint.shares[0].equity, 39 / 114)
})

test('Weighted multi-range simulation agrees with independent exhaustive river calculation', () => {
  const broad = matrix.map((c) => c.hand + ':1').join(' ')
  const players = [{ range: broad + ' AA, AKo, QQ' }, { range: broad + ' AA, AKs, KK' }]
  const [a, b] = players.map((p) =>
    rangeCombos(p.range)
      .filter((x) => x.cards.every((c) => !river.includes(c)))
      .map((h) => ({ ...h, score: evaluate7([...river, ...h.cards]) })),
  )
  let total = 0,
    share = 0
  for (const x of a)
    for (const y of b) {
      if (y.cards.includes(x.cards[0]) || y.cards.includes(x.cards[1])) continue
      const w = x.weight * y.weight
      total += w
      share += w * (x.score === y.score ? 0.5 : x.score > y.score ? 1 : 0)
    }
  const result = calculateEquity({ board: river, players, samples: 60000 }, seeded())
  assert.equal(result.exact, false)
  near(result.shares[0].equity, share / total, 0.007)
  near(result.shares[0].equity + result.shares[1].equity, 1)
})

test('Sampling can be stopped early, converges for AA vs KK and conserves three-way equity', () => {
  const input = { board: [], players: [fixed('As Ac'), fixed('Ks Kh')], samples: 30000 }
  const steps = equitySteps(input, seeded())
  const first = steps.next()
  assert.ok(!first.done && first.value > 0 && first.value < 1)
  steps.return({ exact: false, trials: 0, shares: [] })
  assert.equal(steps.next().done, true)
  const result = calculateEquity(input, seeded())
  assert.equal(result.exact, false)
  assert.equal(result.trials, 30000)
  near(result.shares[0].equity, 0.82, 0.015)
  const multi = calculateEquity(
    { board: cards('Qh 8s 6s'), players: [fixed('As Qs'), { range: 'QQ+, AJs+, AKo:50' }, random] },
    seeded(),
  )
  near(
    multi.shares.reduce((s, p) => s + p.equity, 0),
    1,
  )
})

test('Invalid counts, duplicate known cards, blocked ranges and impossible joint ranges fail explicitly', () => {
  assert.throws(() => calculateEquity({ board: [], players: [random] }), /玩家/)
  assert.throws(() => calculateEquity({ board: cards('Ad'), players: [random, random] }), /公共牌/)
  assert.throws(() => calculateEquity({ board: river, players: [fixed('2c Ah'), random] }), /重复/)
  assert.throws(() => calculateEquity({ board: river, players: [fixed('Ac Ah'), fixed('Ac Ad')] }), /重复/)
  assert.throws(
    () => calculateEquity({ board: cards('Ad 3h Jc'), players: [fixed('Ac Ah'), { range: 'AA' }] }),
    /阻断/,
  )
  assert.throws(
    () => calculateEquity({ board: [], players: [{ range: 'KK' }, { range: 'KK' }, { range: 'KK' }] }),
    /冲突/,
  )
})

test('Replay seed maps a known hand and an unidentified opponent without filling in missing cards', () => {
  const rendered = renderToStaticMarkup(
    createElement(Equity, {
      seed: {
        board: '3s 4h 9c',
        players: [
          { name: '庄家', cards: 'As Jh' },
          { name: '大盲', cards: '' },
        ],
      },
    }),
  )
  assert.match(rendered, /公共牌 选牌 3s 4h 9c/)
  assert.match(rendered, /庄家 底牌 选牌 As Jh/)
  assert.match(rendered, /从剩余牌中等概率抽取两张/)
})

test('Dead cards remove runouts and range combos and cannot duplicate known cards', () => {
  const players = [fixed('Qs Ks'), fixed('Ah Ac')]
  const flop = cards('Ts Js Ad')
  const oneRemoved = calculateEquity({ players, board: flop, dead: ['As'] })
  assert.equal(oneRemoved.trials, (44 * 43) / 2)
  const oneRandom = calculateEquity({ board: river, players: [fixed('As Ac'), random], dead: ['Kc', 'Kh'] })
  assert.equal(oneRandom.trials, (43 * 42) / 2)
  assert.throws(() => calculateEquity({ players, board: flop, dead: ['Ac'] }), /重复/)
  assert.throws(
    () =>
      calculateEquity({
        players: [fixed('As Ac'), { range: 'QQ' }],
        board: river,
        dead: ['Qc', 'Qh', 'Qs'],
      }),
    /阻断/,
  )
  const rendered = renderToStaticMarkup(
    createElement(Equity, {
      seed: {
        board: '3s 4h 9c',
        players: [
          { name: '庄家', cards: 'As Jh' },
          { name: '大盲', cards: '' },
        ],
        dead: ['Qh', 'Js'],
      },
    }),
  )
  assert.match(rendered, /排除已知弃牌.*2 张/)
  assert.match(rendered, /移除弃牌 Qh/)
})

test('Eight overlapping tight ranges can exhaust the same 16-card pool without sampling seat bias', () => {
  const tight = { range: 'JJ+, AJs+, AKo:50' }
  const { shares } = calculateEquity({ players: Array(8).fill(tight), board: [], samples: 10000 }, seeded())
  for (const p of shares) near(p.equity, 1 / 8, 0.02)
  assert.throws(
    () => calculateEquity({ players: Array(9).fill(tight), board: [], samples: 10000 }, seeded()),
    /冲突/,
  )
})
