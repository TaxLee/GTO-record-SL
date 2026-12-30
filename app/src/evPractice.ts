import depthData from './evData17.json'
import fullData from './evData16.json'
import newData from './evData15.json'
import source from './evData.json'
import { two, audit, canGrade, pool, score, street, validMatch, type Exercise, type Match } from './evLogic'
function expand(g: Match) {
  if (
    g.mode !== 'closed' &&
    g.mode !== 'full' &&
    g.mode !== 'conditional' &&
    g.mode !== 'depth' &&
    g.mode !== 'resolve'
  )
    return g
  // A single public-history vector is shared. Conditioning on the actor's actual cards is exact.
  const spots = g.spots.map((s) => {
    const w = g.basePost?.[(g.mode === 'closed' ? '' : s.board.join('') + ':') + s.history.join('/')]
    const hands = s.seat === 'IP' ? g.oop : g.ip
    if (!w || w.length !== hands.length || w.some((v) => !Number.isFinite(v) || v < 0))
      return { ...s, post: undefined }
    const blocked = new Set([...s.board, ...two(s.hand)])
    const post = w.map((x, i) => (two(hands[i]).some((c) => blocked.has(c)) ? 0 : x))
    const total = post.reduce((a, b) => a + b, 0)
    return { ...s, post: total > 0 ? post.map((x) => x / total) : undefined }
  })
  return { ...g, spots }
}
export const deepGames = (depthData as unknown as Match[]).map(expand)
export const fullGames = (fullData as unknown as Match[]).map(expand)
export const additions = [...(newData as unknown as Match[]).map(expand), ...fullGames, ...deepGames]
export const games = [...(source as Match[]), ...additions].filter(validMatch)
export const exercises = pool(games).filter((e) => audit(e).level !== 'invalid')
export const bank = new Map(exercises.map((e) => [e.id, e]))
// Keep original log scores but redirect later visits to the equivalent upgraded decision.
const upgraded = new Map(exercises.filter((e) => e.game.id === 'deepQ').map((e) => [e.spot.id, e]))
export function latest(e: Exercise) {
  if (e.game.id !== 'flopQ') return e
  const current = upgraded.get(e.spot.id)
  if (!current) return e
  const { spot: s } = e,
    { spot: t } = current
  return s.actions.join() === t.actions.join() &&
    s.seat === t.seat &&
    s.hand === t.hand &&
    s.pot === t.pot &&
    s.history.join() === t.history.join() &&
    s.board.join() === t.board.join()
    ? current
    : e
}
export const retired = (e: Exercise) => latest(e) !== e
const current = exercises.filter((e) => !retired(e))
export const graded = current.filter(canGrade)
export const reference = current.filter((e) => !canGrade(e))
export const storageKey = 'pocket:decision:1.4'
export type Attempt = { id: string; choice: number }
export type Round = { ids: string[]; cursor: number; choices: number[]; title: string }
export type Progress = { log: Attempt[]; round?: Round }
const scoredIds = new Set(exercises.filter(canGrade).map((e) => e.id))
// Observations have their own retention budget, so browsing them cannot erase a graded retry.
function retain(log: Attempt[]) {
  let scored = 0,
    viewed = 0
  const out: Attempt[] = []
  for (let i = log.length - 1; i >= 0; i--) {
    const a = log[i]
    if ((scoredIds.has(a.id) ? ++scored : ++viewed) <= 500) out.push(a)
    if (scored >= 500 && viewed >= 500) break
  }
  return out.reverse()
}
export function restore(raw: string | null): Progress {
  const empty = { log: [] }
  if (!raw) return empty
  try {
    const o = JSON.parse(raw)
    if (!Array.isArray(o.log)) return empty
    const valid = (id: string, i: number) =>
      bank.has(id) && Number.isInteger(i) && i >= 0 && i < bank.get(id)!.spot.actions.length
    const log = retain(o.log.filter((a: Attempt) => a && valid(a.id, a.choice)))
    const r = o.round
    if (
      r &&
      typeof r.title === 'string' &&
      r.title.length <= 50 &&
      Array.isArray(r.ids) &&
      r.ids.length > 0 &&
      r.ids.length <= 10 &&
      new Set(r.ids).size === r.ids.length &&
      r.ids.every((id: string) => bank.has(id)) &&
      Number.isInteger(r.cursor) &&
      r.cursor >= 0 &&
      r.cursor <= r.ids.length &&
      Array.isArray(r.choices) &&
      r.choices.length <= r.ids.length &&
      [r.cursor, r.cursor + 1].includes(r.choices.length) &&
      r.choices.every((i: number, j: number) => valid(r.ids[j], i))
    ) {
      const ids = r.ids.map((id: string, i: number) => (i < r.choices.length ? id : latest(bank.get(id)!).id))
      if (new Set(ids).size === ids.length) return { log, round: { ...r, ids } }
    }
    return { log }
  } catch {
    return empty
  }
}
export function answer(state: Progress, choice: number): Progress {
  const r = state.round
  if (!r || r.choices.length !== r.cursor || r.cursor >= r.ids.length) return state
  const id = r.ids[r.cursor],
    e = bank.get(id)
  if (!e || !Number.isInteger(choice) || choice < 0 || choice >= e.spot.actions.length) return state
  const log = retain([...state.log, { id, choice }])
  return { log, round: { ...r, choices: [...r.choices, choice] } }
}
export function advanceEv(state: Progress): Progress {
  const r = state.round
  return r && r.cursor < r.choices.length ? { ...state, round: { ...r, cursor: r.cursor + 1 } } : state
}
export function summarize(log: Attempt[]) {
  const rows = log.map(({ id, choice }) => {
    const e = bank.get(id)!
    return { e, choice, ...score(e, choice)! }
  })
  const counted = rows.filter((x) => x.points !== null)
  const last = [
    ...new Map(
      counted
        .map((x) => ({ ...x, e: latest(x.e) }))
        .filter((x) => scoredIds.has(x.e.id))
        .map((x) => [x.e.id, x]),
    ).values(),
  ]
  const redo = last.filter((x) => !x.ok).sort((a, b) => b.ratio - a.ratio)
  const avg = (get: (x: (typeof rows)[number]) => number) =>
    counted.length ? counted.reduce((s, x) => s + get(x), 0) / counted.length : 0
  return {
    rows,
    redo,
    count: counted.length,
    distinct: last.length,
    points: avg((x) => x.points!),
    loss: avg((x) => x.ratio),
    perfect: counted.filter((x) => x.ok).length,
  }
}
export function planned(src: Exercise[], state: Progress, n = 6, rng = Math.random) {
  const entries = new Map(state.log.map(({ id }, i) => [bank.has(id) ? latest(bank.get(id)!).id : id, i]))
  const sorted = src
    .map((e) => ({ e, order: (entries.get(e.id) ?? -1) + rng() }))
    .sort((a, b) => a.order - b.order)
  const ids: string[] = [],
    used = new Map<string, number>()
  const rank = (e: Exercise) =>
    (entries.has(e.id) ? 100 : 0) +
    (used.get(street(e.spot)) || 0) +
    (used.get(e.game.id) || 0) +
    (used.get(e.spot.seat) || 0)
  while (ids.length < n && sorted.length) {
    sorted.sort((a, b) => rank(a.e) - rank(b.e) || a.order - b.order)
    const e = sorted.shift()!.e
    ids.push(e.id)
    for (const k of [street(e.spot), e.game.id, e.spot.seat]) used.set(k, (used.get(k) || 0) + 1)
  }
  return ids
}
export function nextSet(state: Progress, title: string, ids: string[]): Progress {
  return ids.length ? { log: state.log, round: { ids, cursor: 0, title, choices: [] } } : state
}
