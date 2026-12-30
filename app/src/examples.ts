import type { Hand, Rule } from './model'
export const exampleRule: Rule = { id: 'practice', name: '练习', sb: 5, bb: 10, rate: null, cap: 0 }
export const exampleHand: Hand = {
  id: 'pocket-demo',
  board: 'Qh 8s 6s 2c 7h',
  note: '按钮位持顶对，听花未中。对比河牌不同下注尺度。',
  rows: [
    { name: '我', pos: 'BTN', cards: 'As Qs', streets: [30, 40, 70, 140] },
    { name: '对手', pos: 'BB', cards: 'Kd Qd', streets: [30, 40, 70, 140] },
  ],
  timeline: {
    stacks: [1000, 1000],
    actions: [
      { street: 0, seat: 0, kind: 'blind', amount: 5 },
      { street: 0, seat: 1, kind: 'blind', amount: 10 },
      { street: 0, seat: 0, kind: 'raise', amount: 25 },
      { street: 0, seat: 1, kind: 'call', amount: 20 },
      { street: 1, seat: 1, kind: 'check', amount: 0 },
      { street: 1, seat: 0, kind: 'bet', amount: 40 },
      { street: 1, seat: 1, kind: 'call', amount: 40 },
      { street: 2, seat: 1, kind: 'check', amount: 0 },
      { street: 2, seat: 0, kind: 'bet', amount: 70 },
      { street: 2, seat: 1, kind: 'call', amount: 70 },
      { street: 3, seat: 1, kind: 'check', amount: 0 },
      { street: 3, seat: 0, kind: 'bet', amount: 140 },
      { street: 3, seat: 1, kind: 'call', amount: 140 },
    ],
  },
}
