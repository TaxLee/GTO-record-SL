import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { lessons, matrix, seats } from './lessons'
import { blank, presets, type Props, type Session } from './model'

// Ignore the browser stylesheet when rendering the React trees in Node.
registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('/insights.css')) return { format: 'module', source: '', shortCircuit: true }
    return next(url, ctx)
  },
})
const { Stats, Learn } = await import('./Insights')
const props = (sessions: Session[] = []) => ({ data: { sessions, templates: [] } }) as unknown as Props

test('169 hand classes cover all 1326 combos without duplicate cells', () => {
  const hands = new Set(matrix.map((c) => c.hand))
  assert.equal(hands.size, 169)
  assert.equal(
    matrix.reduce((n, c) => n + c.combos, 0),
    1326,
  )
  assert.equal(matrix[0].hand, 'AA')
  assert.equal(matrix[1].hand, 'AKs')
  assert.equal(matrix[13].hand, 'AKo')
  assert.equal(matrix[168].hand, '22')
  for (const s of seats) {
    assert.ok(s.open.has('AA') && !s.open.has('72o'))
    assert.equal(s.open.size, s.range.split(' ').length)
    for (const hand of s.open) assert.ok(hands.has(hand))
  }
})
test('all offline lessons include a valid quiz and reference, and full matrix renders', () => {
  assert.equal(lessons.length, 16)
  for (const l of lessons) {
    assert.ok(l.options[l.answer])
    assert.ok(l.sources.every((s) => s[1].startsWith('https://')))
  }
  const html = renderToStaticMarkup(createElement(Learn, props()))
  assert.equal(html.match(/aria-label="[2-9AKQJT]{2}[so]? /g)?.length, 169)
  assert.match(html, /12000 分封顶局/)
  assert.match(html, /GTO 与针对性调整/)
})
test('empty statistics and signed values in summary, hourly, and subgroup drilldowns', () => {
  assert.match(renderToStaticMarkup(createElement(Stats, props())), /暂无记录/)
  const rows = [50000, -40000, 0, 10000].map((quick, i) => ({
    date: '2026-01-0' + (i + 1),
    id: String(i),
    created: i,
    quick,
    title: '样例' + i,
    note: '',
    hands: [],
    rule: [presets[0], presets[2], blank, blank][i],
    minutes: [120, 0, 60, 60][i],
  }))
  const html = renderToStaticMarkup(createElement(Stats, props(rows)))
  for (const token of [
    '+¥200.00',
    '+¥50.00',
    '+¥150.00',
    '¥400.00',
    '50%',
    '样例3',
    '按日最大回撤',
    '盈利场次占比',
    '4 场',
    '3 场',
    '规则不完整',
    '无上限',
  ])
    assert.ok(html.includes(token), token)
})
