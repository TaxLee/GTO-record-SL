import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  deals,
  fromHand,
  handoff,
  inspectResult,
  metrics,
  pocketCFR,
  readCombos,
  type SolveRequest,
} from './solver'
import reference from './openSpiel.json'
import { exampleHand, exampleRule } from './examples'
import { backupJSON, readBackup, mergeData } from './storage'
import { parseCards, deck } from './cards'

const first = reference[0].request as SolveRequest
test('牌面输入兼容大小写、紧凑字符串、花色和 10', () => {
  assert.deepEqual(parseCards('a♠️kh 10D，2♣'), ['As', 'Kh', 'Td', '2c'])
  assert.deepEqual(parseCards(deck.join('')), deck)
  assert.equal(parseCards('Ah?'), null)
  assert.equal(new Set(deck).size, 52)
  assert.deepEqual(readCombos('A♠️ Q♠，JsTs'), first.ip)
})
test('OpenSpiel 与 Pocket 的三组 CFR+ 策略、解析频率及最佳回应误差', async () => {
  for (const ref of reference) {
    const req = ref.request as SolveRequest
    const ext = inspectResult(ref, req)
    const local = await pocketCFR.solve(req)
    const expected = req.bet / (req.pot + req.bet)
    for (const result of [ext, local]) {
      assert.ok(result.ipBet[0] > 0.999)
      assert.ok(Math.abs(result.ipBet[1] - expected) < 0.0002)
      assert.ok(Math.abs(result.oopCall[0] - (1 - expected)) < 0.0002)
      assert.ok(result.nashConv / req.pot < 0.0001)
    }
    assert.ok(Math.abs(ext.ipBet[1] - local.ipBet[1]) < 1e-8)
    assert.ok(Math.abs(ext.oopCall[0] - local.oopCall[0]) < 1e-8)
    assert.ok(Math.abs(ext.nashConv - local.nashConv) < 1e-7)
  }
})
test('河牌明牌、平分、零到达、阻断和格式边界', async () => {
  const q = { ...first, ip: ['AsQs'] }
  assert.deepEqual(metrics(q, [1], [0]).ip, [{ check: 280, bet: 280 }])
  assert.equal(metrics(q, [0], [0]).oop[0].call, null)
  assert.equal(
    metrics({ ...q, board: ['As', 'Ks', 'Qs', 'Js', 'Ts'], ip: ['2c2d'] }, [1], [1]).ip[0].bet,
    140,
  )
  assert.equal(deals({ ...first, oop: ['KdQd', 'JsTc'] }).length, 3)
  assert.throws(() => deals({ ...q, ip: ['QsAs', 'AsQs'] }))
  assert.throws(() => deals({ ...q, oop: ['AcAs'] }))
  assert.throws(() => deals({ ...q, bet: 1000 }))
  assert.throws(() => deals({ ...q, ip: ['QhQs'] }))
  assert.throws(() => inspectResult(reference[1], first))
  assert.throws(() => inspectResult({ ...reference[0], ipBet: [1, -1] }, first))
  assert.throws(() => inspectResult({ ...reference[0], nashConv: 0 }, first))
})
test('从回放恢复河牌前状态，不泄漏姓名、备注或货币，无法推断的金额留空', () => {
  assert.deepEqual(fromHand(exampleHand, exampleRule), {
    board: 'Qh 8s 6s 2c 7h',
    ip: 'AsQs',
    oop: 'KdQd',
    stack: '860',
    pot: '280',
    bet: '140',
  })
  assert.equal(
    fromHand({ ...exampleHand, timeline: { ...exampleHand.timeline!, stacks: [1000, null] } }, exampleRule)
      .stack,
    '',
  )
  const info = handoff(exampleHand, exampleRule)
  assert.equal(info.actions.length, 13)
  assert.doesNotMatch(JSON.stringify(info), /对手|按钮位|name|rate|practice/)
  const multi = fromHand({ ...exampleHand, rows: [...exampleHand.rows, exampleHand.rows[0]] })
  assert.equal(multi.pot, '')
  assert.equal(multi.ip, '')
})
test('独立手牌备份及冲突恢复，损坏的行动拒绝，旧版兼容', () => {
  const data = {
    sessions: [],
    templates: [],
    studies: [{ ...exampleHand, study: { sb: 5, bb: 10, cap: 0 as const } }],
  }
  const json = backupJSON(data)
  assert.deepEqual(readBackup(json), data)
  assert.deepEqual(mergeData({ templates: [], sessions: [] }, data, false), {
    data,
    conflicts: 0,
    added: 1,
  })
  assert.equal(mergeData(data, data, true).added, 0)
  assert.throws(() => readBackup(json.replace('"seat":0', '"seat":42')))
  assert.throws(() => readBackup(json.replace('"amount":5', '"amount":6')))
  assert.deepEqual(
    readBackup('{"format":"pocket-log","version":2,"data":{"sessions":[],"templates":[]}}'),
    { sessions: [], templates: [] },
  )
})
