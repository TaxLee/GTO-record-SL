import { test } from 'node:test'
import assert from 'node:assert/strict'
import { result, stats } from './logic'
import { blank, money, presets, type Rule, type Session } from './model'
import { backupJSON, csv, readBackup, validate } from './storage'
import {
  autoRule,
  bbLabel,
  blindKey,
  convert,
  makeStakes,
  maxChips,
  parseYuan,
  rateKey,
  rateLabel,
  resolveStakes,
  validStakes,
} from './stakes'

const configure = (ch: string, yuan: string, small = '5', big = '10') => {
  const { rule, error } = resolveStakes({ ch, yuan, small, big }, presets[0])
  assert.equal(error, '')
  return autoRule(rule)
}
const entry = (id: string, rule: Rule, chips: number): Session => ({
  id,
  rule,
  chips,
  quick: convert(chips, rule),
  date: '2026-12-20',
  created: 2,
  title: '',
  note: '',
  hands: [],
})
test('等值比例统一分组，旧版单价不变，自定义金额严格按整分解析', () => {
  for (const [chips, price] of [
    [1, 100],
    [2, 50],
    [10, 10],
    [100, 1],
    [50, 2],
  ]) {
    const rule = configure(String(chips), '1')
    assert.equal(rule.rate, price)
    assert.equal(rateKey(rule), String(price))
    assert.equal(rateKey(configure(String(chips * 50), '50')), rateKey(rule))
    assert.equal(convert(500, rule), 500 * price)
    if (price === 50 || price === 100) assert.equal(rule.id, price + '-0')
  }
  assert.equal(parseYuan('0.29'), 29)
  assert.equal(parseYuan('.5'), 50)
  assert.equal(parseYuan('1.'), 100)
  for (const input of ['0.001', '-1', '1.444', '1e3', '', '.', '100000000000000'])
    assert.ok(Number.isNaN(parseYuan(input)))
})
test('按净筹码一次取整，半分对称舍入，重复编辑不损失精度', () => {
  const r = configure('3', '1.00')
  assert.equal(rateKey(r), '100/3')
  assert.equal(rateLabel(r), '3 分 = ¥1.00')
  assert.deepEqual(
    [1, 2, 3, -1, -2, -3, 0].map((n) => convert(n, r)),
    [33, 67, 100, -33, -67, -100, 0],
  )
  const half = configure('200', '1')
  assert.equal(convert(1, half), 1)
  assert.equal(convert(-1, half), -1)
  assert.equal(convert(1, configure('1000', '1')), 0)
  assert.equal(convert(1000, configure('1000', '1')), 100)
  for (const c of [
    r,
    half,
    configure('1000', '7.33'),
    configure('12', '122.39'),
    configure('400', '0.01'),
    ...presets,
    blank,
  ]) {
    const normalized = resolveStakes(makeStakes(c), c)
    assert.equal(normalized.error, '')
    assert.equal(rateKey(normalized.rule), rateKey(c))
  }
})
test('正整数盲注，合法相同盲注，未知和旧版说明不会丢失', () => {
  const old = { ...presets[0], blinds: ' 5 / 10 ' }
  assert.equal(blindKey(old), '5/10')
  assert.equal(bbLabel(-120, old), '−12 BB')
  assert.equal(bbLabel(20, blank), '')
  assert.equal(bbLabel(600, configure('3', '1', '30', '30')), '+20 BB')
  const note = { ...old, blinds: '5/10/20 带前注' }
  assert.equal(resolveStakes(makeStakes(note), note).rule.blinds, note.blinds)
  assert.equal(bbLabel(100, note), '')
  assert.ok(resolveStakes({ ...makeStakes(presets[1]), small: '500', big: '12500' }, presets[1]).error)
  const invalid = [
    ['2', ''],
    ['', '1'],
    ['1.5', '3'],
    ['0', '1'],
    ['2', '1'],
    ['-2', '1'],
    ['4', '-10'],
    ['1', '1e3'],
  ]
  for (const [small, big] of invalid) {
    assert.ok(resolveStakes({ ...makeStakes(old), small, big }, old).error)
  }
  for (const [ch, yuan] of [
    ['', '1'],
    ['-1', '3'],
    ['3.2', '2'],
    ['1', '0'],
    ['4', '0.001'],
    ['0', '10'],
  ])
    assert.ok(resolveStakes({ ...makeStakes(old), ch, yuan }, old).error)
})
test('换算中间乘积可超安全整数，结果越界拒绝，展示金额守住最后一分', () => {
  const r = configure('3', '2')
  assert.equal(convert(maxChips, r), Number((BigInt(maxChips) * 200n + 1n) / 3n))
  assert.ok(Number.isNaN(convert(maxChips, configure('1', '2'))))
  assert.equal(money(Number.MAX_SAFE_INTEGER), '+¥90,071,992,547,409.91')
  for (const bad of [
    { rate: 0 },
    { rate: 0.5 },
    { rate: -2 },
    { lot: 0 },
    { lot: null },
    { lot: 1.5 },
    { bb: 5 },
    { sb: 4, bb: 2 },
    { blinds: '3/4' },
    { rate: null, lot: 3 },
  ])
    assert.equal(validStakes({ ...r, ...bad } as Rule), false)
  assert.throws(() =>
    validate({ templates: [], sessions: [entry('overflow', configure('1', '2'), maxChips)] }),
  )
})
test('跨单价统计及旧、新备份兼容，CSV 含精确比例和大小盲', () => {
  const rule = configure('3', '1', '10', '20')
  const data = {
    templates: [{ ...rule, id: 'three' }],
    sessions: [entry('a', rule, -2), entry('b', presets[0], 40), entry('c', configure('100', '1'), 100)],
  }
  assert.equal(stats(data.sessions).total, 2033)
  const restored = readBackup(backupJSON(data))
  assert.deepEqual(restored, JSON.parse(JSON.stringify(data)))
  assert.ok(csv(restored).includes(',10,20,3,1.00,"10 / 20"'))
  const old = entry('v1', { ...presets[0], blinds: '字段保留' }, 100)
  assert.equal(
    result(
      readBackup(
        JSON.stringify({ format: 'pocket-log', version: 1, data: { templates: [], sessions: [old] } }),
      ).sessions[0],
    ),
    5000,
  )
  assert.throws(() => readBackup(backupJSON(data).replace('"version":3', '"version":1')))
  assert.throws(() => readBackup(backupJSON(data).replace('"lot":3', '"lot":0')))
  assert.throws(() => readBackup(backupJSON(data).replace('"quick":-67', '"quick":-66')))
})
test('三人核平和个人结果采用相同人民币舍入口径', () => {
  const s: Session = {
    ...entry('t', configure('3', '1'), 1),
    closed: true,
    players: [1, 1, -2].map((delta, i) => ({
      id: 'p' + i,
      name: 'p' + i,
      buys: [{ id: 'a', chips: 10, at: 1 }],
      out: 10 + delta,
    })),
  }
  for (const [i, n] of [33, 33, -67].entries()) {
    const row = { ...s, me: 'p' + i }
    assert.equal(result(row), n)
    assert.equal(stats(validate({ sessions: [row], templates: [] }).sessions).total, n)
  }
})
