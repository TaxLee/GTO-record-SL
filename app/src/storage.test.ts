import test from 'node:test'
import assert from 'node:assert/strict'
import { result, stats, validChips } from './logic'
import { blank, presets } from './model'
import type { Data, Rule, Session } from './model'
import { csv, dateOK, mergeData, readBackup, validate } from './storage'

function fixture(): Data {
  const saved: Rule = {
    ...presets[1],
    id: 'custom',
    name: '朋友局',
    players: ['甲', '乙'],
    blinds: '5 / 10',
    buy: 10000,
    add: 5000,
    used: 1741000000000,
  }
  const quick: Session = {
    id: 'quick',
    date: '2024-02-29',
    title: '午后',
    note: '昨天输了 350',
    rule: blank,
    created: 1741000000000,
    quick: -35000,
    hands: [],
  }
  const table: Session = {
    id: 'table',
    date: '2026-11-08',
    title: '周末',
    note: '',
    created: 1741000000001,
    rule: structuredClone(saved),
    closed: true,
    me: 'a',
    minutes: 150,
    players: [
      {
        id: 'a',
        name: '甲',
        out: 17000,
        buys: [
          { id: 'a1', at: 1, chips: 10000 },
          { id: 'a2', at: 3, chips: 5000 },
        ],
      },
      { id: 'b', name: '乙', out: 8000, buys: [{ id: 'b1', at: 2, chips: 10000 }] },
    ],
    hands: [
      {
        id: 'hand',
        board: '2s 8h Jd',
        note: '',
        rows: [
          { name: '甲', pos: 'BTN', cards: 'As Kh', streets: [8000, null, 0, null] },
          { name: '乙', pos: 'BB', cards: '', streets: [2000, 0, 7500, 2500] },
        ],
      },
    ],
  }
  return { templates: [saved], sessions: [quick, table] }
}
const serialize = (data: Data) => JSON.stringify({ format: 'pocket-log', version: 1, data })
function rejectChange(change: (data: Data) => void) {
  const source = fixture()
  change(source)
  assert.throws(() => readBackup(serialize(source)))
}

test('完整备份往返保留规则快照、流水、零值、未填街和个人总额', () => {
  const data = fixture()
  const restored = readBackup(serialize(data))
  assert.deepEqual(restored, data)
  assert.equal(stats(restored.sessions).total, 65000)
  restored.templates[0].rate = 100
  restored.templates[0].players?.pop()
  assert.equal(result(restored.sessions[1]), 100000)
  assert.deepEqual(restored.sessions[1].rule.players, ['甲', '乙'])
  restored.templates = []
  assert.deepEqual(readBackup(serialize(restored)).sessions, data.sessions)
})

test('允许待核对中间状态、速记补全整桌和没有手牌的记录', () => {
  const data = fixture()
  const table = data.sessions[1]
  table.closed = false
  table.players![1].out = null
  table.hands = []
  assert.equal(stats(readBackup(serialize(data)).sessions).count, 1)
  table.quick = 200
  const s = stats(readBackup(serialize(data)).sessions)
  assert.equal(s.total, -34800)
  assert.equal(s.pending.length, 1)
  assert.equal(s.count, 2)
})

test('重复导入按 ID 去重，同日同额但不同 ID 保留，两次导入结果一致', () => {
  const local = fixture()
  const backup = readBackup(serialize(local))
  const same = mergeData(local, backup, false)
  assert.deepEqual(same, { conflicts: 0, added: 0, data: local })
  backup.sessions.push({ ...backup.sessions[0], id: 'another' })
  const merged = mergeData(local, backup, false)
  assert.equal(merged.conflicts, 0)
  assert.equal(merged.added, 1)
  assert.equal(stats(merged.data.sessions).count, 3)
  const repeated = mergeData(merged.data, backup, true)
  assert.deepEqual(repeated, { conflicts: 0, added: 0, data: merged.data })
})

test('同 ID 金额或模板有冲突时可分别保留本机或采用备份，预览无副作用', () => {
  const local = fixture()
  const remote = readBackup(serialize(local))
  remote.sessions[0].quick = 8000
  remote.templates[0].rate = 100
  const before = structuredClone(local)
  const keep = mergeData(local, remote, false)
  const replace = mergeData(local, remote, true)
  assert.equal(keep.conflicts, 2)
  assert.equal(replace.conflicts, 2)
  assert.deepEqual(keep.data, local)
  assert.deepEqual(replace.data, remote)
  assert.deepEqual(local, before)
  assert.equal(stats(keep.data.sessions).total, 65000)
  assert.equal(stats(replace.data.sessions).total, 108000)
})

test('损坏、格式不匹配、版本未知、缺失集合和重复 ID 的备份均拒绝', () => {
  const raw = serialize(fixture())
  for (const invalid of [
    '',
    '{',
    'null',
    '[]',
    '{}',
    raw.slice(0, -1),
    raw.replace('pocket-log', 'unrelated'),
    raw.replace('"version":1', '"version":4'),
    raw.replace('"templates"', '"missing"'),
  ]) {
    assert.throws(() => readBackup(invalid))
  }
  rejectChange((d) => d.sessions.push(d.sessions[0]))
  rejectChange((d) => d.templates.push(d.templates[0]))
  rejectChange((d) => d.sessions[1].hands.push(d.sessions[1].hands[0]))
  rejectChange((d) => (d.sessions[1].players![1].id = 'a'))
  rejectChange((d) => (d.sessions[1].players![0].buys[1].id = 'a1'))
  rejectChange((d) => (d.sessions[0].id = ''))
})

test('日期需为真实的 YYYY-MM-DD，拒绝不支持的单价、上限与内置模板占用', () => {
  assert.equal(dateOK('2024-02-29'), true)
  for (const date of ['2026-02-29', '2026-04-31', '2026-1-01', '2026-01-01T00:00Z', '']) {
    assert.equal(dateOK(date), false)
    rejectChange((d) => (d.sessions[0].date = date))
  }
  rejectChange((d) => (d.templates[0].id = presets[0].id))
  rejectChange((d) => (d.templates[0].rate = null))
  rejectChange((d) => (d.templates[0].cap = null))
  rejectChange((d) => Object.assign(d.sessions[1].rule, { rate: 51 }))
  rejectChange((d) => Object.assign(d.sessions[1].rule, { cap: 3000 }))
  rejectChange((d) => (d.templates[0].buy = -10))
})

test('拒绝不完整速记、无单价筹码、换算冲突与单场或所有场次金额溢出', () => {
  rejectChange((d) => delete d.sessions[0].quick)
  rejectChange((d) => (d.sessions[0].chips = -350))
  rejectChange((d) => Object.assign(d.sessions[0], { chips: 700, rule: presets[0] }))
  rejectChange((d) => (d.sessions[0].quick = 0.5))
  rejectChange((d) => (d.sessions[0].quick = Number.MAX_SAFE_INTEGER + 1))
  rejectChange((d) => (d.sessions[0].quick = -Number.MAX_SAFE_INTEGER))
  rejectChange((d) => (d.sessions[0].minutes = -1))
  const data = fixture()
  Object.assign(data.sessions[0], { chips: -700, rule: presets[0] })
  assert.equal(result(readBackup(serialize(data)).sessions[0]), -35000)
})

test('拒绝整桌错误：负数/小数、累计越界、已关闭但未核平、无效玩家引用', () => {
  rejectChange((d) => (d.sessions[1].players![0].buys[0].chips = -1))
  rejectChange((d) => (d.sessions[1].players![1].out = 12.3))
  rejectChange((d) => (d.sessions[1].players![0].out = null))
  rejectChange((d) => (d.sessions[1].players![0].out = 17001))
  rejectChange((d) => (d.sessions[1].me = 'missing'))
  const max = Math.floor(Number.MAX_SAFE_INTEGER / 100)
  assert.equal(validChips(max), true)
  rejectChange((d) => {
    d.sessions[1].closed = false
    d.sessions[1].players![0].buys[0].chips = max
  })
  rejectChange((d) => {
    d.sessions[1].closed = false
    d.sessions[1].players![0].out = max
  })
})

test('拒绝手牌数据错误：街数不符、无效数值、不完整但已超上限，允许无限额', () => {
  for (const streets of [
    [1, 2, 3],
    [0, 0, 0, 0, 0],
    [0, 0.5, null, 0],
    [-1, 0, 0, null],
    [null, 8000, 4001, null],
    [2000, 0, 7500, 2501],
  ]) {
    rejectChange((d) => (d.sessions[1].hands[0].rows[0].streets = streets))
  }
  const data = fixture()
  data.sessions[1].rule.cap = 0
  data.sessions[1].hands[0].rows[0].streets = [null, 15000, 0, 0]
  assert.deepEqual(readBackup(serialize(data)), data)
})

test('CSV 只导出有效个人盈亏，金额单位为元，正确引用逗号和引号', () => {
  const data = fixture()
  data.sessions[0].title = '日期,"甲"'
  data.sessions[0].note = '=1+2'
  const text = csv(validate(data))
  assert.ok(text.startsWith('\uFEFF日期,'))
  assert.match(text, /"日期,""甲"""/)
  assert.ok(text.includes(',"\'=1+2"'))
  assert.ok(text.includes(',-350.00,'))
  assert.ok(text.includes(',0.5,12000,1000.00,150,'))
  data.sessions[1].closed = false
  assert.equal(csv(data).split('\r\n').length, 2)
})

test('同一记录仅字段顺序不同，重复导入不产生冲突', () => {
  const current = fixture(),
    imported = fixture()
  imported.sessions[0] = Object.fromEntries(Object.entries(imported.sessions[0]).reverse()) as Session
  assert.equal(mergeData(current, imported, false).conflicts, 0)
})

test('写入队列仅从已提交版本前进，失败后禁止后续操作误认其他窗口的版本', async () => {
  const { ledgerWriter } = await import('./storage')
  const attempts: number[] = []
  const write = ledgerWriter(0, async ({ version }) => {
    attempts.push(version)
    if (version === 2) throw Error('其他窗口已修改')
  })
  const results = await Promise.allSettled([1, 2, 3].map(version => write({ version, data: fixture() })))
  assert.deepEqual(results.map(r => r.status), ['fulfilled', 'rejected', 'rejected'])
  assert.deepEqual(attempts, [1, 2])
  await assert.rejects(write({ version: 2, data: fixture() }))
  assert.deepEqual(attempts, [1, 2])
  const fresh = ledgerWriter(2, async ({ version }) => { attempts.push(version) })
  await fresh({ version: 3, data: fixture() })
  await assert.rejects(fresh({ version: 5, data: fixture() }))
  assert.deepEqual(attempts, [1, 2, 3])
})

test('旧版封顶盲注异常保留历史，模板和场次共用规则，正常边界不报警', async () => {
  const { cappedBlindWarnings } = await import('./storage')
  const original = fixture()
  for (const version of [1, 2, 3]) {
    const source = structuredClone(original)
    const oversize = version === 1 ? { blinds: '5000 / 12500' } : { sb: 5000, bb: 12500, blinds: '5000 / 12500' }
    Object.assign(source.templates[0], oversize)
    Object.assign(source.sessions[0].rule, oversize, { cap: 12000 })
    Object.assign(source.sessions[1].rule, oversize)
    const data = readBackup(JSON.stringify({ format: 'pocket-log', version, data: source }))
    assert.deepEqual(data, source)
    assert.equal(cappedBlindWarnings(data), 3)
    for (const r of [data.templates[0], ...data.sessions.map(s => s.rule)]) {
      r.sb = 5000
      r.bb = 12000
      r.blinds = '5000 / 12000'
    }
    assert.equal(cappedBlindWarnings(data), 0)
  }
})
