// One street, two players. All chip amounts are net of earlier contributions.
export const riverPot = 300
export const riverSizes = [
  [100, '1/3'],
  [150, '1/2'],
  [225, '3/4'],
  [300, '满池'],
  [450, '1.5倍'],
  [600, '2倍'],
] as const

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a
}

// A null bluff percentage follows the exact indifference point when the bet changes.
// The manual slider uses integer percentages, never the rounded display threshold.
export function riverModel(bet: number, bluffPercent: number | null) {
  if (!Number.isSafeInteger(bet) || bet <= 0 || bet > 600) throw new RangeError('下注超出示例范围')
  if (bluffPercent !== null && (!Number.isInteger(bluffPercent) || bluffPercent < 0 || bluffPercent > 100))
    throw new RangeError('诈唬占比须为 0 到 100 的整数')
  const reward = riverPot + bet
  const finalPot = reward + bet
  const breakEven = bet / finalPot
  const step = gcd(reward, bet)
  return {
    reward,
    finalPot,
    breakEven,
    bluffShare: bluffPercent === null ? breakEven : bluffPercent / 100,
    callEV: bluffPercent === null ? 0 : (bluffPercent * finalPot - 100 * bet) / 100,
    foldThreshold: bet / reward,
    mdf: riverPot / reward,
    valueWeight: reward / step,
    bluffWeight: bet / step,
  }
}
