import { money, presets, type Rule } from './model'

export type StakesDraft = {
  ch: string
  yuan: string
  small: string
  big: string
  custom?: boolean
  legacy?: string
}

export const ratePresets = [
  { ch: '1', yuan: '1', label: '1 元 / 分' },
  { ch: '2', yuan: '1', label: '5 毛 / 分' },
  { ch: '10', yuan: '1', label: '1 毛 / 分' },
  { ch: '100', yuan: '1', label: '1 分钱 / 分' },
]
export const blindPresets = [
  [1, 2],
  [2, 5],
  [5, 10],
  [10, 20],
  [50, 100],
]
export const maxChips = Math.floor(Number.MAX_SAFE_INTEGER / 100)
const positive = (value: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value > 0 && value <= max

// Prices are rational. Never round each individual chip or buy-in.
function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b]
  return a
}
function reduce(cents: number, chips: number) {
  const by = gcd(cents, chips)
  return { rate: cents / by, lot: chips / by === 1 ? undefined : chips / by }
}
export function rateKey(r: Rule) {
  if (!r.rate) return 'null'
  const price = reduce(r.rate, r.lot ?? 1)
  return String(price.rate) + (price.lot ? '/' + price.lot : '')
}
export function rateLabel(r: Rule) {
  if (!r.rate) return '单价未记录'
  const price = reduce(r.rate, r.lot ?? 1)
  return price.lot ? price.lot + ' 分 = ' + money(price.rate, false) : money(price.rate, false) + ' / 分'
}
export function convert(chips: number, r: Rule): number {
  if (
    !r.rate ||
    !positive(r.rate) ||
    !positive(r.lot ?? 1, maxChips) ||
    !Number.isSafeInteger(chips) ||
    Math.abs(chips) > maxChips
  )
    return NaN
  const lot = BigInt(r.lot ?? 1)
  const n = (BigInt(Math.abs(chips)) * BigInt(r.rate) + lot / 2n) / lot
  return n > BigInt(Number.MAX_SAFE_INTEGER) ? NaN : Number(n) * (chips < 0 && n > 0n ? -1 : 1)
}

function validBlinds(sb: number, bb: number) {
  return positive(sb, maxChips) && positive(bb, maxChips) && sb <= bb
}
// Only interpret an unambiguous, complete two-number blind pair from an old note.
export function blindsOf(r: Rule) {
  if (r.sb !== undefined || r.bb !== undefined)
    return r.sb && r.bb && validBlinds(r.sb, r.bb) ? [r.sb, r.bb] : undefined
  const m = r.blinds?.match(/^\s*(\d+)\s*[/／]\s*(\d+)\s*$/)
  if (m && validBlinds(+m[1], +m[2])) return [+m[1], +m[2]]
}
export function blindKey(r: Rule) {
  const pair = blindsOf(r)
  return pair ? pair.join('/') : r.blinds?.trim() || ''
}
// Legacy backups can carry either a text pair or numeric fields.
export function exceedsBlindCap(r: Rule) {
  return !!r.cap && (blindsOf(r)?.[1] ?? 0) > r.cap
}
export function bbLabel(chips: number, r: Rule) {
  const bb = blindsOf(r)?.[1]
  if (!bb || !Number.isFinite(chips)) return ''
  const size = Math.abs(chips) / bb
  const number =
    size > 0 && size < 0.005 ? '<0.01' : size.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  return (chips < 0 ? '−' : chips > 0 ? '+' : '') + number + ' BB'
}
export function validStakes(r: Rule) {
  if (r.rate !== null && !positive(r.rate)) return false
  if (r.lot !== undefined && (!r.rate || !positive(r.lot, maxChips))) return false
  if (r.sb === undefined && r.bb === undefined) return true
  if (!r.sb || !r.bb || !validBlinds(r.sb, r.bb)) return false
  if (
    r.blinds !== undefined &&
    (typeof r.blinds !== 'string' ||
      (r.blinds.trim() !== r.sb + ' / ' + r.bb && r.blinds.trim() !== r.sb + '/' + r.bb))
  )
    return false
  return !r.rate || Number.isSafeInteger(convert(r.bb, r))
}
export function makeStakes(r: Rule): StakesDraft {
  const pair = blindsOf(r)
  const choice = ratePresets.find((p) => rateKey(r) === String(100 / +p.ch))
  const perYuan = r.rate && (100 * (r.lot ?? 1)) / r.rate
  const byYuan =
    !!perYuan &&
    positive(perYuan, maxChips) &&
    BigInt(perYuan) * BigInt(r.rate!) === 100n * BigInt(r.lot ?? 1)
  return {
    ch: !r.rate ? '' : String(byYuan ? perYuan : (r.lot ?? 1)),
    yuan: !r.rate ? '' : byYuan ? '1' : decimal(r.rate),
    small: pair ? String(pair[0]) : '',
    big: pair ? String(pair[1]) : '',
    legacy: pair ? undefined : r.blinds || undefined,
    custom: !!r.rate && !choice,
  }
}

export function decimal(cents: number) {
  const v = Math.abs(cents).toString().padStart(3, '0')
  return (cents < 0 ? '-' : '') + v.slice(0, -2) + '.' + v.slice(-2)
}
export function parseYuan(input: string) {
  const v = input.trim()
  if (!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(v)) return NaN
  const [w, f = ''] = v.split('.')
  const cents = Number(w + f.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : NaN
}

const parseChips = (s: string) => (/^\d+$/.test(s.trim()) && positive(+s, maxChips) ? +s : NaN)
export function resolveStakes(d: StakesDraft, base: Rule): { rule: Rule; error: string } {
  const rule: Rule = {
    ...base,
    rate: null,
    lot: undefined,
    blinds: undefined,
    sb: undefined,
    bb: undefined,
  }
  let error = ''
  if (d.ch || d.yuan || d.custom) {
    const cents = parseYuan(d.yuan),
      chips = parseChips(d.ch)
    if (!chips) error = '比例中的筹码分须为正整数'
    else if (!positive(cents)) error = '对应金额须大于零，最多两位小数'
    else Object.assign(rule, reduce(cents, chips))
  }
  if (d.small || d.big) {
    const sb = parseChips(d.small),
      bb = parseChips(d.big)
    if (!sb || !bb) error ||= '请将大小盲都填为正整数，或同时留空'
    else if (sb > bb) error ||= '小盲不能高于大盲'
    else if (exceedsBlindCap({ ...base, sb, bb })) error ||= '大盲不能高于每人每手的投入上限'
    else if (rule.rate && !Number.isSafeInteger(convert(bb, rule))) error ||= '大盲的换算金额过大'
    else Object.assign(rule, { sb, bb, blinds: sb + ' / ' + bb })
  } else if (d.legacy) rule.blinds = d.legacy
  return { rule, error }
}
export function autoRule(rule: Rule): Rule {
  const key = rateKey(rule)
  const preset = presets.find((t) => rateKey(t) === key && t.cap === rule.cap)
  if (preset) return { ...rule, id: preset.id, name: preset.name }
  if (!rule.rate && rule.cap === null) return { ...rule, id: 'unknown', name: '未记录' }
  const cap = rule.cap === null ? '' : rule.cap ? ' · 12000 封顶' : ' · 无上限'
  return { ...rule, id: 'stake-' + key.replace('/', '-') + '-' + rule.cap, name: rateLabel(rule) + cap }
}
