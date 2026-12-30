import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { RiverLab } from './RiverLab'
import { riverModel, riverPot, riverSizes } from './river'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-10, a + ' != ' + b)

test('river model distinguishes call threshold, bluff risk and MDF for half-pot', () => {
  const r = riverModel(150, null)
  assert.equal(r.finalPot, 600)
  close(r.breakEven, 0.25)
  close(r.mdf, 2 / 3)
  close(r.foldThreshold, 1 / 3)
  assert.deepEqual([r.valueWeight, r.bluffWeight], [3, 1])
  assert.equal(riverModel(150, 10).callEV, -90)
  assert.equal(riverModel(150, 25).callEV, 0)
  assert.equal(riverModel(150, 50).callEV, 150)
})

test('pot-size bet has exact 1/3 indifference point independent of rounded display', () => {
  const r = riverModel(riverPot, null)
  assert.equal(r.callEV, 0)
  close(r.bluffShare, 1 / 3)
  close(r.mdf, 0.5)
  assert.deepEqual([r.valueWeight, r.bluffWeight], [2, 1])
  assert.equal(riverModel(riverPot, 33).callEV, -3)
  assert.equal(riverModel(riverPot, 34).callEV, 6)
})

test('all offered river sizes make both players indifferent in the polarized toy game', () => {
  for (let bet = 75; bet <= 600; bet += 5) {
    const r = riverModel(bet, null)
    close(r.foldThreshold + r.mdf, 1)
    close(r.foldThreshold * riverPot - r.mdf * bet, 0)
    close(r.bluffShare * r.reward - (1 - r.bluffShare) * bet, 0)
    close(r.bluffWeight / (r.bluffWeight + r.valueWeight), r.breakEven)
    assert.equal(riverModel(bet, 0).callEV, -bet)
    assert.equal(riverModel(bet, 100).callEV, r.reward)
    assert.ok(riverModel(bet, 10).callEV < 0 && riverModel(bet, 50).callEV > 0)
  }
  for (const [size] of riverSizes) assert.ok(size >= 75 && size <= 600 && size % 5 === 0)
  for (const bet of [NaN, -1, Infinity, 0, 601, 1.5]) assert.throws(() => riverModel(bet, null))
  for (const share of [-1, NaN, 3.3, 101]) assert.throws(() => riverModel(150, share))
})

test('offline river lesson renders linked values, both sliders and scenarios', () => {
  const html = renderToStaticMarkup(createElement(RiverLab))
  assert.equal(html.match(/type="range"/g)?.length, 2)
  for (const token of ['跟注保本权益', '25%', '66.67%', '33.33%', '3 ∶ 1', '无差异点', '0 分', '多人底池'])
    assert.ok(html.includes(token), token)
})
