import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answer, graded, reference, nextSet, restore, summarize, recommend, type Progress } from './evPractice'
import { score, street } from './evLogic'

const now = 1716000000000
const wrong = graded.filter(e => e.spot.actions.some((_,i) => score(e,i)?.ok === false))
const miss = (e: typeof graded[number]) => e.spot.actions.findIndex((_,i) => !score(e,i)?.ok)
const hit = (e: typeof graded[number]) => e.spot.actions.findIndex((_,i) => score(e,i)?.ok)
function reply(state: Progress, e: typeof graded[number], choice: number, at = now) {
  return answer(nextSet(state, '练习', [e.id]), choice, at)
}

test('1.8 超出明细上限仍可追踪错题，观察、暂停、刷新不丢进度', () => {
  const first = wrong[0]
  let state: Progress = reply({log:[]}, first, miss(first))
  for (const e of graded.filter(x => x !== first)) state = reply(state, e, hit(e))
  state = reply(state, reference[0], 0)
  state = restore(JSON.stringify(state))
  const stats = summarize(state.log, state.review)
  assert.equal(state.log.length, 501)
  assert.equal(stats.distinct, graded.length)
  assert.equal(stats.count, 500)
  assert.deepEqual(stats.redo.map(x => x.e.id), [first.id])
  assert.ok(!state.review?.[reference[0].id])
  assert.deepEqual(restore(JSON.stringify(state)), state)
  const done = reply(state, first, hit(first), now+1000)
  assert.equal(summarize(done.log, done.review).redo.length, 0)
  assert.ok(!recommend(done, now+2000).some(x=>x.e===first))
})

test('1.8 旧记录迁移不补日期，损坏的摘要不覆盖明细或未完成轮次', () => {
  const e = wrong[0], log = [{id:e.id, choice:miss(e)}]
  const prior = nextSet({log}, '旧轮次', [e.id])
  const fresh = restore(JSON.stringify({...prior, review:{bad:{choice:0},[e.id]:{choice:987,at:-1}}}))
  assert.deepEqual(fresh.round, prior.round)
  const next = reply(fresh, wrong[1], hit(wrong[1]))
  assert.equal(next.review?.[e.id].choice, miss(e))
  assert.equal(next.review?.[e.id].at, undefined)
  assert.equal(next.review?.bad, undefined)
  assert.deepEqual(restore(JSON.stringify(next)), next)
})

test('1.8 推荐含到期错题、薄弱街次、新题，禁入观察、连续重复和未来复习题', () => {
  let state: Progress = {log:[]}
  const examples = wrong.filter(e => street(e.spot)==='转牌').slice(0,4)
  for (const e of examples) state = reply(state, e, miss(e))
  const list = recommend(state, now + 86400001)
  assert.equal(list.length, 6)
  assert.equal(new Set(list.map(x => x.e.id)).size,6)
  assert.equal(list.filter(x=>x.reason==='错题重练').length,2)
  assert.equal(list.filter(x=>x.reason==='薄弱街次' && street(x.e.spot)==='转牌').length,2)
  assert.ok(list.every(x=>graded.includes(x.e)))
  assert.ok(list.every((x,i)=>!i || x.e.game.id!==list[i-1].e.game.id ||
    x.e.spot.history.join()!==list[i-1].e.spot.history.join()))
  assert.ok(recommend({log:[]}, now).every(x=>x.reason==='新题'))
})
