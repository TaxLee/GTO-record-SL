/** Build a small, varied and reproducible training selection, preserving all raw precision.
 * node --import tsx tools/selectSpots.ts train.json [evData.json] */
import { readFileSync, writeFileSync } from 'node:fs'
import { audit, pool, validMatch, levels, type Match, type Exercise, loss, street } from '../src/evLogic'
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'))
const games: Match[] = read(process.argv[2])
const priority = ['flopQ', 'turnK', 'riverA', 'riverJ']
games.sort((a, b) => priority.indexOf(a.id) - priority.indexOf(b.id))
games.push(read('solver/flop_check/anchor.json'))
const output = []
for (const g of games) {
  if (!validMatch(g)) throw Error(g.id)
  const rows = pool([g])
  const grouped = Object.groupBy(rows, (e) => audit(e).level)
  console.log(g.id, Object.fromEntries(Object.entries(grouped).map(([k, v]) => [k, v!.length])))
  if (grouped.invalid?.length)
    throw Error('invalid spot ' + JSON.stringify(grouped.invalid[0].spot).slice(0, 400))
  const picked = new Set<Exercise>()
  const weights = new Map<string, number>()
  const attr = (e: Exercise) => {
    const s = e.spot,
      x = s.ts.at(-1)!,
      best = x.q.indexOf(Math.max(...x.q)),
      losses = s.actions.map((_, i) => loss(x, i)).sort((a, b) => a - b)
    return [
      street(s) + '_' + s.seat,
      s.actions[best][0],
      s.hand,
      s.history.join('/'),
      s.board.join(''),
      losses[1] / s.pot < 0.005 ? 'mix' : losses[1] / s.pot < 0.05 ? 'close' : 'clear',
      s.hand + s.history.join(''),
    ]
  }
  const factors = [5, 4, 4, 3, 1, 4, 50]
  const keys = new Map(rows.map((e) => [e, attr(e)]))
  function take(from: Exercise[], limit: number) {
    for (let j = 0; j < limit; j++) {
      let next: Exercise | undefined
      let best = Infinity
      for (const e of from) {
        if (picked.has(e)) continue
        const weight =
          keys.get(e)!.reduce((n, k, i) => n + (weights.get(i + ':' + k) || 0) * factors[i], 0) -
          Math.log10(Math.max(1e-12, e.spot.ts.at(-1)!.reach))
        if (weight < best) {
          best = weight
          next = e
        }
      }
      if (!next) break
      picked.add(next)
      keys.get(next)!.forEach((k, i) => weights.set(i + ':' + k, (weights.get(i + ':' + k) || 0) + 1))
    }
  }
  const ok = grouped.pass || []
  take(
    ok.filter((e) => e.spot.board.length === g.board.length),
    g.id === 'flopQ' ? 20 : g.id === 'turnK' ? 24 : 30,
  )
  if (g.id === 'flopQ')
    take(
      ok.filter((e) => e.spot.board.length === 4),
      10,
    )
  if (g.board.length < 5)
    take(
      ok.filter((e) => e.spot.board.length === 5),
      6,
    )
  if (g.id !== 'anchor') take(ok, 32 - picked.size)
  for (const k of Object.keys(levels) as (keyof typeof levels)[])
    if (k !== 'pass') take(grouped[k] || [], k === 'unstable' ? 4 : 2)
  // Keep every flop decision, including all six initial leads, so a user can inspect why the others were withheld.
  if (g.id === 'flopQ') for (const e of rows) if (e.spot.board.length === 3) picked.add(e)
  const spots = [...picked].map((x) => x.spot)
  console.log('selected', spots.length, 'graded', [...picked].filter((e) => audit(e).level === 'pass').length)
  output.push({ ...g, spots, reviewed: { total: rows.length, passed: ok.length } })
}
writeFileSync(process.argv[3] || 'src/evData.json', JSON.stringify(output) + '\n')
