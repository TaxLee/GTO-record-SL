import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { cut, score, tol } from './evLogic'
import { exercises, latest, restore, retired, storageKey } from './evPractice'

test('v1.7 全量兼容 · 新旧题号、全部 2513 项行动评分及诊断与稳定标签相同', () => {
  // Generated once from git archive v1.7.0 (588f763), before any v1.8 changes.
  // Include retired exercises because users may still have these IDs in their history.
  assert.deepEqual(cut, { gap: 0.001, tv: 0.03, q: 0.01, reach: 1e-5, free: 0.005 })
  assert.equal(tol, 1e-10)
  const legacy = exercises.filter(e => e.game.id !== 'D200v18')
  const rows = legacy.map(e => [
    e.id, latest(e).id, retired(e), e.spot.actions.map((action, i) => [action, score(e, i)]),
  ])
  assert.equal(rows.length, 982)
  assert.equal(legacy.reduce((n, e) => n + e.spot.actions.length, 0), 2513)
  assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    '0245be8fa5bee4fb2b0ac1d634f02485aa039ad7a1dfbce52027b1fde5e093ef')
})

test('v1.7 未完成轮次 · 已答题保留旧题号，未答题只沿用已有升级映射，重复读取幂等', () => {
  assert.equal(storageKey, 'pocket:decision:1.4')
  for (const e of exercises) {
    const log = [{ id: e.id, choice: 0 }]
    const round = { ids: [e.id], cursor: 0, choices: [0], title: '旧练习' }
    const answered = restore(JSON.stringify({ log, round }))
    assert.deepEqual(answered, { log, round })
    round.choices = []
    const pending = restore(JSON.stringify({ log, round }))
    assert.deepEqual(pending, { log, round: { ...round, ids: [latest(e).id] } })
    assert.deepEqual(restore(JSON.stringify(pending)), pending)
  }
})
