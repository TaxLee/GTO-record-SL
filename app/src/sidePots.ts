import { validChips } from './logic'

/** Live chips follow the order of equity seats. Folded chips never win a pot. */
export type Contributions = { live: number[]; folded: number[] }
export type PotLayer = { amount: number; eligible: number[] }
export type Settlement = {
  total: number
  pots: PotLayer[]
  refunds: number[]
}
export type PotResult = Omit<Settlement, 'pots'> & {
  pots: (PotLayer & { equity: number[] })[]
  expected: number[]
  net: number[]
  foldedChips: number
}
export const potName = (i: number) => (i === 0 ? '主池' : '边池 ' + i)

// A change in eligible players creates a new pot. Folded chips alone must
// never split a pot, but they can increase the size of a contested side pot.
export function splitPots({ live, folded }: Contributions): Settlement {
  if (live.length < 1 || live.length + folded.length > 10)
    throw Error('核对在局与弃牌人数，合计不能超过 10 人。')
  const amounts = [...live, ...folded]
  if (amounts.some((n) => !validChips(n)) || live.some((n) => !n))
    throw Error('每名在局玩家须有正整数投入，弃牌者的投入可为 0。')
  const total = amounts.reduce((a, b) => a + b, 0)
  if (!Number.isSafeInteger(total)) throw Error('累计投入超出安全范围。')
  const pots: PotLayer[] = []
  const refunds = live.map(() => 0)
  let start = 0
  for (const level of [...new Set(amounts)].sort((a, b) => a - b)) {
    if (level === 0) continue
    const contributors = amounts.filter((n) => n >= level).length
    const eligible = live.flatMap((n, i) => (n >= level ? [i] : []))
    if (!eligible.length) throw Error('弃牌者投入高于所有在局者，请核对退回和跟注记录。')
    const amount = contributors * (level - start)
    start = level
    if (contributors === 1) refunds[eligible[0]] += amount
    else {
      const last = pots.at(-1)
      // Eligibility sets only shrink as levels increase.
      if (last && last.eligible.length === eligible.length) last.amount += amount
      else pots.push({ amount, eligible })
    }
  }
  return { total, pots, refunds }
}

/** Count winners for each pot on the SAME runout and legal joint deal.
 *  Retain exact fractional chips (no odd-chip seat preference). */
export function potAccumulator(chips: Contributions, seats: number) {
  if (chips.live.length !== seats) throw Error('在局投入数与参与玩家人数不符。')
  const settlement = splitPots(chips)
  const pots = settlement.pots.map((p) => ({ ...p, equity: chips.live.map(() => 0) }))
  const winners = chips.live.map(() => 0)
  return {
    score(values: number[], weight: number) {
      for (const { eligible, equity } of pots) {
        let best = -Infinity,
          n = 0
        for (const i of eligible) {
          if (values[i] > best) {
            best = values[i]
            n = 0
          }
          if (values[i] === best) winners[n++] = i
        }
        const perWinner = weight / n
        for (let j = 0; j < n; j++) equity[winners[j]] += perWinner
      }
    },
    result(mass: number): PotResult {
      const expected = [...settlement.refunds]
      const resolved = pots.map(({ amount, eligible, equity }) => ({
        amount,
        eligible,
        equity: equity.map((sum, i) => {
          const share = sum / mass
          expected[i] += amount * share
          return share
        }),
      }))
      return {
        ...settlement,
        pots: resolved,
        expected,
        net: expected.map((x, i) => x - chips.live[i]),
        foldedChips: chips.folded.reduce((sum, n) => sum + n, 0),
      }
    },
  }
}
