import { deepGames,graded,reference } from '../src/evPractice.ts'
import assert from 'node:assert/strict'
assert.equal(graded.length,746)
assert.equal(reference.length,200)
const rows=deepGames.map(g=>[g.id,g.mode,graded.filter(e=>e.game===g).length,reference.filter(e=>e.game===g).length])
assert.deepEqual(rows,[
  ['D100','depth',120,16],['T100','resolve',32,5],['R1009h2d','resolve',32,5],
  ['D200','depth',0,8],['T200','resolve',32,5],['R2009h2d','resolve',32,5]
])
console.log('Pocket 1.7.1 · 746 graded / 200 reference. D200 is observation-only.')
