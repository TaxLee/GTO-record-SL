import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseTheme, parseAppearance, fallback, resolveTheme, themes } from './appearance'

test('缺省或损坏的偏好回到松石绿 / 深夜蓝自动模式', () => {
  for (const raw of [null, 'not json', '{}', 'null', '{"mode":"legacy"}']) {
    const p = parseAppearance(raw)
    assert.deepEqual(p, fallback)
    assert.equal(resolveTheme(p, false), 'jade')
    assert.equal(resolveTheme(p, true), 'night')
  }
  assert.equal(parseAppearance('{"mode":"system","day":"night"}').day, 'jade')
})
test('四套手动选择均跨刷新保留，不受系统深浅色影响', () => {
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
