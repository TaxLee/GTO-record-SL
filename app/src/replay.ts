import { splitPots, type Contributions, type Settlement } from './sidePots'
import { validChips } from './logic'
import { blindsOf } from './stakes'
import type { Hand, HandAction, Rule } from './model'

export const streetTitles = ['翻牌前', '翻牌', '转牌', '河牌']
export const cardCounts = [0, 3, 4, 5]
export const actionTitles = {
  blind: '盲注',
  check: '过牌',
  bet: '下注',
  call: '跟注',
  raise: '加注',
  fold: '弃牌',
  allin: '全下',
  return: '退回',
} satisfies Record<HandAction['kind'], string>

export type Timeline = NonNullable<Hand['timeline']>
export function delta(a: HandAction) {
  return a.kind === 'return' ? -a.amount : a.amount
}

// An authored street replaces that street's old aggregates. Never distribute a
// subtotal among actions we did not observe, or turn an unknown into a zero.
export function applyTimeline(hand: Hand, timeline: Timeline): Hand {
  const touched = new Set([...(hand.timeline?.actions ?? []), ...timeline.actions].map((a) => a.street))
  const rows = hand.rows.map((row) => ({
    ...row,
    streets: row.streets.map((v, i) => (touched.has(i) ? null : v)),
  }))
  for (const a of timeline.actions) {
    if (!rows[a.seat] || !Number.isInteger(a.street) || a.street < 0 || a.street > 3) continue
    const cells = rows[a.seat].streets
    cells[a.street] = (cells[a.street] ?? 0) + delta(a)
  }
  return {
    ...hand,
    rows,
    timeline: timeline.actions.length || timeline.stacks.some((s) => s !== null) ? timeline : undefined,
  }
}

function sameStreetTotal(v: number | null, actual: number, acted: boolean) {
  return acted ? v === actual : v === null || v === 0
}

// Validation covers the recorded action sequence only. Earlier streets may
// consist of totals alone; we cannot infer an action order from those totals.
export function validateTimeline(hand: Hand, rule: Rule): string {
  const t = hand.timeline
  if (t === undefined) return ''
  if (
    !Array.isArray(hand.rows) ||
    hand.rows.some((row) => !row || !Array.isArray(row.streets) || row.streets.length !== 4)
  )
    return '每名玩家须有四街投入记录。'
  const n = hand.rows.length
  if (
    !t ||
    !Array.isArray(t.stacks) ||
    t.stacks.length !== n ||
    !n ||
    n > 10 ||
    t.stacks.some((s) => s !== null && (!validChips(s) || !s))
  )
    return '请为每人填写正整数起始筹码，未知可留空。'
  if (!Array.isArray(t.actions)) return '行动记录不完整。'
  const actions: HandAction[][] = [[], [], [], []]
  let prev = 0
  for (const [i, a] of t.actions.entries()) {
    if (
      !a ||
      !Number.isInteger(a.street) ||
      a.street < prev ||
      a.street > 3 ||
      !Number.isInteger(a.seat) ||
      a.seat < 0 ||
      a.seat >= n ||
      typeof a.kind !== 'string' ||
      !Object.hasOwn(actionTitles, a.kind) ||
      !validChips(a.amount) ||
      (a.kind === 'fold' || a.kind === 'check' ? a.amount !== 0 : !a.amount)
    )
      return '第 ' + (i + 1) + ' 步的玩家、行动、街次或筹码无效。'
    actions[a.street].push(a)
    prev = a.street
  }
  const total = hand.rows.map(() => 0)
  const ceiling = t.stacks.map((stack) => Math.min(stack ?? Infinity, rule.cap || Infinity))
  const folded = new Set<number>(),
    allin = new Set<number>()
  let step = 0
  for (let street = 0; street < 4; street++) {
    const round = actions[street]
    const paid = hand.rows.map(() => 0)
    const seen = new Set<number>(),
      blinds = new Set<number>(),
      completed = new Set<number>()
    const hasOpponent = (seat: number) =>
      hand.rows.some((_, i) => i !== seat && !folded.has(i) && !allin.has(i) && total[i] < ceiling[i])
    let lastRaise = blindsOf(rule)?.[1] ?? 0,
      started = false,
      closed = false
    for (const a of round) {
      step++
      const { seat, kind, amount } = a
      const name = hand.rows[seat].name || '玩家 ' + (seat + 1)
      const issue = (why: string) => '第 ' + step + ' 步 · ' + name + '，' + why
      const high = Math.max(...paid),
        due = high - paid[seat]
      const left = ceiling[seat] - total[seat]
      if (closed || folded.has(seat)) return issue('该行动发生在本街结束或弃牌后。')
      if (kind === 'return') {
        const runnerUp = Math.max(0, ...paid.filter((_, i) => i !== seat))
        const excess = paid[seat] - runnerUp
        if (excess <= 0 || amount !== excess)
          return issue(excess > 0 ? '未跟注部分应退回 ' + excess + ' 分。' : '没有多投的筹码可退。')
        if (hasOpponent(seat)) return issue('请先记录其他玩家的弃牌或全下。')
        closed = true
        allin.delete(seat)
      } else {
        if (n > 1 && n - folded.size <= 1) return issue('其余玩家均已弃牌。')
        if (allin.has(seat) || left <= 0) return issue('已经全下或达到本手上限。')
        if (completed.has(seat) && !due) return issue('没有新的下注需要回应。')
        if (amount > left) return issue('受后手或本手上限限制，最多可再投 ' + left + ' 分。')
        if (kind === 'blind') {
          if (street !== 0 || started || blinds.has(seat))
            return issue('盲注只能在翻牌前其他动作之前登记一次。')
          blinds.add(seat)
          lastRaise = Math.max(lastRaise, amount)
        } else {
          started = true
          if (kind === 'check' && due) return issue('尚需跟注 ' + due + ' 分，不能过牌。')
          if (kind === 'bet' && high) return issue('已有下注，请选择跟注或加注。')
          if (kind === 'bet' && amount < lastRaise && amount !== left)
            return issue('下注至少为 ' + lastRaise + ' 分，短筹码全下请选“全下”。')
          if (kind === 'call' && (!due || amount !== Math.min(due, left)))
            return issue(!due ? '当前无须跟注。' : '应再投入 ' + Math.min(due, left) + ' 分。')
          if (kind === 'raise' && (!high || amount <= due))
            return issue(!high ? '尚无人下注，请选择下注。' : '加注须超过跟注额 ' + due + ' 分。')
          if (kind === 'allin' && t.stacks[seat] !== null && amount !== left)
            return issue('按已知后手与上限，全下应再投入 ' + left + ' 分。')
          if (amount > due) {
            if (n > 1 && !hasOpponent(seat)) return issue('对手均已弃牌、全下或封顶，不能再下注或加注。')
            if (completed.has(seat) && due < lastRaise)
              return issue('短筹码全下未达到最小加注额，不能再加注。')
            const increment = amount - due
            if (kind === 'raise' && increment < lastRaise && amount !== left)
              return issue('本次至少需要投入 ' + (due + lastRaise) + ' 分，短筹码全下请选“全下”。')
            if (increment >= lastRaise) {
              lastRaise = increment
              completed.clear()
            }
          }
          if (kind === 'fold') folded.add(seat)
          if (kind === 'allin') allin.add(seat)
          completed.add(seat)
        }
      }
      seen.add(seat)
      paid[seat] += delta(a)
      total[seat] += delta(a)
      if (!validChips(total[seat])) return issue('累计筹码超出允许范围。')
    }
    for (let i = 0; i < n; i++) {
      const v = hand.rows[i].streets[street]
      const label = streetTitles[street] + ' · ' + hand.rows[i].name
      if (round.length) {
        if (!sameStreetTotal(v, paid[i], seen.has(i))) return label + ' 的行动和该街合计不一致。'
      } else if (v !== null) {
        if (!validChips(v) || !validChips(total[i] + v)) return label + ' 的投入无效。'
        if (v && (folded.has(i) || allin.has(i))) return label + ' 已经弃牌或全下，请核对后续投入。'
        total[i] += v
        if (total[i] > ceiling[i]) return label + ' 的累计投入超过起始筹码或本手上限。'
      }
    }
  }
  return ''
}

export type Frame = {
  street: number
  action?: HandAction
  index?: number
  total: number[]
  round: (number | null)[]
  folded: boolean[]
  allin: boolean[]
  pot: number
  aggregate: boolean
  knownHistory: boolean
  mayRaise: boolean[]
}

export function replayFrames(hand: Hand, boardSize: number, rule: Rule): Frame[] {
  const steps: Frame[] = []
  const actions = hand.timeline?.actions ?? []
  const totals = hand.rows.map(() => 0),
    folded = hand.rows.map(() => false),
    allin = hand.rows.map(() => false)
  const last = Math.max(
    boardSize >= 5 ? 3 : boardSize === 4 ? 2 : boardSize ? 1 : 0,
    actions.at(-1)?.street ?? 0,
    ...hand.rows.map((row) => row.streets.reduce<number>((i, v, j) => (v !== null ? j : i), 0)),
  )
  let i = 0
  let knownHistory = true
  for (let street = 0; street <= last; street++) {
    const aggregate = actions[i]?.street !== street
    const round: (number | null)[] = hand.rows.map(() => null)
    // A street recorded only as totals omits fold information. An automatic
    // all-in runout with no further chips or active opponents is unambiguous.
    const locked = (j: number) =>
      folded[j] ||
      allin[j] ||
      totals[j] === hand.timeline?.stacks[j] ||
      (!!rule.cap && totals[j] === rule.cap)
    if (
      aggregate &&
      (!street ||
        totals.filter((_, j) => !locked(j)).length >= 2 ||
        hand.rows.some((r) => !!r.streets[street]))
    )
      knownHistory = false
    const acted = new Set<number>()
    let lastRaise = blindsOf(rule)?.[1] ?? 0
    const snapshot = (action?: HandAction, index?: number) =>
      steps.push({
        street,
        action,
        index,
        total: [...totals],
        folded: [...folded],
        allin: [...allin],
        round: [...round],
        pot: totals.reduce((a, b) => a + b, 0),
        aggregate,
        knownHistory,
        mayRaise: round.map(
          (n, j) => !acted.has(j) || Math.max(...round.map((v) => v ?? 0)) - (n ?? 0) >= lastRaise,
        ),
      })
    if (aggregate) {
      hand.rows.forEach((r, j) => {
        round[j] = r.streets[street]
        totals[j] += round[j] ?? 0
      })
    }
    snapshot()
    while (actions[i]?.street === street) {
      const a = actions[i],
        j = a.seat
      const increment = (round[j] ?? 0) + delta(a) - Math.max(...round.map((n) => n ?? 0))
      if (a.kind === 'blind') lastRaise = Math.max(lastRaise, a.amount)
      else {
        if (increment > 0 && increment >= lastRaise) {
          lastRaise = increment
          acted.clear()
        }
        acted.add(j)
      }
      if (a.kind === 'fold') folded[j] = true
      if (a.kind === 'allin') allin[j] = true
      if (a.kind === 'return') allin[j] = false
      totals[j] += delta(a)
      round[j] = (round[j] ?? 0) + delta(a)
      snapshot(a, i)
      i++
    }
    // Carry omissions forward. Do not inspect *later* actions when deciding
    // what information was known at an earlier replay frame.
    if (!aggregate) {
      const high = Math.max(...totals)
      if (totals.some((paid, j) => !locked(j) && (paid < high || round[j] === null))) knownHistory = false
    }
  }
  for (const step of steps) {
    step.allin = step.allin.map(
      (v, j) =>
        v || step.total[j] === hand.timeline?.stacks[j] || (!!rule.cap && step.total[j] === rule.cap),
    )
  }
  return steps
}

export function visibleBoard(frame: Frame, board: string[]) {
  return board.slice(0, cardCounts[frame.street])
}

export type PotSnapshot = {
  liveSeats: number[]
  contributions?: Contributions
  settlement?: Settlement
  note: string
}
export function potSnapshot(frame: Frame): PotSnapshot {
  const liveSeats = frame.total.flatMap((_, i) => (frame.folded[i] ? [] : [i]))
  if (!frame.knownHistory) return { liveSeats, note: '前序行动或弃牌记录不全，未自动拆池。' }
  if (!frame.pot || liveSeats.length === 0) return { liveSeats, note: '尚无可分配的投入。' }
  const high = Math.max(...frame.total)
  if (liveSeats.some((i) => frame.total[i] < high && !frame.allin[i])) {
    const topTwo = [...frame.total].sort((a, b) => b - a)
    const uncalled = high - (topTwo[1] ?? 0)
    return {
      liveSeats,
      note: uncalled
        ? '有 ' + uncalled.toLocaleString('zh-CN') + ' 分尚未跟齐，等待回应。'
        : '仍有人尚未跟齐，暂不拆池。',
    }
  }
  const contributions = {
    live: liveSeats.map((i) => frame.total[i]),
    folded: frame.total.filter((_, i) => frame.folded[i]),
  }
  try {
    const settlement = splitPots(contributions)
    return { liveSeats, contributions, settlement, note: '按当前累计投入试算，后续行动可能改变分池。' }
  } catch {
    return { liveSeats, note: '在局与弃牌投入不足以拆池，请核对记录。' }
  }
}

export function equitySeed(hand: Hand, frame: Frame, board: string[], pockets: string[][]) {
  const { contributions } = potSnapshot(frame)
  return {
    ...(contributions ? { contributions } : {}),
    board: visibleBoard(frame, board).join(' '),
    dead: pockets.flatMap((cards, i) => (frame.folded[i] ? cards : [])),
    players: hand.rows.flatMap((row, i) =>
      frame.folded[i]
        ? []
        : [
            {
              name: row.name || '玩家 ' + (i + 1),
              cards: pockets[i].length === 2 ? pockets[i].join(' ') : '',
            },
          ],
    ),
  }
}

export function seatPoints(n: number) {
  if (n < 2) return n === 1 ? [[50, 87]] : []
  const sides = n >= 9 ? 2 : n >= 4 ? 1 : 0
  const bottom = Math.floor((n - 2 * sides) / 2),
    top = n - 2 * sides - bottom
  const row = (count: number, y: number) =>
    (count === 1 ? [50] : count === 2 ? [30, 70] : [21, 50, 79]).map((x) => [x, y])
  const side = (x: number) => (sides === 1 ? [50] : sides === 2 ? [36.5, 63.5] : []).map((y) => [x, y])
  const south = row(bottom, 87)
  const center = Math.floor(bottom / 2)
  return [
    ...south.slice(0, center + 1).reverse(),
    ...side(13).reverse(),
    ...row(top, 13),
    ...side(87),
    ...south.slice(center + 1),
  ]
}

// Frame indexes refer to the revealed decision. A review prompt renders
// frames[index-1] only, so the action being considered has not happened yet.
export function decisions(frames: Frame[], seat?: number) {
  return frames.flatMap((f, i) => {
    const a = f.action
    if (!a || a.kind === 'blind' || a.kind === 'return' || (seat !== undefined && a.seat !== seat))
      return []
    return [i]
  })
}
export function decisionOptions(before: Frame, seat: number, stack: number | null, rule: Rule) {
  const paid = before.round[seat] ?? 0
  const high = Math.max(...before.round.map((x) => x ?? 0))
  const due = Math.max(0, high - paid)
  const left = Math.min(stack ?? Infinity, rule.cap || Infinity) - before.total[seat]
  const call = Math.min(left, due)
  const more = before.folded.some((folded, i) => i !== seat && !folded && !before.allin[i])
  const options: string[] = due > 0 ? ['弃牌', '跟注'] : ['过牌']
  if (left > due && more && before.mayRaise[seat]) options.push(high ? '加注' : '下注')
  // Only a closing heads-up call has a single pot-odds threshold here.
  // Remove uncalled overbets before computing the price of a short call.
  const live = before.total.flatMap((_, i) => (before.folded[i] ? [] : [i]))
  const closes = before.street === 3 || call === left || !more
  if (closes && before.knownHistory && live.length === 2 && call > 0) {
    try {
      const split = splitPots({
        live: live.map((i) => before.total[i] + (i === seat ? call : 0)),
        folded: before.total.filter((_, i) => before.folded[i]),
      })
      const contested = split.pots.filter((p) => p.eligible.length === 2).reduce((a, p) => a + p.amount, 0)
      if (contested > 0 && !split.pots.some((p) => p.eligible.length === 1)) {
        return { options, call, due, price: { contested, threshold: call / contested } }
      }
    } catch {
      // Incomplete contributions cannot support a numerical threshold.
    }
  }
  return { options, call, due }
}
export function describeDecision(a: HandAction, before: Frame) {
  if (a.kind !== 'allin') return actionTitles[a.kind]
  const high = Math.max(...before.round.map((x) => x ?? 0))
  if ((before.round[a.seat] ?? 0) + a.amount <= high) return '跟注'
  return high ? '加注' : '下注'
}
