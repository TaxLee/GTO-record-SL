const { test } = require('node:test')
const assert = require('node:assert/strict')
const { openApp } = require('./open-app.cjs')

const academy = 'pocket:academy:v1'
const trainer = 'pocket:trainer:v1'
const course = 'pocket:study:answers:v1'
const positionQuiz = '枪口位开池，庄位与大盲跟注，其余人弃牌。谁先看翻牌做决定？'
const bluffQuiz = '沿用上例。如果诈唬只占下注范围的 20%，跟注的期望净收益是多少？'
const paused = {
  answers: { 'mix-1': { seen: 1, hits: 0, correct: false } },
  round: { ids: ['mix-1', 'mix-2', 'mix-3'], choices: [0], cursor: 1, retry: false },
}

test('从私人教练重练、看结果并返回课程，原三题轮次可继续', async (t) => {
  const a = await openApp(t, undefined, { [academy]: JSON.stringify(paused) })
  const saved = () => JSON.parse(a.w.localStorage.getItem(academy))
  await a.click('学习')
  await a.click(/私人教练/)
  await a.click('重练这道题')
  await a.click(a.all('.ac-options button').find((b) => b.textContent.includes('按当时信息')))
  assert.deepEqual(saved().round, paused.round)
  assert.deepEqual(saved().answers['mix-1'], { seen: 2, hits: 1, correct: true })
  await a.click('查看本轮结果')
  assert.deepEqual(saved().round, paused.round)
  await a.click('返回课程目录')
  await a.click('继续练习')
  assert.match(a.text(), /2 \/ 3/)
  await a.click(a.one('.ac-options button'))
  assert.equal(saved().round.choices.length, 2)
  assert.equal(saved().answers['mix-1'].seen, 2)
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})

test('专项训练隔离损坏轮次，写入失败重试不重复累计', async (t) => {
  const damaged = {
    counts: [{ seen: 1, hits: 0 }, ...Array(3).fill({ seen: 0, hits: 0 })],
    missed: [{ topic: 0, variant: 0, seed: 37 }],
    round: { index: -1 },
  }
  const raw = JSON.stringify(damaged)
  const a = await openApp(t, undefined, { [trainer]: raw })
  await a.click('学习')
  await a.click(/进入 GTO 专项训练/)
  assert.match(a.text(), /累计 1 题/)
  assert.match(a.text(), /1 题待复习/)
  assert.equal(a.w.localStorage.getItem(trainer), raw)
  await a.click(/翻前范围位置与组合数/)
  const proto = a.w.Storage.prototype
  const original = proto.setItem
  proto.setItem = function (key, value) {
    if (key === trainer) throw new Error('quota')
    return original.call(this, key, value)
  }
  await a.click(a.one('.tr-answers button'))
  assert.match(a.text(), /重试保存/)
  const canClose = () => a.w.dispatchEvent(new a.w.Event('beforeunload', { cancelable: true }))
  assert.equal(canClose(), false)
  assert.equal(JSON.parse(a.w.localStorage.getItem(trainer)).counts[0].seen, 1)
  proto.setItem = original
  await a.click('重试保存')
  const saved = JSON.parse(a.w.localStorage.getItem(trainer))
  assert.equal(canClose(), true)
  assert.equal(saved.counts[0].seen, 2)
  assert.equal(saved.round.choices.length, 1)
  assert.deepEqual(saved.missed[0], damaged.missed[0])
})

test('教练单题遇到其他窗口已保存新答案，拒绝覆盖并重载课程游标', async (t) => {
  const a = await openApp(t, undefined, { [academy]: JSON.stringify(paused) })
  await a.click('学习')
  await a.click(/私人教练/)
  await a.click('重练这道题')
  const changed = structuredClone(paused)
  changed.answers['mix-2'] = { seen: 1, hits: 1, correct: true }
  changed.round.choices.push(1)
  changed.round.cursor = 2
  const newer = JSON.stringify(changed)
  a.w.localStorage.setItem(academy, newer)
  await a.click(a.one('.ac-options button'))
  assert.equal(a.w.localStorage.getItem(academy), newer)
  assert.ok(a.one('.academy').hasAttribute('inert'))
  assert.ok(a.btn('导出未保存进度'))
  await a.click('载入最新进度')
  await a.click('课程目录')
  await a.click('继续练习')
  assert.match(a.text(), /3 \/ 3/)
  assert.equal(a.w.localStorage.getItem(academy), newer)
})

test('首次读取进阶课失败时教练提示重读，不显示空白学习报告', async (t) => {
  let denied = true
  const a = await openApp(t, undefined, { [academy]: JSON.stringify(paused) }, (w) => {
    const get = w.Storage.prototype.getItem
    w.Storage.prototype.getItem = function (key) {
      if (denied && key === academy) throw new Error('read denied')
      return get.call(this, key)
    }
  })
  await a.click('学习')
  await a.click(/私人教练/)
  assert.match(a.text(), /进阶课.*无法读取本机进度/)
  assert.doesNotMatch(a.text(), /已练 0 \/ 48/)
  denied = false
  await a.click('重新读取进度')
  assert.match(a.text(), /已练 1 \/ 48/)
  assert.ok(a.btn('重练这道题'))
  assert.deepEqual(JSON.parse(a.w.localStorage.getItem(academy)), paused)
})

test('随堂练习拒绝旧页答题和重置覆盖新记录，重载后沿用 v1 题干与选项编号', async (t) => {
  const a = await openApp(t, undefined, { [course]: JSON.stringify({ [positionQuiz]: 0 }) })
  const saved = () => JSON.parse(a.w.localStorage.getItem(course))
  await a.click('学习')
  await a.click(/重练错题/)
  const newer = { [positionQuiz]: 0, [bluffQuiz]: 0 }
  a.w.localStorage.setItem(course, JSON.stringify(newer))
  await a.click('大盲位')
  assert.deepEqual(saved(), newer)
  assert.match(a.text(), /随堂练习.*另一窗口更改/)
  await a.click('载入最新进度')
  assert.equal(a.one('.study-progress').getAttribute('aria-valuenow'), '1')
  await a.click(/重练错题/)
  await a.click('大盲位')
  assert.deepEqual(saved(), { [positionQuiz]: 2, [bluffQuiz]: 0 })
  assert.match(a.text(), /本轮错题已全部答对/)
  a.w.localStorage.setItem(course, JSON.stringify(newer))
  await a.click('重新练习')
  assert.deepEqual(saved(), newer)
  await a.click('载入最新进度')
  await a.click('重新练习')
  assert.deepEqual(saved(), {})
  assert.deepEqual(await a.data(), { sessions: [], templates: [] })
})

test('随堂练习读失败时仍能阅读课程，恢复后保存失败可重试且不丢旧题', async (t) => {
  let denied = true, full = true
  const raw = JSON.stringify({ [bluffQuiz]: 0 })
  const a = await openApp(t, undefined, { [course]: raw }, (w) => {
    const { getItem, setItem } = w.Storage.prototype
    w.Storage.prototype.getItem = function (key) {
      if (denied && key === course) throw new Error('read denied')
      return getItem.call(this, key)
    }
    w.Storage.prototype.setItem = function (key, value) {
      if (full && key === course) throw new Error('quota')
      return setItem.call(this, key, value)
    }
  })
  await a.click('学习')
  await a.click(/位置与行动顺序/)
  assert.ok(a.one('.in-quiz').hasAttribute('inert'))
  assert.match(a.text(), /随堂练习.*无法读取本机进度/)
  denied = false
  await a.click('重新读取进度')
  assert.equal(a.w.localStorage.getItem(course), raw)
  await a.click(/位置与行动顺序/)
  await a.click('大盲位')
  assert.equal(a.w.localStorage.getItem(course), raw)
  assert.ok(a.btn('导出未保存进度'))
  full = false
  await a.click('重试保存')
  assert.deepEqual(JSON.parse(a.w.localStorage.getItem(course)), { [bluffQuiz]: 0, [positionQuiz]: 2 })
})

const beginner = 'pocket:beginner:v1'
const first = JSON.stringify({ current: 'goal', answers: { goal: 0 } })
const later = JSON.stringify({ current: 'streets', answers: { goal: 0, streets: 1 } })

test('入门课旧页答题和重置都拒绝覆盖，重载失败保留未保存副本和游标', async (t) => {
  const a = await openApp(t, undefined, { [beginner]: first })
  const storage = a.w.localStorage
  await a.click('学习')
  await a.click(/零基础入门/)
  storage.setItem(beginner, later)
  await a.click('1 张')
  assert.equal(storage.getItem(beginner), later)
  assert.match(a.text(), /零基础入门.*另一窗口更改/)
  assert.ok(a.btn('导出未保存进度'))
  const proto = a.w.Storage.prototype
  const get = proto.getItem
  proto.getItem = function (key) {
    if (key === beginner) throw new Error('denied')
    return get.call(this, key)
  }
  await a.click('载入最新进度')
  assert.match(a.text(), /读取失败/)
  assert.ok(a.btn('导出未保存进度'))
  proto.getItem = get
  await a.click('载入最新进度')
  assert.match(a.text(), /公共牌分几次发/)
  await a.click('课程目录')
  storage.setItem(beginner, first)
  await a.click('重新练习')
  assert.equal(storage.getItem(beginner), first)
  assert.match(a.text(), /另一窗口更改/)
  await a.click('课程目录')
  assert.ok(a.btn('重新练习').disabled)
  await a.click('载入最新进度')
  assert.match(a.text(), /一手牌怎么赢/)
  assert.equal(storage.getItem(beginner), first)
})

test('入门课首次读取失败可浏览和查词，重读恢复旧课次，跨窗口清除后不写回', async (t) => {
  let denied = true
  const a = await openApp(t, undefined, { [beginner]: later }, (w) => {
    const get = w.Storage.prototype.getItem
    w.Storage.prototype.getItem = function (key) {
      if (key === beginner && denied) throw new Error('denied')
      return get.call(this, key)
    }
  })
  await a.click('学习')
  await a.click(/零基础入门/)
  assert.match(a.text(), /零基础入门.*无法读取本机进度/)
  await a.click('课程目录')
  assert.ok(a.btn('重新练习').disabled)
  await a.click(/六人桌谁先行动/)
  assert.ok(a.one('.in-quiz').hasAttribute('inert'))
  await a.click('术语速查')
  assert.equal(a.all('.basic-lines dt').length, 50)
  denied = false
  await a.click('重新读取进度')
  assert.match(a.text(), /公共牌分几次发/)
  assert.equal(a.w.localStorage.getItem(beginner), later)
  a.w.localStorage.removeItem(beginner)
  a.w.dispatchEvent(new a.w.StorageEvent('storage', { key: beginner, oldValue: later }))
  await a.tick()
  assert.match(a.text(), /另一窗口更改/)
  await a.click('下一课')
  assert.ok(a.one('.in-quiz').hasAttribute('inert'))
  assert.equal(a.w.localStorage.getItem(beginner), null)
  await a.click('载入最新进度')
  assert.match(a.text(), /一手牌怎么赢/)
  assert.equal(a.w.localStorage.getItem(beginner), null)
})
