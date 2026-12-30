// Build the app first with npm run build. Then, from the project directory:
// npm install --prefix /tmp/pocket-qa jsdom@31.3.0 fake-indexeddb@6.2.9
// NODE_PATH=/tmp/pocket-qa/node_modules node --test tests/flows.cjs
// Node 24. Runs the production React bundle in an isolated DOM. No HTTP server,
// real browser profile, service worker or user data is accessed by this test.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { JSDOM, VirtualConsole } = require('jsdom')
const { IDBFactory } = require('fake-indexeddb')
const dist = path.resolve(__dirname, '../dist')
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
const bundle = fs.readFileSync(path.join(dist, html.match(/src="([^"]+\.js)"/)[1]), 'utf8')

async function openApp(t, factory = new IDBFactory(), draft = {}, media = {}) {
  const errors = [],
    dialogs = []
  const vc = new VirtualConsole()
  vc.on('jsdomError', (error) => errors.push(error.cause || error))
  vc.on('error', (...msg) => errors.push(msg.join(' ')))
  const { window: w } = new JSDOM(html, {
    url: 'https://pocket.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
  })
  Object.assign(w, {
    indexedDB: factory,
    scrollTo() {},
    structuredClone,
    confirm(msg) {
      dialogs.push(msg)
      return true
    },
  })
  for (const [k, v] of Object.entries(draft)) w.localStorage.setItem(k, v)
  const appearance = new w.EventTarget()
  appearance.matches = !!media.dark
  const motion = new w.EventTarget()
  motion.matches = !!media.reduce
  const compact = new w.EventTarget()
  compact.matches = !!media.compact
  w.matchMedia = (q) => q.includes('color-scheme') ? appearance : q.includes('reduced-motion') ? motion : compact
  const boot = w.document.querySelector('head script:not([src])')
  if (boot) w.eval(boot.textContent)
  const initialTheme = w.document.documentElement.dataset.theme
  const all = (css) => [...w.document.querySelectorAll(css)].filter((el) => !el.closest('[hidden]'))
  const one = (css, i = 0) => {
    const el = all(css)[i]
    assert.ok(el, 'Missing ' + css + ' on ' + all('main')[0]?.textContent)
    return el
  }
  const text = () => one('main').textContent
  const btn = (label) => {
    const el = all('button').find((b) =>
      label instanceof RegExp
        ? label.test(b.textContent)
        : b.textContent.trim() === label || b.getAttribute('aria-label') === label,
    )
    assert.ok(el, 'Missing ' + label + ' on ' + text())
    return el
  }
  async function tick() {
    await delay(30)
    if (errors.length) throw errors[0]
    assert.equal(all('.fail').length, 0, 'IndexedDB transaction failed')
  }
  async function click(label) {
    const el = typeof label === 'object' && label.nodeType ? label : btn(label)
    assert.ok(!el.disabled, 'Disabled control ' + el.textContent)
    el.click()
    await tick()
  }
  async function input(css, value, index) {
    const el = one(css, index)
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set
    setter.call(el, String(value))
    el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    await tick()
  }
  async function data() {
    const request = (r) =>
      new Promise((resolve, reject) => {
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
    const db = await request(factory.open('pocket-log', 1))
    const snapshot = await request(db.transaction('ledger').objectStore('ledger').get('main'))
    db.close()
    return snapshot?.data || { sessions: [], templates: [] }
  }
  t.after(() => {
    w.close()
    assert.deepEqual(errors, [])
  })
  w.eval(bundle)
  for (let i = 0; i < 100 && !all('.quick').length; i++) await tick()
  one('.quick')
  return { one, all, input, text, btn, click, data, dialogs, w, tick, appearance, initialTheme }
}

test('个人金额草稿恢复、输赢统计、历史更正、撤销和重新读取 IndexedDB', async (t) => {
  const db = new IDBFactory()
  const a = await openApp(t, db)
  await a.click('输了')
  await a.input('[aria-label="输赢金额"]', '350')
  const b = await openApp(t, db, Object.fromEntries(Object.entries(a.w.localStorage)))
  assert.equal(b.one('[aria-label="输赢金额"]').value, '350')
  assert.match(b.text(), /净亏.*350\.00/)
  await b.click('保存记录')
  assert.equal((await b.data()).sessions[0].quick, -35000)
  assert.equal(b.one('[aria-label="输赢金额"]').value, '')
  await b.click('统计')
  assert.match(b.text(), /−¥350\.00/)
  await b.click('历史')
  await b.click(b.one('.ledgerRows button'))
  await b.click('修改')
  await b.input('[aria-label="输赢金额"]', '15.05')
  await b.click('保存修改')
  assert.equal((await b.data()).sessions[0].quick, -1505)
  await b.click('撤销')
  const c = await openApp(t, db)
  assert.match(c.text(), /−¥350\.00/)
  assert.equal((await c.data()).sessions.length, 1)
  await c.click('历史')
  await c.click(c.one('.ledgerRows button'))
  await c.click('删除记录')
  assert.equal((await c.data()).sessions.length, 0)
  await c.click('撤销')
  assert.equal((await c.data()).sessions.length, 1)
})

test('整桌买入、补码、差额、核平、四街复盘及历史配置复用', async (t) => {
  const { input, one, text, click, btn, data } = await openApp(t)
  await click('新开一局')
  await click('12000 分封顶')
  await input('[aria-label="添加玩家"]', '甲，乙')
  await click('添加')
  await click('甲')
  await click('确认开局')
  for (const [i, amount, submit] of [
    [0, 10000, '确认首次买入'],
    [0, 5000, '确认补码'],
    [1, 10000, '确认首次买入'],
  ]) {
    await click(one('.tl-name', i))
    await input('.tl-amount', amount)
    await click(submit)
  }
  assert.match(text(), /25,000/)
  await delay(380)
  await click('全桌结算')
  await input('[aria-label="甲离桌筹码"]', 17000)
  assert.ok(btn('核平并结束').disabled)
  await input('[aria-label="乙离桌筹码"]', 7900)
  assert.match(text(), /少了 100 分/)
  assert.ok(btn('核平并结束').disabled)
  await input('[aria-label="乙离桌筹码"]', 8000)
  await click('核平并结束')
  assert.match(text(), /我的净盈亏\+¥1,000\.00/)
  const row = (await data()).sessions[0]
  assert.equal(row.closed, true)
  assert.equal(row.players[0].buys.length, 2)
  assert.equal(row.me, row.players[0].id)
  await click(/^手牌复盘/)
  await click('记录一手')
  const street = 'input[placeholder="未知"]'
  for (const [i, v] of [2000, 0, 7500, 2501].entries()) await input(street, v, i)
  await click('保存手牌')
  assert.match(text(), /最多可填 2500 分/)
  assert.equal((await data()).sessions[0].hands.length, 0)
  assert.equal(one(street, 3).value, '2501')
  await input(street, 2500, 3)
  await click('增加玩家')
  await input(street, 12000, 4)
  await click('保存手牌')
  const hand = (await data()).sessions[0].hands[0]
  assert.deepEqual(hand.rows[0].streets, [2000, 0, 7500, 2500])
  assert.deepEqual(hand.rows[1].streets, [12000, null, null, null])
  assert.match(text(), /记录不完整/)
  await click('返回')
  await click('按此配置再开一局')
  await click('1 元 / 分')
  await click('确认开局')
  const [fresh, old] = (await data()).sessions
  assert.notEqual(fresh.id, old.id)
  assert.equal(fresh.rule.rate, 100)
  assert.equal(old.rule.rate, 50)
  assert.equal(fresh.hands.length, 0)
  assert.equal(fresh.players.length, 2)
  for (const p of fresh.players) {
    assert.equal(p.buys.length, 0)
    assert.equal(p.out, null)
  }
  await click('统计')
  assert.match(text(), /\+¥1,000\.00/)
})

test('速记补全整桌保留原值，冲突明确确认，核平后只计一次', async (t) => {
  const { click, input, one, text, data, dialogs } = await openApp(t)
  await click('输了')
  await input('[aria-label="输赢金额"]', '350')
  await click('保存记录')
  const original = (await data()).sessions[0]
  await click(one('.ledgerRows button'))
  await click('补全整桌记录')
  await click('5 毛 / 分')
  await click('无上限')
  await input('[aria-label="添加玩家"]', '甲，乙')
  await click('添加')
  await click('甲')
  await click('补全为整桌记录')
  assert.match(text(), /暂按个人速记统计−¥350\.00/)
  for (const i of [0, 1]) {
    await click(one('.tl-name', i))
    await input('.tl-amount', 10000)
    await click('确认首次买入')
  }
  await delay(380)
  await click('全桌结算')
  await input('[aria-label="甲离桌筹码"]', 11000)
  await input('[aria-label="乙离桌筹码"]', 9000)
  await click('核平并结束')
  assert.match(dialogs.at(-1), /−¥350\.00.*\+¥500\.00/)
  assert.equal((await data()).sessions.length, 1)
  assert.equal((await data()).sessions[0].id, original.id)
  await click('统计')
  assert.match(text(), /累计净盈亏1 场\+¥500\.00/)
})

test('JSON 导出至内存、空库导入、重复恢复、冲突选择和坏文件拒绝', async (t) => {
  const src = await openApp(t)
  await src.click('筹码')
  await src.input('[aria-label="筹码分"]', '1000')
  await src.click('保存记录')
  assert.equal((await src.data()).sessions.length, 0)
  await src.click(/5 毛.*无上限/)
  await src.click('保存记录')
  assert.equal((await src.data()).sessions[0].quick, 50000)
  await src.click('数据与设置')
  let blob
  src.w.Blob = Blob
  src.w.URL.createObjectURL = (b) => {
    blob = b
    return 'blob:pocket.test/mock'
  }
  src.w.URL.revokeObjectURL = () => {}
  src.w.HTMLAnchorElement.prototype.click = () => {}
  await src.click(/导出完整备份/)
  const raw = await blob.text()
  const dst = await openApp(t)
  await dst.click('数据与设置')
  const upload = async (value) => {
    const input = dst.one('input[type="file"]')
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File([value], 'backup.json')],
    })
    input.dispatchEvent(new dst.w.Event('change', { bubbles: true }))
    await dst.tick()
  }
  await upload(raw)
  assert.match(dst.text(), /新增 1 项，冲突 0 项/)
  assert.equal((await dst.data()).sessions.length, 0)
  await dst.click('确认导入')
  const before = await dst.data()
  assert.deepEqual(before, JSON.parse(raw).data)
  await upload(raw)
  assert.match(dst.text(), /新增 0 项，冲突 0 项/)
  await dst.click('确认导入')
  assert.deepEqual(await dst.data(), before)
  await upload('{bad')
  assert.match(dst.one('[role="status"]').textContent, /损坏/)
  assert.deepEqual(await dst.data(), before)
  const changed = JSON.parse(raw)
  Object.assign(changed.data.sessions[0], { chips: 2000, quick: 100000 })
  await upload(JSON.stringify(changed))
  assert.match(dst.text(), /冲突 1 项/)
  await dst.input('select[aria-label="冲突处理"]', 1)
  await dst.click('确认导入')
  assert.equal((await dst.data()).sessions[0].quick, 100000)
  await dst.click('撤销')
  assert.deepEqual(await dst.data(), before)
})

test('四日跨单价速记、时长覆盖、按日回撤和统计筛选', async (t) => {
  const { click, input, one, data } = await openApp(t)
  const rows = [
    ['赢了', 1000, /5 毛.*无上限/, 120],
    ['输了', 400, /1 元.*12000/, 0],
    ['持平', 0, null, 60],
    ['赢了', 100, null, 60],
  ]
  for (const [i, [sign, amount, template, minutes]] of rows.entries()) {
    if (i) await delay(560)
    await input('[aria-label="牌局日期"]', '2024-01-0' + (i + 1))
    await click(sign)
    if (template) {
      await click('筹码')
      await click(template)
      await input('[aria-label="筹码分"]', amount)
    } else if (amount) await input('[aria-label="输赢金额"]', amount)
    if (minutes) {
      await click('更多信息')
      await input('.quick input[placeholder="如 120"]', minutes)
    }
    await click('保存记录')
  }
  assert.equal((await data()).sessions.length, 4)
  await click('统计')
  const report = () => one('.in-summary').textContent
  assert.match(report(), /4 场\+¥200\.00/)
  assert.match(report(), /赢 2输 1平 1/)
  assert.match(report(), /盈利场次占比50%/)
  assert.match(report(), /按日最大回撤¥400\.00/)
  assert.match(report(), /场均盈亏\+¥50\.00单场中位数\+¥50\.00/)
  assert.match(report(), /每小时净盈亏 \+¥150\.00.*3 场，共 4 小时/)
  await click('筛选单价、盲注和规则')
  await input('select[aria-label="单价"]', '50')
  assert.match(report(), /1 场\+¥500\.00/)
  await input('select[aria-label="单价"]', 'null')
  assert.match(report(), /2 场\+¥100\.00/)
})

test('自定义比例和大小盲草稿恢复、无效值拦截、历史更正与两项筛选', async (t) => {
  const db = new IDBFactory()
  const a = await openApp(t, db)
  await a.click('筹码')
  await a.click('输了')
  await a.input('[aria-label="筹码分"]', '2000')
  await a.click('自定义')
  await a.input('[aria-label="比例筹码分"]', '1000')
  await a.input('[aria-label="比例现金元"]', '50')
  await a.input('[aria-label="小盲"]', '5')
  await a.click('保存记录')
  assert.equal((await a.data()).sessions.length, 0)
  const { click, input, one, text, data } = await openApp(
    t,
    db,
    Object.fromEntries(Object.entries(a.w.localStorage)),
  )
  assert.equal(one('[aria-label="小盲"]').value, '5')
  await input('[aria-label="大盲"]', '2')
  assert.match(text(), /小盲不能高于大盲/)
  await click('5/10')
  assert.match(text(), /本场净亏 ¥100.00 · −200 BB/)
  await click('保存记录')
  let s = (await data()).sessions[0]
  assert.deepEqual([s.rule.rate, s.rule.sb, s.rule.bb, s.quick, s.chips], [5, 5, 10, -10000, -2000])
  await click(one('.ledgerRows button'))
  assert.match(text(), /−200 BB/)
  await click('修改')
  await click('10/20')
  await click('保存修改')
  s = (await data()).sessions[0]
  assert.equal(s.rule.blinds, '10 / 20')
  assert.equal(s.quick, -10000)
  await click('统计')
  await click('筛选单价、盲注和规则')
  await input('select[aria-label="单价"]', '5')
  await input('select[aria-label="盲注"]', 'pair:10/20')
  assert.match(one('.in-summary').textContent, /1 场−¥100.00/)
  await click('盲注')
  assert.match(one('.in-group').textContent, /盲注 10\/20/)
  await input('select[aria-label="盲注"]', 'null')
  assert.match(text(), /暂无记录/)
})

test('自定义模板、非整除比例、个人统计、整桌改价和重新开局互不串用', async (t) => {
  const { input, click, one, text, data, dialogs } = await openApp(t)
  await click('新开一局')
  await click('自定义')
  await input('[aria-label="比例筹码分"]', 3)
  await input('[aria-label="比例现金元"]', 1)
  await click('1/2')
  await input('[aria-label="添加玩家"]', '甲,乙,丙')
  await click('添加')
  await click('甲')
  await click('常用金额与模板管理')
  await input('input[placeholder="例如 周五朋友局"]', '三分一元')
  await click('保存为模板')
  assert.equal((await data()).templates[0].lot, 3)
  await click('确认开局')
  for (const i of [0, 1, 2]) {
    await click(one('.tl-name', i))
    await input('.tl-amount', 10)
    await click('确认首次买入')
  }
  await delay(380)
  await click('全桌结算')
  for (const [name, value] of [
    ['甲', 11],
    ['乙', 11],
    ['丙', 8],
  ])
    await input('[aria-label="' + name + '离桌筹码"]', value)
  assert.match(text(), /金额合计尾差 −¥0.01/)
  assert.equal(one('.tl-net b', 2).textContent, '−¥0.67')
  await click('核平并结束')
  assert.match(text(), /我的净盈亏\+¥0.33/)
  await click('编辑牌局信息')
  await click('1 毛 / 分')
  await click('2/5')
  await click('保存修改')
  assert.match(dialogs.at(-1), /从 \+¥0.33 改为 \+¥0.10/)
  const after = await data()
  assert.deepEqual([after.templates[0].lot, after.templates[0].bb], [3, 2])
  assert.equal(after.sessions[0].rule.rate, 10)
  assert.equal(after.sessions[0].rule.bb, 5)
  assert.notEqual(after.sessions[0].rule.name, after.templates[0].name)
  await click('按此配置再开一局')
  assert.equal(one('[aria-label="大盲"]').value, '5')
  await click('确认开局')
  assert.equal((await data()).sessions[0].players[0].buys.length, 0)
  await click('统计')
  assert.match(text(), /1 场\+¥0.10/)
})

test('现金原值与盲注独立，旧版盲注备注和收起状态均可保留', async (t) => {
  const { click, input, one, data } = await openApp(t, new IDBFactory(), {
    'pocket:v1:quick:new': JSON.stringify({
      date: '2026-01-01',
      sign: 1,
      value: '100.27',
      rule: { id: 'unknown', name: '未记录', rate: null, cap: null },
      blinds: '先 1/2 后 2/4',
    }),
  })
  await click('筹码比例与盲注')
  await click('自定义')
  await input('[aria-label="比例筹码分"]', 3)
  await click('保存记录')
  const row = (await data()).sessions[0]
  assert.equal(row.quick, 10027)
  assert.equal(row.chips, undefined)
  assert.equal(row.rule.blinds, '先 1/2 后 2/4')
  await click(one('.ledgerRows button'))
  await click('修改')
  await click('清除比例')
  await click('5/10')
  await click('保存修改')
  const newRow = (await data()).sessions[0]
  assert.equal(newRow.quick, 10027)
  assert.equal(newRow.rule.rate, null)
  assert.equal(newRow.rule.sb, 5)
  assert.equal(newRow.rule.bb, 10)
})

test('学习分组、答题进度、错题重练和实验均可操作且不写入账本', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click('河牌均衡')
  await a.click(/价值牌和诈唬怎么配/)
  await a.click('4 种')
  assert.match(a.text(), /再想想/)
  await a.click(/重练错题/)
  assert.doesNotMatch(a.text(), /再想想/)
  await a.click('6 种')
  assert.match(a.text(), /本轮错题已全部答对/)
  await a.click('试试河牌实验')
  await a.click('满池')
  await a.click('10%')
  assert.match(a.text(), /−210 分/)
  await a.click('无差异点')
  assert.match(a.text(), /EV）0 分/)
  await a.click('开牌范围')
  await a.click('UTG')
  assert.match(a.text(), /枪口位/)
  const b = await openApp(t, new IDBFactory(), Object.fromEntries(Object.entries(a.w.localStorage)))
  await b.click('学习')
  assert.equal(b.one('[aria-label="答对题数"]').getAttribute('aria-valuenow'), '1')
  assert.equal((await a.data()).sessions.length, 0)
})

test('独立复盘、可视选牌、行动编辑与撤销，刷新后不改变账目', async (t) => {
  const db = new IDBFactory(),
    a = await openApp(t, db)
  await a.click('复盘')
  await a.click(/^独立复盘/)
  await a.click('记录一手')
  await a.click(a.one('.pc-trigger', 1))
  await a.click('As')
  await a.click('Kh')
  await a.click('完成选牌')
  await a.click(a.one('.pc-trigger'))
  assert.ok(a.one('.pc-deck [aria-label=As]').disabled)
  await a.click('关闭选牌')
  await a.click('保存并回放')
  await a.click('补录行动')
  await a.input('[aria-label="我 起始筹码"]', 1000)
  await a.click('翻牌前添加行动')
  await a.input('.rp-fields select', 'blind', 1)
  await a.input('.rp-fields input', 5)
  await a.click('保存并回放')
  const d = await a.data()
  assert.equal(d.sessions.length, 0)
  assert.equal(d.studies[0].rows[0].cards, 'As Kh')
  assert.deepEqual(d.studies[0].timeline.actions, [{ street: 0, seat: 0, kind: 'blind', amount: 5 }])
  const b = await openApp(t, db)
  await b.click('复盘')
  await b.click(b.one('.hub-entry button'))
  assert.match(b.text(), /编辑行动/)
  await a.click('撤销')
  assert.equal((await a.data()).studies[0].timeline, undefined)
})
test('回放跳街、Equity、求解器与训练均可操作，切换页面保持位置', async (t) => {
  const a = await openApp(t)
  await a.click('复盘')
  await a.click('播放示例')
  await a.click('翻牌')
  await a.click('本步 Equity')
  await a.click('计算 Equity')
  for (let i = 0; i < 60 && !a.text().includes('精确枚举 ·'); i++) await a.tick()
  assert.match(a.text(), /990 种发牌/)
  await a.click('返回')
  assert.equal(a.one('.rp-nav [aria-current=step]').textContent, '翻牌')
  await a.click('赛后求解')
  assert.equal(a.one('.sl-chips input').value, '280')
  await a.click('半池示例')
  assert.match(a.text(), /OpenSpiel 2\.0\.2/)
  await a.click('本机运行 CFR+')
  for (let i = 0; i < 60 && !a.text().includes('与 OpenSpiel 的最大频率差为 0.00000'); i++) await a.tick()
  assert.match(a.text(), /0\.00000 个百分点/)
  await a.click('复盘')
  await a.click(/^GTO 专项训练/)
  assert.match(a.text(), /河牌均衡/)
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})

test('未保存的行动离页可取消，外部求解文件可导出、匹配与拒绝错配', async (t) => {
  const a = await openApp(t)
  await a.click('复盘')
  await a.click('播放示例')
  await a.click('试改示例')
  await a.input('[aria-label="我 起始筹码"]', 800)
  a.w.confirm = () => false
  await a.click('返回')
  assert.match(a.text(), /起始筹码/)
  a.w.confirm = () => true
  await a.click('复盘')
  await a.click(/^求解器实验室/)
  let blob
  a.w.Blob = Blob
  a.w.URL.createObjectURL = (b) => {
    blob = b
    return 'blob:pocket.test/mock'
  }
  a.w.URL.revokeObjectURL = () => {}
  a.w.HTMLAnchorElement.prototype.click = () => {}
  await a.click('导出请求')
  const refs = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/openSpiel.json'), 'utf8'))
  assert.deepEqual(JSON.parse(await blob.text()), refs[0].request)
  const upload = async (result) => {
    const field = a.w.document.querySelector('.sl-io input[type="file"]')
    Object.defineProperty(field, 'files', {
      configurable: true,
      value: [new File([JSON.stringify(result)], 'result.json')],
    })
    field.dispatchEvent(new a.w.Event('change', { bubbles: true }))
    await a.tick()
  }
  await upload(refs[1])
  assert.match(a.text(), /请求不一致/)
  await upload(refs[0])
  assert.match(a.text(), /外部结果已通过复核/)
  await a.click('下载 pocket_openspiel.py')
  assert.equal(
    await blob.text(),
    fs.readFileSync(path.join(__dirname, '../solver/pocket_openspiel.py'), 'utf8'),
  )
})
test('边池示例：弃牌贡献、退回和修改金额后清除结果', async (t) => {
  const a = await openApp(t)
  await a.click('复盘')
  await a.click(/^Equity 计算器/)
  await a.click('边池示例')
  assert.match(a.text(), /投入合计 440 分/)
  assert.match(a.text(), /退回 对手 2.*50 分/)
  await a.click('计算 Equity')
  for (let i = 0; i < 60 && !a.text().includes('期望回收'); i++) await a.tick()
  assert.match(a.text(), /主池 · 210 分/)
  assert.match(a.text(), /边池 1 · 180 分/)
  assert.match(a.text(), /退回 对手 2 50 分/)
  await a.input('[aria-label="对手 2 累计投入"]', '150')
  assert.doesNotMatch(a.text(), /期望回收|退回 对手 2/)
  assert.match(a.text(), /投入合计 390 分/)
  await a.click('按投入分池')
  assert.doesNotMatch(a.text(), /投入合计/)
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})

test('重做决策屏蔽未来公共牌、行动、笔记及对手底牌，标记可重练', async (t) => {
  const a = await openApp(t)
  await a.click('复盘')
  await a.click('播放示例')
  await a.click('盲练')
  assert.match(a.text(), /跟注还需 5 分/)
  assert.doesNotMatch(a.text(), /加注 25|原局 ·|复盘笔记|河牌|本步 Equity/)
  assert.equal(a.w.document.querySelector('.rp [aria-label="Kd"]'), null)
  a.one('.rp [aria-label="As"]')
  await a.click('标记决策')
  await a.click('跟注')
  assert.match(a.text(), /你的选择 · 跟注.*原局 · 加注 25 分/)
  await a.click('下一处决策')
  a.one('.rp [aria-label="8s"]')
  assert.equal(a.w.document.querySelector('.rp [aria-label="2c"]'), null)
  assert.doesNotMatch(a.text(), /下注 40 分/)
  await a.click('退出盲练')
  await a.click('重练所有标记 · 1 处')
  await a.click('加注')
  await a.click('完成盲练')
  await a.click('取消标记')
  assert.doesNotMatch(a.text(), /重练所有标记/)
  await a.click('翻牌')
  await a.click('本步 Equity')
  assert.equal(a.one('[aria-label="我 累计投入"]').value, '30')
  assert.equal(a.one('[aria-label="对手 累计投入"]').value, '30')
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})
test('个人统计按当局盲注和比例换算，展开分组回看原局', async (t) => {
  const a = await openApp(t)
  await a.click('筹码比例与盲注')
  await a.click('自定义')
  await a.input('[aria-label="比例筹码分"]', 3)
  await a.click('1/2')
  await a.input('[aria-label="输赢金额"]', '100')
  await a.click('保存记录')
  await a.click('统计')
  await a.click(a.one('.ps-bb > summary'))
  assert.match(a.one('.ps-bb').textContent, /可换算 1 \/ 1 场.*\+150 BB/)
  await a.click(a.one('.ps-groups summary'))
  await a.click(a.one('.ps-groups button'))
  assert.match(a.text(), /¥100/)
})
test('进阶课程、教练反馈、逐手讲解和概念匹配不写入账本', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/GTO 进阶课/)
  await a.click('开始第一课')
  await a.click(a.all('.ac-options button').find((b) => b.textContent.includes('只录入 K')))
  assert.match(a.text(), /已加入错题/)
  await a.click('学习')
  await a.click(/私人教练/)
  assert.match(a.text(), /重练这道题/)
  await a.click('重练这道题')
  await a.click(a.all('.ac-options button').find((b) => b.textContent.includes('按当时信息')))
  assert.match(a.text(), /答对了/)
  await a.click('返回')
  assert.doesNotMatch(a.text(), /重练这道题/)
  await a.click('逐手讲解')
  await a.input('.coach select', '10', 1)
  assert.match(a.text(), /25.00%/)
  await a.click('生成复盘提示')
  assert.match(a.text(), /没有可用的端侧模型/)
  await a.click('概念答疑')
  await a.click('后门听花')
  assert.match(a.text(), /连续两张/)
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})
test('完整三街从翻牌到河牌，频率练习、保存和重新载入', async (t) => {
  const a = await openApp(t)
  a.w.fetch = async (p) => ({ json: async () => JSON.parse(fs.readFileSync(path.join(dist, p), 'utf8')) })
  await a.click('复盘')
  await a.click(/^多街实验室/)
  for (let i = 0; i < 25 && !a.all('.explorer').length; i++) await a.tick()
  assert.match(a.text(), /0.0638%/)
  await a.click('行动盲练')
  assert.equal(a.all('.lab-feedback').length, 0)
  await a.click(a.one('.lab-choice button'))
  assert.match(a.one('.lab-feedback').textContent, /损失/)
  await a.click('退出盲练')
  await a.click('先猜频率')
  await a.click('对照策略')
  assert.match(a.text(), /与参考频率相差/)
  await a.click('退出练习')
  for (const name of ['2c', '7h']) {
    await a.click(a.one('.tree-actions button'))
    await a.click(a.one('.tree-actions button'))
    await a.click(a.one('.tree-deck [aria-label="' + name + '"]').closest('button'))
  }
  assert.match(a.text(), /河牌 · 前位/)
  await a.click('保存到本机')
  for (let i = 0; i < 30 && !a.text().includes('已存到本机'); i++) await a.tick()
  assert.match(a.text(), /本机策略库/)
  await a.click('转牌起算')
  assert.match(a.text(), /0.0235%/)
  await a.click(/^Qh 8s 6s · 底池/)
  for (let i = 0; i < 60 && !a.text().includes('已载入'); i++) await a.tick()
  assert.match(a.text(), /已载入/)
  assert.match(a.text(), /0.0638%/)
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})

test('EV 实战先选后看、切换引擎、暂停继续、完成练习且不写账本', async (t) => {
  const a = await openApp(t)
  const log = () => JSON.parse(a.w.localStorage.getItem('pocket:decision:1.4'))
  await a.click('学习')
  await a.click(/^EV 实战训练/)
  await a.click(/^开始实战训练/)
  assert.equal(log().round.ids.length, 6)
  for (let i = 0; i < 6; i++) {
    assert.equal(a.all('.ev-answer').length, 0)
    assert.equal(a.all('.ev-compare').length, 0)
    assert.ok(a.all('.ev-choices button').length >= 2)
    assert.match(a.text(), /双引擎通过/)
    await a.click(a.one('.ev-choices button'))
    assert.ok(a.all('.ev-choices button').every((b) => b.disabled))
    assert.match(a.text(), /EV 损失为/)
    assert.equal(log().log.length, i + 1)
    if (!i) {
      await a.click(a.one('.ev-switch button', 1))
      assert.equal(a.one('.ev-switch button', 1).getAttribute('aria-pressed'), 'true')
    }
    await a.click(i < 5 ? '下一题' : '查看本轮小结')
    if (!i) {
      await a.click('暂停')
      await a.click(/^继续综合练习/)
      assert.match(a.text(), /第 2 \/ 6 题/)
    }
  }
  assert.match(a.text(), /本轮小结/)
  assert.equal(a.all('.ev-answer').length, 6)
  await a.click('返回题库')
  assert.match(a.text(), /6 \/ \d+ 题已练/)
  assert.deepEqual((await a.data()).sessions, [])
})

test('收敛反例允许试看和复查证据，不计分、不入错题', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/^EV 实战训练/)
  await a.click(/^两套解相近/)
  assert.match(a.text(), /偏离均衡区间/)
  await a.click('跟注 90')
  assert.match(a.text(), /不计分/)
  assert.match(a.text(), /75.32%/)
  assert.equal(a.one('.ev-answer details').open, true)
  await a.click('查看本轮小结')
  await a.click('返回题库')
  assert.match(a.text(), /0 题待重练/)
  assert.match(a.text(), /0 \/ \d+ 题已练/)
  assert.deepEqual((await a.data()).sessions, [])
})

test('按位置和动作筛题，作答前展示筹码和模型边界，作答后可回查权重', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/^EV 实战训练/)
  await a.click(a.one('.ev-filters button', 1))
  const path = 'UTG:BB:40:3bet:Qs8s6s'
  await a.input('.ev-sort15 select', path, 0)
  await a.input('.ev-sort15 select', 'first', 1)
  await a.click(/^开始实战训练/)
  assert.match(a.text(), /UTG 开至 2.5 BB/)
  assert.match(a.text(), /1 BB = 4 筹码/)
  assert.match(a.text(), /完整位置范围 · 仅翻牌下注/)
  assert.match(a.text(), /你在 BB/)
  assert.equal(a.all('.ev-answer').length, 0)
  await a.click('过牌')
  assert.match(a.text(), /行动损失最大变化/)
  assert.match(a.text(), /收敛性检查/)
  await a.click('查看本题翻前范围矩阵')
  assert.equal(a.one('.pf-select select').value, 'UTG')
  assert.equal(a.one('.pf-select select', 1).value, 'BB')
  assert.equal(a.one('.pf-numbers strong').textContent, '22.5')
  assert.deepEqual((await a.data()).sessions, [])
})
test('翻前位置、翻后顺序、开池和再加注尺寸随深度与对手切换', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/^翻前位置与范围/)
  const controls = '.pf-select select'
  const pot = () => a.all('.pf-numbers strong').map((x) => x.textContent)
  assert.equal(a.all('.pf-map button').length, 169)
  assert.deepEqual(pot().slice(0, 2), ['5.5', '97.5'])
  assert.match(a.one('.pf-note').textContent, /583,958/)
  await a.input(controls, 'SB', 0)
  assert.deepEqual(
    [...a.one(controls, 1).options].map((o) => o.value),
    ['BB'],
  )
  await a.click('40 BB')
  await a.click('3bet · 跟注')
  assert.deepEqual(pot(), ['16', '32', '2'])
  assert.equal(a.one('.pf-seats b').textContent, 'SB · OOP')
  assert.equal(a.one('.pf-seats b', 1).textContent, 'BB · IP')
  await a.input(controls, 'HJ', 0)
  await a.input(controls, 'BTN', 1)
  await a.click('200 BB')
  assert.deepEqual(pot().slice(0, 2), ['17.5', '192'])
  await a.click(a.one('.pf-seats button', 1))
  await a.click('面对首开')
  assert.match(a.one('.pf-freq').textContent, /3bet.*跟注.*弃牌/)
  assert.deepEqual((await a.data()).sessions, [])
})

test('翻前权重乘积、公共牌冲突、花色条件分布和合法配对数可复核', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/^翻前位置与范围/)
  await a.input('.pf-select select', 'UTG', 0)
  await a.click('3bet · 跟注')
  await a.click(a.one('.pf-map [aria-label^="AQs "]'))
  assert.match(a.one('.pf-picked').textContent, /100% × 85% = 85%/)
  await a.click('面对 3bet')
  assert.match(a.one('.pf-freq').textContent, /4bet 15%.*跟注 85%.*弃牌 0%/)
  await a.click(a.one('.pf-board .pc-trigger'))
  for (const c of ['Qh', '8s', '6s']) await a.click(a.one('.pc-deck [aria-label="' + c + '"]'))
  await a.click('完成选牌')
  assert.match(a.one('.pf-picked').textContent, /可用 3 \/ 4/)
  assert.equal(a.all('.pf-holes button:disabled').length, 1)
  assert.match(a.one('.pf-holes button:disabled').textContent, /A♥ Q♥.*公共牌冲突/)
  assert.match(a.one('.pf-note').textContent, /44,684/)
  assert.match(a.one('.pf-conditioned').textContent, /5,205.8698/)
  assert.equal(a.all('.pf-conditioned tbody tr').length, 5)
  await a.click(a.one('.pf-holes button', 2))
  assert.match(a.one('.pf-conditioned').textContent, /已知 A♣ Q♣，再看 BB/)
  await a.click('清空公共牌')
  assert.equal(a.all('.pf-holes button:disabled').length, 0)
  assert.deepEqual((await a.data()).sessions, [])
})
test('载入加权三街算例，检查控制组、严格准入和单题分歧', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/^翻前位置与范围/)
  const key = 'HJ:BB:40:3bet:Td7c2c'
  await a.input('.pf-presets', key)
  await a.click(/^练习此牌面/)
  assert.equal(a.one('.ev-sort15 select').value, key)
  assert.match(a.text(), /4 题可选/)
  assert.match(a.text(), /54.39%/)
  await a.click(/^核对 K♦ Q♦/)
  assert.match(a.text(), /引擎分歧/)
  await a.click('过牌')
  assert.match(a.text(), /不计分/)
  assert.deepEqual((await a.data()).sessions, [])
})

test('1.6 全范围、翻牌对比、按街训练和河牌条件复算分开', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/^完整范围三街训练/)
  assert.equal(a.one('.ev-sort15 select').value, 'F40')
  assert.equal(a.one('.change16').open, false)
  await a.click(a.one('.change16 summary'))
  assert.match(a.one('.change16').textContent, /−?0\.790/)
  assert.equal(a.all('.change16 option').length, 10)
  await a.click(a.one('.change16 .seg16 button', 1))
  assert.equal(a.one('.change16 .seg16 button', 1).getAttribute('aria-pressed'), 'true')
  await a.input('.change16 select', '2')
  await a.click(a.one('.change16 .seg16 button', 3))
  assert.match(a.one('.change16 table').textContent, /差值/)
  await a.click(a.one('.full16 .ev-pair button', 1))
  assert.match(a.text(), /转牌 · 第/)
  assert.equal(a.all('.ev-answer').length, 0)
  await a.click(a.one('.ev-choices button'))
  assert.match(a.text(), /EV 损失为/)
  await a.click('返回题库')
  await a.click(/^条件河牌 · \d+ 题/)
  assert.match(a.text(), /此处从河牌重新计分/)
  assert.equal(a.all('.ev-answer').length, 0)
  await a.click(a.one('.ev-choices button'))
  assert.match(a.text(), /条件最低到达率/)
  assert.match(a.text(), /换用另一组/)
  await a.click('返回题库')
  await a.click('查看未通过的河牌例题')
  await a.click(a.one('.ev-choices button'))
  assert.match(a.text(), /不计分/)
  assert.deepEqual((await a.data()).sessions, [])
})
test('1.6 完整范围翻后入口可从翻前矩阵进入，旧路径不被覆盖', async (t) => {
  const a = await openApp(t)
  await a.click('学习')
  await a.click(/^翻前位置与范围/)
  await a.input('.pf-presets', 'UTG:BB:40:3bet:Qs8s6s')
  await a.click(/^练习此牌面 · 完整位置范围/)
  assert.equal(a.one('.ev-sort15 select').value, 'F40')
  await a.click(a.one('.full16 .ev-pair button', 0))
  assert.match(a.text(), /完整位置范围 · 三街下注/)
  assert.match(a.text(), /翻牌 · 第/)
  await a.click(a.one('.ev-choices button'))
  assert.match(a.text(), /收敛性检查/)
})

test('1.7 深度切换、三类指标、证据查看、按街作答与观察隔离', async (t) => {
  const a=await openApp(t)
  await a.click('学习')
  await a.click(/^深筹码三街训练/)
  assert.equal(a.one('.ev-sort15 select').value,'D100')
  assert.match(a.one('.depth17').textContent,/44,996/)
  await a.click(a.one('.depth17 [aria-label="训练深度"] button',1))
  assert.equal(a.one('.ev-sort15 select').value,'D200')
  assert.match(a.one('.depth17').textContent,/48,904/)
  await a.click('过牌加注')
  assert.match(a.one('.depth17 .rates17').textContent,/转牌过牌加注/)
  await a.click(a.one('.depth17 [aria-label="策略来源"] button',1))
  assert.equal(a.one('.depth17 [aria-label="策略来源"] button',1).getAttribute('aria-pressed'),'true')
  await a.click('河牌极化')
  await a.click('小注起手')
  assert.equal(a.all('.depth17 .bands17').length,4)
  assert.match(a.one('.depth17 .mix17',0).textContent,/已全下/)
  assert.match(a.one('.depth17 .mix17',1).textContent,/可加注/)
  await a.click(a.one('.depth17 .control17 summary'))
  await a.click('先加深后手')
  assert.equal(a.all('.depth17 .control17 tr').length,10)
  await a.click(a.one('.depth17 [aria-label="训练深度"] button',0))
  await a.click(a.one('.depth17 .ev-pair button',0))
  assert.match(a.text(),/100 BB · 三街完整范围/)
  assert.equal(a.all('.ev-answer').length,0)
  await a.click(a.one('.ev-choices button'))
  assert.match(a.text(),/对手范围总变差/)
  await a.click('返回题库')
  await a.click(a.one('.depth17 .local17 summary'))
  assert.equal(a.all('.depth17 .restart17').length,2)
  await a.click(a.one('.depth17 .restart17 button',1))
  assert.match(a.text(),/条件河牌/)
  assert.equal(a.all('.ev-answer').length,0)
  await a.click(a.one('.ev-choices button'))
  assert.match(a.text(),/换用另一组/)
  await a.click('返回题库')
  await a.click(/^看未通过的决策/)
  await a.click(a.one('.ev-choices button'))
  assert.match(a.text(),/不计分/)
  assert.deepEqual((await a.data()).sessions,[])
})

test('1.7.1 五个页签共享滑动指示条，设置返回保持选中页，草稿不丢失', async (t) => {
  const a = await openApp(t, undefined, {}, { compact: true })
  assert.deepEqual(
    a.all('.mast nav button').map((x) => x.textContent.trim()),
    ['记账', '历史', '复盘', '统计', '学习'],
  )
  assert.equal(a.all('nav .activeLine').length, 1)
  await a.click('快速记账')
  assert.equal(a.one('.home').dataset.quick, 'true')
  await a.input('[aria-label="输赢金额"]', '158')
  await a.click('快速记账')
  assert.equal(a.one('.home').dataset.quick, 'false')
  for (const [i, name] of ['历史', '复盘', '统计', '学习'].entries()) {
    await a.click(name)
    assert.equal(a.one('nav [aria-current="page"]').textContent.trim(), name)
    assert.equal(a.one('.activeLine').style.transform, 'translateX(' + (i + 1) * 100 + '%)')
  }
  await a.click('数据与设置')
  assert.equal(a.all('nav [aria-current]').length, 0)
  await a.click('暖沙金')
  await a.click('返回')
  assert.equal(a.one('nav [aria-current]').textContent, '学习')
  await a.click('记账')
  assert.equal(a.one('[aria-label="输赢金额"]').value, '158')
  assert.equal(a.one('.home').dataset.quick, 'true')
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})

test('数据与设置展示当前版本、作者的 GitHub 和联系邮箱', async (t) => {
  const a = await openApp(t)
  await a.click('数据与设置')
  assert.ok(a.text().includes('Pocket ' + require('../package.json').version))
  const footer = a.one('main footer')
  assert.match(footer.textContent, /Shuijin Li/)
  assert.equal(footer.querySelector('a[href="https://github.com/TaxLee"]').textContent, '@TaxLee')
  assert.equal(footer.querySelector('a[href="mailto:shuijinli@outlook.com"]').textContent, 'shuijinli@outlook.com')
})

test('1.7.1 四套皮肤、实时系统切换、重新打开与跨标签同步', async (t) => {
  const a = await openApp(t)
  const root = a.w.document.documentElement
  assert.equal(a.initialTheme, 'blue')
  assert.equal(root.dataset.theme, 'blue')
  await a.click('数据与设置')
  assert.equal(a.one('[role=switch]').getAttribute('aria-checked'), 'false')
  assert.equal(a.btn('晴空蓝').getAttribute('aria-pressed'), 'true')
  for (const [label, id] of [
    ['深夜蓝', 'night'],
    ['松石绿', 'jade'],
    ['晴空蓝', 'blue'],
    ['暖沙金', 'sand'],
  ]) {
    await a.click(label)
    assert.equal(root.dataset.theme, id)
    assert.equal(a.btn(label).getAttribute('aria-pressed'), 'true')
    assert.equal(a.all('.skin[aria-pressed=true]').length, 1)
    assert.equal(a.one('[role=switch]').getAttribute('aria-checked'), 'false')
  }
  a.appearance.matches = true
  a.appearance.dispatchEvent(new a.w.Event('change'))
  await a.tick()
  assert.equal(root.dataset.theme, 'sand')
  const b = await openApp(t, undefined, Object.fromEntries(Object.entries(a.w.localStorage)), { dark: true })
  assert.equal(b.initialTheme, 'sand')
  assert.equal(b.w.document.documentElement.dataset.theme, 'sand')
  await a.click('跟随系统')
  assert.equal(root.dataset.theme, 'night')
  a.appearance.matches = false
  a.appearance.dispatchEvent(new a.w.Event('change'))
  await a.tick()
  assert.equal(root.dataset.theme, 'sand')
  const key = 'pocket:appearance:1'
  b.w.dispatchEvent(new b.w.StorageEvent('storage', { key, newValue: a.w.localStorage.getItem(key) }))
  await b.tick()
  assert.equal(b.w.document.documentElement.dataset.theme, 'night')
  assert.deepEqual(await b.data(), { sessions: [], templates: [] })
})

test('1.7.1 减弱动态效果、损坏的存储与数据隐私', async (t) => {
  const a = await openApp(t, undefined, { 'pocket:appearance:1': 'oops' }, { dark: true, reduce: true })
  const root = a.w.document.documentElement
  assert.equal(a.initialTheme, 'blue')
  await a.click('数据与设置')
  await a.click('跟随系统')
  assert.equal(root.dataset.theme, 'night')
  await a.click('晴空蓝')
  assert.equal(root.hasAttribute('data-transition'), false)
  await a.click('返回')
  await a.input('[aria-label="输赢金额"]', '25')
  await a.click('保存记录')
  assert.equal(a.one('.homeTrend').getAttribute('aria-label'), '按记录日累计净盈亏走势')
  await a.click('隐藏金额')
  assert.equal(a.all('.homeTrend').length, 0)
  assert.doesNotMatch(a.one('.home').textContent, /25\.00/)
})
