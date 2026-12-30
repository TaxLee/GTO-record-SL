// NODE_PATH=handoff/qa/node_modules node --test tests/ev-progress.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
const { IDBFactory } = require('fake-indexeddb')
const { openApp } = require('./open-app.cjs')

const key = 'pocket:decision:1.4'
const raw = (a) => a.w.localStorage.getItem(key)
const progress = (a) => JSON.parse(raw(a))
const start = (a, street = 0) => a.click(a.one('.depth17 .ev-pair button', street))
const select = (a) => a.one('.ev-sort15 select').value
async function route(a, hash) {
  a.w.location.hash = hash
  await a.tick()
}

test('翻前页嵌套训练共享记录，返回后可继续、取消换题或确认更换', async (t) => {
  const a = await openApp(t)
  await route(a, '#depth')
  await a.click(/^查看 100 BB 翻前范围/)
  await a.click(/^练习此牌面/)
  await start(a)
  await a.click(a.one('.ev-choices button'))
  const inner = progress(a)
  assert.equal(inner.log.length, 1)
  await a.click('返回')
  await a.click('返回')
  assert.match(a.one('.ev-dash').textContent, /1 \/ 866/)
  await a.click(/^继续/)
  assert.equal(a.all('.ev-answer').length, 1)
  await a.click('返回题库')
  const confirm = a.w.confirm
  a.w.confirm = () => false
  await start(a, 1)
  assert.deepEqual(progress(a), inner)
  a.w.confirm = confirm
  await start(a, 1)
  assert.equal(a.dialogs.length, 1)
  assert.deepEqual(progress(a).log, inner.log)
  assert.equal(progress(a).round.choices.length, 0)
  assert.match(progress(a).round.title, /转牌/)
})

test('同标签 #depth ↔ #full 切换重置筛选，未答轮次须确认替换，刷新可继续', async (t) => {
  const a = await openApp(t)
  await route(a, '#depth')
  assert.equal(select(a), 'D100')
  assert.match(a.text(), /个通过初筛。代表题还须核对对手后验/)
  await start(a)
  const initial = raw(a)
  await route(a, '#full')
  assert.equal(select(a), 'F40')
  a.w.confirm = () => false
  await a.click(a.one('.full16 .ev-pair button'))
  assert.equal(raw(a), initial)
  await a.input('.ev-sort15 select', 'facing', 1)
  a.w.history.back()
  await a.tick()
  assert.equal(select(a), 'D100')
  assert.equal(a.one('.ev-sort15 select', 1).value, 'all')
  const b = await openApp(t, undefined, { [key]: raw(a) })
  await route(b, '#full')
  await b.click(/^继续/)
  assert.match(b.text(), /100 BB · 三街完整范围/)
  assert.equal(raw(b), initial)
})

test('两个标签从同一版本出发，未收到 storage 通知也不能覆盖已保存的轮次', async (t) => {
  const db = new IDBFactory()
  const a = await openApp(t, db)
  const b = await openApp(t, db, {}, (w) => {
    Object.defineProperty(w, 'localStorage', { value: a.w.localStorage })
  })
  await route(a, '#depth')
  await route(b, '#depth')
  await start(a)
  await a.click(a.one('.ev-choices button'))
  const saved = raw(a)
  await start(b, 1)
  assert.equal(raw(a), saved)
  await b.click('载入最新进度')
  await b.click(/^继续/)
  assert.equal(b.all('.ev-answer').length, 1)
  assert.equal(raw(b), saved)
})

test('EV 本机写失败可见且可重试，重试不会重复记分或覆盖账本', async (t) => {
  const a = await openApp(t)
  await route(a, '#depth')
  await start(a)
  const before = raw(a)
  const original = a.w.Storage.prototype.setItem
  a.w.Storage.prototype.setItem = function (name, value) {
    if (name === key) throw new a.w.DOMException('Quota', 'QuotaExceededError')
    return original.call(this, name, value)
  }
  await a.click(a.one('.ev-choices button'))
  assert.equal(raw(a), before)
  assert.ok(a.btn('导出未保存进度'))
  a.w.Storage.prototype.setItem = original
  await a.click('重试保存')
  assert.equal(progress(a).log.length, 1)
  assert.deepEqual(progress(a).round.choices, [0])
  assert.deepEqual((await a.data()).sessions, [])
})

test('读取被拒时不能覆盖旧数据，重新读取可保留损坏轮次以外的 1.4 记录', async (t) => {
  const log = [{ id: 'flopQ-flopQ-t100-4-AdAh', choice: 0 }]
  const old = JSON.stringify({ log, round: { title: '旧轮次', ids: [log[0].id], choices: [], cursor: 3 } })
  let denied = true
  const a = await openApp(t, undefined, { [key]: old }, (w) => {
    const original = w.Storage.prototype.getItem
    w.Storage.prototype.getItem = function (name) {
      if (denied && name === key) throw new w.DOMException('Denied', 'SecurityError')
      return original.call(this, name)
    }
  })
  await route(a, '#depth')
  assert.match(a.text(), /无法读取本机进度/)
  assert.ok(a.one('.ev14').hasAttribute('inert'))
  denied = false
  await a.click('重新读取进度')
  assert.equal(raw(a), old)
  assert.equal(a.all('.ev-row').length, 1)
  await start(a)
  assert.deepEqual(progress(a).log, log)
  assert.equal(progress(a).round.cursor, 0)
})

test('Web Locks 排队时，取得锁后重新比较快照，冲突不写入', async (t) => {
  let release
  const lock = new Promise((done) => { release = done })
  let requested
  const a = await openApp(t, undefined, {}, (w) => {
    Object.defineProperty(w.navigator, 'locks', {
      value: {
        async request(name, action) {
          requested = name
          await lock
          return action()
        },
      },
    })
  })
  await route(a, '#depth')
  // Deliberately inspect this operation while it is still waiting on the lock.
  a.one('.depth17 .ev-pair button').click()
  await a.tick()
  assert.equal(requested, key)
  assert.equal(raw(a), null)
  const foreign = '{"log":[]}'
  a.w.localStorage.setItem(key, foreign)
  release()
  await a.tick()
  assert.equal(raw(a), foreign)
  assert.ok(a.btn('载入最新进度'))
})

test('EV 进度等待异步写入完成后才读取新轮次', async (t) => {
  const a = await openApp(t, undefined, {}, w => {
    Object.defineProperty(w.navigator, 'locks', {
      value: { async request(name, write) {
        assert.equal(name, key)
        await delay(110)
        return write()
      } },
    })
  })
  await route(a, '#depth')
  await start(a)
  assert.equal(progress(a).round.choices.length, 0)
  await a.click(a.one('.ev-choices button'))
  assert.equal(progress(a).log.length, 1)
})

test('推荐轮次支持暂停、继续和刷新，按题摘要与本机成绩同步保存', async (t) => {
  const a = await openApp(t)
  await route(a, '#ev')
  await a.click(a.one('.ev-review summary'))
  assert.match(a.one('.ev-review').textContent, /新题 6 题/)
  await a.click('开始推荐练习')
  const first = progress(a).round
  assert.equal(first.ids.length, 6)
  await a.click(a.one('.ev-choices button'))
  assert.equal(progress(a).review[first.ids[0]].choice, 0)
  await a.click('下一题')
  await a.click('暂停')
  const b = await openApp(t, undefined, { [key]: raw(a) })
  await route(b, '#ev')
  await b.click(/^继续推荐练习/)
  assert.match(b.one('.ev-ask').textContent, /第 2 \/ 6 题/)
  assert.deepEqual(progress(b).round.ids, first.ids)
  assert.deepEqual((await b.data()).sessions, [])
})
