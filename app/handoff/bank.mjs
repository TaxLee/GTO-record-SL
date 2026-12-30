import { deepGames,graded,reference } from '../src/evPractice.ts'
import assert from 'node:assert/strict'
const legacy = graded.filter(e => e.game.id !== 'D200v18')
assert.equal(legacy.length,746)
assert.equal(reference.length,200)
const rows=deepGames.map(g=>[g.id,g.mode,graded.filter(e=>e.game===g).length,reference.filter(e=>e.game===g).length])
assert.deepEqual(rows,[
  ['D100','depth',120,16],['T100','resolve',32,5],['R1009h2d','resolve',32,5],
  ['D200','depth',0,8],['T200','resolve',32,5],['R2009h2d','resolve',32,5]
])
const added = graded.filter(e => e.game.id === 'D200v18')
assert.deepEqual([3,4,5].map(n=>added.filter(e=>e.spot.board.length===n).length),[48,72,0])
assert.equal(graded.length,866)
console.log('Pocket 1.8 · 866 graded / 200 reference. D200v18 adds 48 flop and 72 turn.')
