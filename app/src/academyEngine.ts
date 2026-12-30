import { academyCases } from './academyCases'
import { calculateEquity } from './equity'
export const academyKey = 'pocket:academy:v1'
export type Mark = { seen: number; hits: number; correct: boolean }
type Round = { ids: string[]; choices: number[]; cursor: number; retry: boolean }
export type AcademyState = { answers: Record<string, Mark>; round?: Round }
export const academyQuestions = academyCases.flatMap((item) =>
  item.steps.map((step, index) => ({ ...step, id: item.id + '-' + (index + 1), item, index })),
)
const lookup = new Map(academyQuestions.map((q) => [q.id, q]))
export const findQuestion = (id: string) => lookup.get(id)
// Rotate the choices on a retry. Saved answers always use the canonical case index.
export function academyOptionOrder(id: string, attempt: number) {
  const permutations = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 2, 0],
    [2, 0, 1],
    [1, 0, 2],
    [2, 1, 0],
  ]
  let seed = 17
  for (const ch of id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0
  return permutations[(seed + attempt) % 6]
}
export function readAcademy(raw: string | null): AcademyState {
  const answers: AcademyState['answers'] = {}
  try {
    const state = JSON.parse(raw || '{}')
    for (const { id } of academyQuestions) {
      const mark = state?.answers?.[id]
      if (
        mark &&
        Number.isSafeInteger(mark.seen) &&
        mark.seen > 0 &&
        Number.isSafeInteger(mark.hits) &&
        mark.hits >= 0 &&
        mark.hits <= mark.seen &&
        typeof mark.correct === 'boolean' &&
        (mark.correct ? mark.hits > 0 : mark.seen > mark.hits)
      )
        answers[id] = { seen: mark.seen, hits: mark.hits, correct: mark.correct }
    }
    const r = state?.round
    if (
      r &&
      Array.isArray(r.ids) &&
      r.ids.length > 0 &&
      r.ids.length <= lookup.size &&
      new Set(r.ids).size === r.ids.length &&
      r.ids.every((id: string) => lookup.has(id)) &&
      Array.isArray(r.choices) &&
      r.choices.every((x: number) => Number.isInteger(x) && x >= 0 && x <= 2) &&
      r.choices.length <= r.ids.length &&
      Number.isInteger(r.cursor) &&
      r.cursor >= 0 &&
      r.cursor < r.ids.length &&
      [r.cursor, r.cursor + 1].includes(r.choices.length) &&
      typeof r.retry === 'boolean'
    )
      return { answers, round: { ids: r.ids, choices: r.choices, cursor: r.cursor, retry: r.retry } }
  } catch {
    /* ignore malformed, local-only progress */
  }
  return { answers }
}
export function summarizeAcademy({ answers }: AcademyState) {
  const statistics = {
    seen: 0,
    hits: 0,
    total: academyQuestions.length,
    mastered: 0,
    missed: [] as { id: string; title: string; question: string }[],
  }
  for (const q of academyQuestions) {
    const mark = answers[q.id]
    if (!mark) continue
    statistics.seen += mark.seen
    statistics.hits += mark.hits
    if (mark.correct) statistics.mastered++
    else statistics.missed.push({ id: q.id, title: q.item.title, question: q.question })
  }
  return statistics
}
export const academySummary = (raw: string | null) => summarizeAcademy(readAcademy(raw))
export function beginAcademy(state: AcademyState, ids: string[], retry = false): AcademyState {
  const valid = [...new Set(ids.filter((id) => lookup.has(id)))]
  return valid.length ? { ...state, round: { ids: valid, cursor: 0, choices: [], retry } } : state
}
export function markAcademy(state: AcademyState, choice: number): AcademyState {
  const r = state.round
  if (!r || r.choices.length !== r.cursor || !Number.isInteger(choice) || choice < 0 || choice > 2)
    return state
  const q = findQuestion(r.ids[r.cursor])
  if (!q) return state
  const prev = state.answers[q.id],
    correct = q.solution === choice
  const mark = { seen: (prev?.seen ?? 0) + 1, hits: (prev?.hits ?? 0) + Number(correct), correct }
  return { answers: { ...state.answers, [q.id]: mark }, round: { ...r, choices: [...r.choices, choice] } }
}
// The coach owns only the temporary question. The active course, including
// an answered question awaiting feedback, stays in the v1 progress record.
export function answerCoach(state: AcademyState, round: Round, choice: number) {
  if (!round.retry || round.ids.length !== 1 || round.cursor !== 0) return
  const attempt = { answers: state.answers, round }
  const next = markAcademy(attempt, choice)
  if (next === attempt) return
  return { progress: { ...state, answers: next.answers }, round: next.round! }
}
export function advanceAcademy(state: AcademyState): AcademyState {
  const r = state.round
  if (!r || r.choices.length <= r.cursor) return state
  if (r.cursor === r.ids.length - 1) return { answers: state.answers }
  return { ...state, round: { ...r, cursor: r.cursor + 1 } }
}
// Exact conditional equities are fixed in this two-bucket example. Interpolation
// uses legal combo mass, so moving the slider never repeats a card enumeration.
let equities: number[] | undefined
export function weightedRange(weight: number) {
  equities ??= ['QQ,88,66', 'KQ,AQ'].map(
    (range) =>
      calculateEquity({ board: ['Qh', '8s', '6s'], players: [{ cards: ['As', 'Qs'] }, { range }] }).shares[0]
        .equity,
  )
  const setShare = 7 / (7 + (14 * weight) / 100)
  return { setShare, equity: setShare * equities[0] + (1 - setShare) * equities[1] }
}
export function geometry(stack: number, n: number) {
  const fraction = (Math.pow(1 + (2 * stack) / 100, 1 / n) - 1) / 2
  return {
    fraction,
    bets: Array.from({ length: n }, (_, i) => {
      const pot = 100 * (1 + 2 * fraction) ** i
      return { pot, bet: pot * fraction }
    }),
  }
}
export function updateRange(strongBet: number, otherBet: number) {
  const bet = (20 * strongBet) / 100 + (80 * otherBet) / 100
  return {
    bet,
    afterBet: bet === 0 ? null : (20 * strongBet) / 100 / bet,
    afterCheck: bet === 100 ? null : (20 * (1 - strongBet / 100)) / (100 - bet),
  }
}
export function bluffMix(bet: number, air: number) {
  // Pot 100. One unit of pure value always bets, and "air" units never win at showdown.
  const ratio = bet / (100 + bet)
  return {
    bluffShare: bet / (100 + 2 * bet),
    defence: 1 - ratio,
    bluffRate: ratio / air,
    possible: ratio <= air,
  }
}
