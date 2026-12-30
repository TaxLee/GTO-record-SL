import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { createStudyProgress } from './studyProgress'

function progress() {
  let raw: string | null | undefined = undefined
  let quota = true
  const store = createStudyProgress('test', (v) => ({ n: Number(v && JSON.parse(v).n) }), {
    read: () => raw,
    save: async (_: string, expected: string | null, next: string) => {
      if (raw === undefined || quota) return { status: 'failed' } as const
      if (expected !== raw) return { status: 'conflict', current: raw } as const
      raw = next
      return { status: 'saved' } as const
    },
  })
  return {
    store,
    allowWrites() { quota = false },
    external(n: number) { raw = JSON.stringify({ n }) },
    saved: () => raw,
  }
}

test('进度读取失败不覆盖旧值，保存失败后可重试且不重复写入', async () => {
  const { store, external, allowWrites, saved } = progress()
  assert.equal(store.snapshot().status, 'unavailable')
  assert.equal(store.save(store.snapshot().state, { n: 1 }), false)
  external(4)
  store.reload()
  const old = store.snapshot().state
  assert.equal(old.n, 4)
  assert.equal(store.save(old, { n: 5 }), true)
  assert.equal(store.save(old, { n: 6 }), false)
  await tick()
  assert.equal(store.snapshot().status, 'failed')
  assert.equal(store.snapshot().state.n, 5)
  assert.equal(store.save(store.snapshot().state, { n: 6 }), false)
  allowWrites()
  store.retry()
  await tick()
  assert.equal(store.snapshot().status, 'ready')
  assert.equal(saved(), '{"n":5}')
  assert.equal(store.save(old, { n: 8 }), false)
})

test('另一标签页已经写入时保留待保存副本，重载最新进度后才能继续', async () => {
  const { store, external, allowWrites, saved } = progress()
  external(1)
  allowWrites()
  const old = store.snapshot().state
  external(9)
  assert.equal(store.save(old, { n: 2 }), true)
  await tick()
  assert.equal(store.snapshot().status, 'conflict')
  assert.equal(store.snapshot().state.n, 2)
  assert.equal(saved(), '{"n":9}')
  store.retry()
  await tick()
  assert.equal(saved(), '{"n":9}')
  store.reload()
  assert.equal(store.snapshot().state.n, 9)
  assert.equal(store.save(store.snapshot().state, { n: 10 }), true)
  await tick()
  assert.equal(saved(), '{"n":10}')
})

test('写失败后只能编辑当前未保存副本，重试仍按原快照检查其他窗口的更改', async () => {
  const { store, external, allowWrites, saved } = progress()
  external(1)
  const old = store.snapshot().state
  assert.equal(store.editFailed(old, { n: 2 }), false)
  assert.ok(store.save(old, { n: 2 }))
  await tick()
  const pending = store.snapshot().state
  assert.equal(store.editFailed(old, { n: 3 }), false)
  assert.ok(store.editFailed(pending, { n: 3 }))
  assert.equal(store.snapshot().unsaved, true)
  assert.equal(saved(), '{"n":1}')
  external(4)
  allowWrites()
  store.retry()
  await tick()
  assert.equal(store.snapshot().status, 'conflict')
  assert.equal(store.snapshot().state.n, 3)
  assert.equal(store.editFailed(store.snapshot().state, { n: 5 }), false)
  assert.equal(saved(), '{"n":4}')
})
