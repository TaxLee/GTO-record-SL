import type { Match, Spot } from './evLogic'
import full from './evData16.json'
import depth from './evData17.json'
import extension from './evData18.json'

// These files are loaded before the ledger renders. Isolate malformed containers
// and rows before any indexing, expansion or array methods run.
export function inputGames(raw: unknown): Match[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((g: Match) => {
    if (!g || typeof g.id !== 'string' || !Array.isArray(g.spots)) return []
    const spots = g.spots.filter(s => s && typeof s.id === 'string' && typeof s.hand === 'string' &&
      [s.board, s.history, s.actions].every(xs => Array.isArray(xs) && xs.every(x => typeof x === 'string')))
    return [{ ...g, spots }]
  })
}

export const two = (h: string) => [h.slice(0, 2), h.slice(2)]
const postKey = (g: Pick<Match, 'mode'>, s: Spot) =>
  (g.mode === 'closed' ? '' : s.board.join('') + ':') + s.history.join('/')
// A single public-history vector is shared. Condition on the actor's actual cards.
export function posterior(g: Pick<Match, 'mode' | 'basePost' | 'ip' | 'oop'>, s: Spot) {
  const w = g.basePost?.[postKey(g, s)]
  const hands = s.seat === 'IP' ? g.oop : g.ip
  if (!Array.isArray(w) || w.length !== hands.length || w.some((v) => !Number.isFinite(v) || v < 0))
    return undefined
  const blocked = new Set([...s.board, ...two(s.hand)])
  const post = w.map((x, i) => (two(hands[i]).some((c) => blocked.has(c)) ? 0 : x))
  const total = post.reduce((a, b) => a + b, 0)
  return total > 0 ? post.map((x) => x / total) : undefined
}

// The release tests bind the bundled JSON to the solver cases. Keep a private
// snapshot so a run-time mutation cannot change both sides of the comparison.
const fields = ['ip', 'oop', 'wip', 'woop', 'board', 'seats', 'steps', 'osSteps', 'originHistory'] as const
function capture(input: Match) {
  const g: Match = typeof structuredClone === 'function' ? structuredClone(input) : JSON.parse(JSON.stringify(input))
  return { ...g, spots: new Map(g.spots.map(s => [s.id, s])) }
}
const releases = new Map([...inputGames(full), ...inputGames(depth), ...inputGames(extension)].map(g => [g.id, capture(g)]))
function same(a?: readonly unknown[], b?: readonly unknown[]) {
  if (a === undefined || b === undefined) return a === b
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export function matchesRelease(g: Match, s?: Spot) {
  const saved = releases.get(g.id)
  if (!saved) return !['depth', 'resolve', 'full', 'conditional'].includes(g.mode || '')
  if (
    g.mode !== saved.mode || g.depth !== saved.depth || g.source !== saved.source ||
    g.pot !== saved.pot || g.stack !== saved.stack || g.origin !== saved.origin ||
    g.parent !== saved.parent || g.parentReach !== saved.parentReach ||
    g.alternate?.parent !== saved.alternate?.parent || g.alternate?.parentReach !== saved.alternate?.parentReach ||
    g.jointTV !== saved.jointTV || !fields.every(key => same(g[key], saved[key]))
  ) return false
  if (!s) return matchesEvidence(g)
  const row = saved.spots.get(s.id)
  return !!row && s.hand === row.hand && s.seat === row.seat && s.pot === row.pot && s.status === row.status &&
    same(s.board, row.board) && same(s.history, row.history) && same(s.actions, row.actions)
}

// Compare only the relevant tree and row, never scan the whole bank per answer.
// Include nested root bounds and gains even when they are not used by the UI.
function exact(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(b)) {
    if (!Array.isArray(a) || a.length !== b.length) return false
    for (let i = 0; i < b.length; i++) if (!exact(a[i], b[i])) return false
    return true
  }
  if (Array.isArray(a)) return false
  const keys = Object.keys(b)
  return Object.keys(a).length === keys.length && keys.every(k =>
    Object.hasOwn(a, k) && exact((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}
const roots = [
  'tsEngine', 'ts', 'os', 'before', 'alternate', 'precisionRoots', 'standardRoots', 'osWeight',
  'scenario', 'bets', 'raises', 'pairs', 'counts', 'infosets',
] as const
const traces = ['ts', 'os', 'original', 'alt', 'precision', 'standard', 'opponentTV', 'bounds'] as const
export function matchesEvidence(g: Match, s?: Spot) {
  const saved = releases.get(g.id)
  if (!saved) return !['depth', 'resolve', 'full', 'conditional'].includes(g.mode || '')
  if (!roots.every(key => exact(g[key], saved[key]))) return false
  if (!s) return true
  const row = saved.spots.get(s.id)
  if (!row || !traces.every(key => exact(s[key], row[key]))) return false
  const key = postKey(g, s)
  if (!same(g.basePost?.[key], saved.basePost?.[key])) return false
  // Cache only the immutable reference distribution, never the caller's verdict.
  row.post ??= posterior(saved, row)
  return same(s.post, row.post)
}
