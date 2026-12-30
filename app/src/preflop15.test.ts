import test from 'node:test'
import assert from 'node:assert/strict'
import { deck } from './cards'
import source from './preflop15.json'
import {
  comboWeight,
  conditioned,
  depths,
  distributions,
  groups,
  hands,
  openingActions,
  parseScenario,
  positionRanges,
  positions,
  scenarioKey,
  sortedClass,
} from './preflop15.ts'

const close = (a: number, b: number, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b)
const sum = (v: number[]) => v.reduce((x, y) => x + y, 0)
const unorder = (h: string) => [h.slice(0, 2), h.slice(2)].sort().join('')

test('翻前模型 169 类覆盖 1,326 种具体手牌，反序查找一致，45 张概率表各行动合法', () => {
  assert.equal(hands.length, 169)
  assert.equal(new Set(hands).size, 169)
  const physical = new Set(deck.flatMap((c, i) => deck.slice(i + 1).map((d) => unorder(c + d))))
  assert.equal(physical.size, 1326)
  assert.equal(groups.flat().length, 1326)
  assert.deepEqual(new Set(groups.flat().map(unorder)), physical)
  groups.forEach((list, i) => {
    assert.equal(list.length, hands[i].length === 2 ? 6 : hands[i].endsWith('s') ? 4 : 12)
    for (const h of list) {
      assert.equal(sortedClass(h), hands[i])
      assert.equal(sortedClass(h.slice(2) + h.slice(0, 2)), hands[i])
    }
  })
  assert.equal(Object.keys(source.tables).length, 45)
  for (const s of Object.values(source.tables)) {
    assert.equal(s.length, 169)
    assert.ok(
      s.every(
        (r) =>
          r.length === 5 &&
          r.every((x) => Number.isInteger(x) && x >= 0 && x <= 100) &&
          r[1] + r[2] <= 100 &&
          r[3] + r[4] <= 100 &&
          (r[0] || !(r[3] + r[4])),
      ),
    )
  }
})

test('90 种位置、深度及路径组合的两侧概率分别为 1，RFI 不受应对者选择影响', () => {
  for (const d of depths) {
    const counts: number[] = []
    for (const [i, o] of positions.slice(0, -1).entries()) {
      let opening: number[] | undefined
      for (const v of positions.slice(i + 1)) {
        for (const line of ['srp', '3bet']) {
          const k = [o, v, d, line].join(':')
          const s = parseScenario(k)
          assert.equal(scenarioKey(s), k)
          const row = openingActions(s).map((r) => r[0])
          if (!opening) opening = row
          else assert.deepEqual(row, opening)
          const { ip, oop, ranges, pairs, Z } = distributions(s)
          assert.ok(pairs > 0 && Z > 0 && Z <= pairs)
          assert.equal(ip.pairs, oop.pairs)
          close(ip.Z, oop.Z)
          close(sum(ip.classes), 1)
          close(sum(oop.classes), 1)
          assert.ok(ip.combos > 0 && oop.combos > 0)
          assert.ok(ranges.stack > 0 && ranges.stack < d)
          assert.equal(ranges.openerIP, o !== 'SB' && ['SB', 'BB'].includes(v))
        }
      }
      counts.push(sum(opening!.map((x, i) => x * groups[i].length)))
    }
    assert.ok(
      counts[0] < counts[1] && counts[1] < counts[2] && counts[2] < counts[3] && counts[4] < counts[3],
    )
  }
})

test('盲位、非盲位的翻后顺序、筹码和死钱均正确', () => {
  for (const [key, ip, oop, pot, stack] of [
    ['BTN:BB:100:srp', 'BTN', 'BB', 5.5, 97.5],
    ['SB:BB:40:3bet', 'BB', 'SB', 16, 32],
    ['SB:BB:100:srp', 'BB', 'SB', 6, 97],
    ['CO:BTN:200:3bet', 'BTN', 'CO', 17.5, 192],
    ['UTG:SB:100:3bet', 'UTG', 'SB', 23, 89],
    ['CO:SB:40:srp', 'CO', 'SB', 6, 37.5],
  ] as const) {
    const g = positionRanges(parseScenario(key))
    assert.deepEqual([g.ipSeat, g.oopSeat, g.pot, g.stack], [ip, oop, pot, stack])
    close(g.spr, stack / pot)
  }
})

test('已知牌去重，手牌行动频率按路径相乘，使用 Python 独立穷举结果交叉核对', () => {
  for (const [k, n, m, pairs, Z, aq] of [
    ['UTG:BB:100:3bet:Qh8s6s', 174, 291, 44684, 5205.8698, 0.85],
    ['BTN:BB:100:srp', 654, 974, 583958, 374668.4184, 1],
    ['SB:BB:40:3bet', 346, 318, 98674, 18373.5448, 0.92],
    ['HJ:BTN:200:srp:Kd9s5s', 229, 289, 58901, 26808.6942, 0.35],
  ] as const) {
    const s = parseScenario(k),
      x = distributions(s)
    assert.deepEqual([x.ip.combos, x.oop.combos, x.pairs], [n, m, pairs])
    close(x.Z, Z)
    close(comboWeight(s, 'IP', 'AsQs'), aq)
    close(comboWeight(s, 'IP', 'QsAs'), aq)
    for (const role of ['ip', 'oop'] as const) {
      for (const [h, w] of Object.entries(x.ranges[role])) {
        assert.ok(!s.board.includes(h.slice(0, 2)) && !s.board.includes(h.slice(2)))
        close(comboWeight(s, role === 'ip' ? 'IP' : 'OOP', h), w)
      }
    }
  }
  const s = parseScenario('UTG:BB:100:3bet:Qh8s6s')
  assert.equal(comboWeight(s, 'IP', 'AsQh'), 0)
  const i = hands.indexOf('A5s'),
    row = openingActions(s)[i]
  close(comboWeight(s, 'IP', 'As5s'), (row[0] * row[3]) / 10000)
  close(comboWeight(s, 'OOP', 'As5s'), row[2] / 100)
})

test('归一化前按双方权重乘积累加，后验与逐对枚举一致，没有重复扣除相同底牌', () => {
  const g = distributions(parseScenario('UTG:HJ:40:3bet:AsKd2c'))
  const I = Object.entries(g.ranges.ip),
    O = Object.entries(g.ranges.oop)
  const im: Record<string, number> = {},
    om: Record<string, number> = {}
  let n = 0,
    Z = 0
  for (const [i, x] of I)
    for (const [o, y] of O) {
      if (i.includes(o.slice(0, 2)) || i.includes(o.slice(2))) continue
      n++
      Z += x * y
      im[i] = (im[i] || 0) + x * y
      om[o] = (om[o] || 0) + x * y
    }
  assert.equal(n, g.pairs)
  close(Z, g.Z)
  for (const [i, x] of I) {
    close(im[i] / Z, g.ip.probabilities[i])
    close(im[i] / x, g.ip.other[i])
  }
  for (const [o, y] of O) {
    close(om[o] / Z, g.oop.probabilities[o])
    close(om[o] / y, g.oop.other[o])
  }
  const c = conditioned(g.ranges.ip, 'AhAc')
  close(sum(c.classes), 1)
  assert.equal(c.classes[hands.indexOf('AA')], 0)
  for (const k of Object.keys(c.probs)) assert.ok(!k.includes('Ah') && !k.includes('Ac'))
})

test('拒绝无法成立的位置、路径、深度和重复牌', () => {
  for (const bad of [
    'BB:SB:100:srp',
    'HJ:HJ:40:3bet',
    'CO:BB:100:jam',
    'HJ:BTN:50:srp',
    'UTG:CO:40:srp:AsAsQc',
    'CO:BB:40:srp:AhAcAdAs8s7s',
    'CO:BB:40:srp:Ax6c6d',
  ]) {
    assert.throws(() => parseScenario(bad))
  }
  assert.throws(() => comboWeight(parseScenario(), 'IP', 'AdAd'))
})
