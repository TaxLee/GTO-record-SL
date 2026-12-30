import extendedData from './evData18.json'
import depthData from './evData17.json'
import fullData from './evData16.json'
import newData from './evData15.json'
import source from './evData.json'
import { inputGames, posterior } from './evInputs'
import { audit, canGrade, pool, score, street, validMatch, type Exercise, type Match } from './evLogic'
function expand(g: Match) {
  if (
    g.mode !== 'closed' &&
    g.mode !== 'full' &&
    g.mode !== 'conditional' &&
    g.mode !== 'depth' &&
    g.mode !== 'resolve'
  )
    return g
  const spots = g.spots.flatMap((s) => {
    const post = posterior(g, s)
    return post ? { ...s, post } : []
  })
  return { ...g, spots }
}
export function prepareGames(raw: unknown) {
  return inputGames(raw).filter(validMatch).map(expand)
}
export const deepGames = prepareGames(depthData)
export const fullGames = prepareGames(fullData)
export const extendedGames = prepareGames(extendedData)
export const additions = [...prepareGames(newData), ...fullGames, ...deepGames, ...extendedGames]
export const games = [...prepareGames(source), ...additions]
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
export type Review = Record<string, { choice: number; at?: number }>
export type Progress = { log: Attempt[]; round?: Round; review?: Review }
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
// Fill gaps using visible attempts only. Unknown dates stay unknown after an upgrade.
function mergeReview(log: Attempt[], saved?: Review): Review {
  const review: Review = {}
  if (saved && typeof saved === 'object') {
    for (const [id, row] of Object.entries(saved)) {
      const e = bank.get(id)
      if (!e || !scoredIds.has(id) || !row || !Number.isInteger(row.choice) ||
          row.choice < 0 || row.choice >= e.spot.actions.length) continue
      const at = row.at
      review[id] = at != null && Number.isSafeInteger(at) && at > 0 && at <= Date.now()
        ? { choice: row.choice, at } : { choice: row.choice }
    }
  }
  // Latest visible action wins. Older entries for the same ID cannot erase its timestamp.
  for (const [id, choice] of new Map(log.map(a => [a.id, a.choice]))) {
    if (scoredIds.has(id) && review[id]?.choice !== choice) review[id] = { choice }
  }
  return review
}

export function restore(raw: string | null): Progress {
  const empty = { log: [] }
  if (!raw) return empty
  try {
    const o = JSON.parse(raw)
    if (!Array.isArray(o.log)) return empty
    const valid = (id: string, i: number) =>
      bank.has(id) && Number.isInteger(i) && i >= 0 && i < bank.get(id)!.spot.actions.length
    const validLog: Attempt[] = o.log.filter((a: Attempt) => a && valid(a.id, a.choice))
    const log = retain(validLog)
    const base: Progress = { log }
    if (o.review || validLog.length > log.length) base.review = mergeReview(validLog, o.review)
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
      if (new Set(ids).size === ids.length) return { ...base, round: { ...r, ids } }
    }
    return base
  } catch {
    return empty
  }
}
export function answer(state: Progress, choice: number, at = Date.now()): Progress {
  const r = state.round
  if (!r || r.choices.length !== r.cursor || r.cursor >= r.ids.length) return state
  const id = r.ids[r.cursor],
    e = bank.get(id)
  if (!e || !Number.isInteger(choice) || choice < 0 || choice >= e.spot.actions.length) return state
  const log = retain([...state.log, { id, choice }])
  const next: Progress = { ...state, log, round: { ...r, choices: [...r.choices, choice] } }
  if (scoredIds.has(id)) {
    next.review = { ...(state.review ?? mergeReview(state.log)), [id]: { choice, at } }
  }
  return next
}
export function advanceEv(state: Progress): Progress {
  const r = state.round
  return r && r.cursor < r.choices.length ? { ...state, round: { ...r, cursor: r.cursor + 1 } } : state
}
// The cache belongs to this immutable bank instance. User-supplied evidence still
// goes through the full audit on every call to score or canGrade.
function freezeBank(value: unknown) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return
  Object.freeze(value)
  for (const child of Object.values(value)) freezeBank(child)
}
for (const e of exercises) freezeBank(e)
type Verdict = NonNullable<ReturnType<typeof score>>
const cached = new WeakMap<Exercise, Map<number, Verdict>>()
function result({ id, choice }: Attempt) {
  const e = bank.get(id)!
  let actions = cached.get(e)
  if (!actions) cached.set(e, actions = new Map())
  let verdict = actions.get(choice)
  if (!verdict) {
    verdict = score(e, choice)!
    Object.freeze(verdict.report)
    actions.set(choice, verdict)
  }
  return { e, choice, ...verdict }
}

export function summarize(log: Attempt[], review?: Review) {
  const rows = log.map(result)
  const counted = rows.filter((x) => x.points !== null)
  const byId = new Map<string, (typeof rows)[number]>()
  for (const [id, row] of Object.entries(review ?? {})) {
    if (!scoredIds.has(id)) continue
    const e = latest(bank.get(id)!)
    if (scoredIds.has(e.id)) byId.set(e.id, { ...result({ id, choice: row.choice }), e })
  }
  for (const x of counted) {
    const e = latest(x.e)
    if (scoredIds.has(e.id)) byId.set(e.id, { ...x, e })
  }
  const last = [...byId.values()]
  const redo = last.filter((x) => !x.ok).sort((a, b) => b.ratio - a.ratio)
  const avg = (get: (x: (typeof rows)[number]) => number) =>
    counted.length ? counted.reduce((s, x) => s + get(x), 0) / counted.length : 0
  return {
    rows,
    redo,
    count: counted.length,
    distinct: last.length,
    last,
    points: avg((x) => x.points!),
    loss: avg((x) => x.ratio),
    perfect: counted.filter((x) => x.ok).length,
  }
}
export function planned(src: Exercise[], state: Progress, n = 6, rng = Math.random) {
  const entries = new Map<string, number>()
  for (const id of Object.keys(state.review ?? {})) if (bank.has(id)) entries.set(latest(bank.get(id)!).id, 0)
  state.log.forEach(({ id }, i) => entries.set(bank.has(id) ? latest(bank.get(id)!).id : id, i + 1))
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
  return ids.length ? { ...state, round: { ids, cursor: 0, title, choices: [] } } : state
}

export type PickReason = '错题重练' | '薄弱街次' | '新题' | '间隔复习'
export function recommend(state: Progress, now = Date.now(), stats = summarize(state.log, state.review)) {
  const day = 86400000
  const seen = new Map(stats.last.map(row => [row.e.id, row]))
  const errors = new Map<string, number[]>()
  for (const row of stats.last) {
    const key = street(row.e.spot)
    const bucket = errors.get(key) ?? []
    bucket.push(row.ratio)
    errors.set(key, bucket)
  }
  const weakness = [...errors].map(([label, losses]) => ({
    label, n: losses.length, mean: losses.reduce((a,b) => a+b, 0) / losses.length,
  })).filter(row => row.n >= 2 && row.mean > 0.005).sort((a,b) => b.mean-a.mean)[0]
  const due = (e: Exercise) => {
    const at = state.review?.[e.id]?.at
    return !at || now - at >= (seen.get(e.id)?.ok ? 3 : 1) * day
  }
  const choices: {e: Exercise; reason: PickReason}[] = []
  const taken = new Set<string>()
  const path = (e: Exercise) => e.game.id + '/' + e.spot.history.join('/')
  const add = (source: Exercise[], count: number, reason?: PickReason) => {
    while (count-- > 0 && choices.length < 6) {
      const previous = choices.at(-1)?.e
      const possible = source.filter(e => !taken.has(e.id) && (!previous || path(previous) !== path(e)))
      if (!possible.length) break
      const e = possible.find(x => !choices.some(y => y.e.game.id === x.game.id)) ?? possible[0]
      choices.push({e, reason: reason ?? (seen.has(e.id) ? '间隔复习' : '新题')})
      taken.add(e.id)
    }
  }
  const fresh = graded.filter(e => !seen.has(e.id))
  const review = graded.filter(e => seen.get(e.id)?.ok && due(e))
    .sort((a,b) => (state.review?.[a.id]?.at ?? 0) - (state.review?.[b.id]?.at ?? 0))
  const missed = stats.redo.map(row=>row.e).filter(due)
  add(missed, 2, '错题重练')
  if (weakness) add([...fresh, ...review].filter(e => street(e.spot) === weakness.label), 2, '薄弱街次')
  add(review, 1)
  add([...fresh, ...review], 6)
  add(missed, 6, '错题重练')
  return choices
}
