import test from 'node:test'
import assert from 'node:assert/strict'
import { matchTopic, studyPlan, reviewDecisions } from './coachEngine'
import { readTraining } from './trainerEngine'
import { exampleHand, exampleRule } from './examples'
test('本机课程匹配不捏造未覆盖概念', () => {
  for (const [q, id] of [
    ['什么叫阻断牌', 'block'],
    ['NashConv', 'audit'],
    ['几何下注', 'geometry'],
    ['后门听花', 'backdoor'],
    ['半池诈唬频率', 'polar'],
  ])
    assert.equal(matchTopic(q)[0]?.id, id)
  assert.equal(matchTopic('天气预报').length, 0)
})
test('错题优先，已订正后恢复顺序', () => {
  const state = { answers: { 'audit-2': { seen: 1, hits: 0, correct: false } } }
  assert.equal(studyPlan(state, readTraining(null)).next.id, 'audit-2')
  assert.equal(studyPlan({ answers: {} }, readTraining(null)).next.id, 'mix-1')
})
test('逐手讲解不泄露对手、后续牌面或身份信息', () => {
  const scenes = reviewDecisions(exampleHand, exampleRule),
    flop = scenes.find((x) => x.caption.includes('翻牌 · 座位 1'))!
  assert.match(flop.prompt, /Qh 8s 6s/)
  assert.doesNotMatch(flop.prompt, /Kd|Qd|2c|7h|对手|我|demo|按钮位|¥/)
  assert.match(scenes.at(-1)!.focus, /25.00%/)
})
import { localTutor } from './LocalTutor'
test('AI uses local inference only when available, cleans up model and translator', async () => {
  const signal = new AbortController().signal
  await assert.rejects(() => localTutor({}, 'test', signal), /没有可用/)
  let ended = 0
  const device = {
    LanguageModel: {
      availability: async () => 'available',
      create: async () => ({
        prompt: async (question: string) => {
          assert.match(question, /caseABC/)
          return 'Why check?'
        },
        destroy: () => {
          ended++
        },
      }),
    },
    Translator: {
      availability: async () => 'available',
      create: async () => ({
        translate: async () => '为何过牌？',
        destroy: () => {
          ended++
        },
      }),
    },
  }
  assert.equal(await localTutor(device, 'caseABC', signal), '为何过牌？')
  assert.equal(ended, 2)
  const decision = reviewDecisions(exampleHand, exampleRule)[3]
  assert.doesNotMatch(decision.modelContext, /Kd|Qd|2c|7h|对手|我|demo|按钮位|¥/)
})
