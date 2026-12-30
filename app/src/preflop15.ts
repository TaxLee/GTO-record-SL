import source from './preflop15.json'
import { deck, parseCards, ranks, signs } from './cards'

// Source rows are percentages. All exported weights and probabilities are fractions.
export const positions = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']
export const depths = [40, 100, 200]
const order = ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN']
export type Scenario = {
  opener: string
  defender: string
  depth: number
  line: 'srp' | '3bet'
  board: string[]
}
export type Player = 'IP' | 'OOP'
export const hands = source.hands
const tables: Record<string, number[][]> = source.tables
const suits = Object.keys(signs)
export const groups = hands.map((h) => {
  const cards: string[] = []
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      if (h.length === 2 ? i < j : h[2] === 's' ? i === j : i !== j)
        cards.push(h[0] + suits[i] + h[1] + suits[j])
    }
  return cards
})
const byCombo = new Map(
  groups.flatMap((list, i) =>
    list.flatMap(
      (h) =>
        [
          [h, i],
          [h.slice(2) + h.slice(0, 2), i],
        ] as [string, number][],
    ),
  ),
)
const groupByCombo = new Map(
  groups.flatMap((list) =>
    list.flatMap(
      (h) =>
        [
          [h, h],
          [h.slice(2) + h.slice(0, 2), h],
        ] as [string, string][],
    ),
  ),
)
export function openingActions(s: Scenario) {
  const arr = tables[[s.opener, s.defender, s.depth].join(':')]
  if (
    !arr ||
    !['srp', '3bet'].includes(s.line) ||
    s.board.length > 5 ||
    s.board.some((c) => !deck.includes(c)) ||
    new Set(s.board).size !== s.board.length
  )
    throw Error('翻前情景参数无效')
  return arr
}
export function parseScenario(input?: string): Scenario {
  if (!input) return { opener: 'BTN', defender: 'BB', depth: 100, line: 'srp', board: [] }
  const [opener, defender, amount, line, raw = '', ...more] = input.split(':')
  const board = parseCards(raw)
  if (more.length || !board || (line !== 'srp' && line !== '3bet')) throw Error('翻前情景格式错误')
  const s: Scenario = { opener, defender, depth: Number(amount), line, board }
  openingActions(s)
  return s
}
export function scenarioKey(s: Scenario) {
  openingActions(s)
  return [s.opener, s.defender, s.depth, s.line, ...(s.board.length ? [s.board.join('')] : [])].join(':')
}
export function geometry(s: Scenario) {
  const openerIP = order.indexOf(s.opener) > order.indexOf(s.defender)
  const ipSeat = openerIP ? s.opener : s.defender,
    oopSeat = openerIP ? s.defender : s.opener
  const open = s.opener === 'SB' ? 3 : 2.5,
    three = openerIP ? 11 : 8
  const paid = s.line === 'srp' ? open : three
  const active = [s.opener, s.defender]
  const idle = (active.includes('SB') ? 0 : 0.5) + (active.includes('BB') ? 0 : 1)
  const pot = paid * 2 + idle,
    stack = s.depth - paid
  return { openerIP, ipSeat, oopSeat, open, three, idle, pot, stack, spr: stack / pot }
}
export function pathWeights(s: Scenario, row: number[]) {
  const [open, flat, three, call] = row
  return s.line === 'srp'
    ? { opener: open / 100, defender: flat / 100 }
    : { opener: (open * call) / 10000, defender: three / 100 }
}
export function comboWeight(s: Scenario, seat: Player, h: string) {
  const i = byCombo.get(h)
  if (i == null) throw Error('无效的两张底牌')
  const weights = pathWeights(s, openingActions(s)[i])
  if (s.board.includes(h.slice(0, 2)) || s.board.includes(h.slice(2))) return 0
  return (seat === 'IP') === geometry(s).openerIP ? weights.opener : weights.defender
}
export function positionRanges(s: Scenario) {
  const opener: Record<string, number> = {},
    defender: Record<string, number> = {}
  const geo = geometry(s)
  openingActions(s).forEach((row, i) => {
    const p = pathWeights(s, row)
    if (!p.opener && !p.defender) return
    for (const h of groups[i]) {
      if (s.board.includes(h.slice(0, 2)) || s.board.includes(h.slice(2))) continue
      if (p.opener) opener[h] = p.opener
      if (p.defender) defender[h] = p.defender
    }
  })
  return { ...geo, ip: geo.openerIP ? opener : defender, oop: geo.openerIP ? defender : opener }
}
type Weights = Record<string, number>
// Remove either card, add back the exact two-card holding counted in both exclusions.
function compatible(weights: Weights) {
  const mass: Weights = {},
    counts: Weights = {}
  let sum = 0,
    count = 0
  for (const [h, w] of Object.entries(weights)) {
    sum += w
    count++
    for (const c of [h.slice(0, 2), h.slice(2)]) {
      mass[c] = (mass[c] || 0) + w
      counts[c] = (counts[c] || 0) + 1
    }
  }
  return (h: string) => {
    const x = h.slice(0, 2),
      y = h.slice(2),
      both = weights[h] || 0
    const n = count - (counts[x] || 0) - (counts[y] || 0) + (both ? 1 : 0)
    return { mass: n ? sum - (mass[x] || 0) - (mass[y] || 0) + both : 0, count: n }
  }
}
function marginal(weights: Weights, opponent: Weights) {
  const legal = compatible(opponent)
  const probabilities: Weights = {},
    other: Weights = {}
  let combos = 0,
    pairs = 0,
    sum = 0,
    Z = 0
  for (const [h, w] of Object.entries(weights)) {
    const { mass, count } = legal(h)
    if (!count) continue
    other[h] = mass
    combos++
    pairs += count
    sum += w
    probabilities[h] = w * mass
    Z += probabilities[h]
  }
  if (Z <= 0) throw Error('没有合法手牌配对')
  for (const h of Object.keys(probabilities)) probabilities[h] /= Z
  const classes = groups.map((list) => list.reduce((v, h) => v + (probabilities[h] || 0), 0))
  return { probabilities, classes, combos, sum, other, pairs, Z }
}
export function distributions(s: Scenario) {
  const ranges = positionRanges(s)
  const ip = marginal(ranges.ip, ranges.oop)
  const oop = marginal(ranges.oop, ranges.ip)
  if (ip.pairs !== oop.pairs || Math.abs(ip.Z - oop.Z) > 1e-8) throw Error('双方手牌分布不匹配')
  return { ranges, ip, oop, pairs: ip.pairs, Z: ip.Z }
}
// Conditional opponent distribution when the exact two hero cards become known.
export function conditioned(opponent: Weights, h: string) {
  const hand = groupByCombo.get(h)
  if (hand == null) throw Error('无效的两张底牌')
  const probs: Weights = {}
  const held = [hand.slice(0, 2), hand.slice(2)]
  let sum = 0
  for (const [combo, w] of Object.entries(opponent)) {
    if (held.includes(combo.slice(0, 2)) || held.includes(combo.slice(2))) continue
    probs[combo] = w
    sum += w
  }
  if (!sum) throw Error('没有相容的对手组合')
  for (const c of Object.keys(probs)) probs[c] /= sum
  return { probs, classes: groups.map((list) => list.reduce((x, h) => x + (probs[h] || 0), 0)), sum }
}
export function sortedClass(h: string) {
  const x = h[0],
    y = h[2]
  if (!byCombo.has(h)) throw Error('无效的两张底牌')
  return x === y ? x + y : (ranks.indexOf(x) < ranks.indexOf(y) ? x + y : y + x) + (h[1] === h[3] ? 's' : 'o')
}
