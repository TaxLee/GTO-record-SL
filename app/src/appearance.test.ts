import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseTheme, parseAppearance, fallback, resolveTheme, themes } from './appearance'

test('缺省或损坏的偏好在深浅色系统都默认晴空蓝', () => {
  for (const raw of [null, 'not json', '{}', 'null', '{"mode":"legacy"}']) {
    const p = parseAppearance(raw)
    assert.deepEqual(p, fallback)
    assert.equal(resolveTheme(p, false), 'blue')
    assert.equal(resolveTheme(p, true), 'blue')
  }
})
test('已启用跟随系统时，缺省日间用晴空蓝，保留选过的日间皮肤', () => {
  const p = parseAppearance('{"mode":"system","day":"night"}')
  assert.equal(resolveTheme(p, false), 'blue')
  assert.equal(resolveTheme(p, true), 'night')
  assert.equal(resolveTheme(parseAppearance('{"mode":"system","day":"jade"}'), false), 'jade')
})
test('五套手动选择均跨刷新保留，不受系统深浅色影响', () => {
  for (const t of themes) {
    const p = parseAppearance(JSON.stringify(chooseTheme(fallback, t)))
    assert.equal(resolveTheme(p, false), t)
    assert.equal(resolveTheme(p, true), t)
  }
})
test('手动选用深夜蓝不丢失之前的日间主题', () => {
  const previous = chooseTheme(fallback, 'sand')
  const manual = chooseTheme(previous, 'night')
  const p = chooseTheme(parseAppearance(JSON.stringify(manual)), 'system')
  assert.equal(resolveTheme(p, false), 'sand')
  assert.equal(resolveTheme(p, true), 'night')
})

test('爆金币仅供手动选择，跟随系统保留最近一次日间皮肤', () => {
  const pref = chooseTheme(chooseTheme(fallback, 'jade'), 'jackpot')
  assert.deepEqual(parseAppearance(JSON.stringify(pref)), { mode: 'jackpot', day: 'jade' })
  assert.equal(resolveTheme(chooseTheme(pref, 'system'), false), 'jade')
  assert.equal(resolveTheme(chooseTheme(pref, 'system'), true), 'night')
  assert.equal(parseAppearance('{"mode":"system","day":"jackpot"}').day, 'blue')
})
