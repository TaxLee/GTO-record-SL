import { matrix, seats } from './lessons'
import { riverModel, riverPot, riverSizes } from './river'

export const topics = [
  { title: '翻前范围', hint: '位置与组合数' },
  { title: '赔率与后手', hint: '跟注成本与封顶' },
  { title: '阻断与抓诈', hint: '牌面与范围筛选' },
  { title: '河牌均衡', hint: '防守与混合频率' },
]

export const trainingKey = 'pocket:trainer:v1'

export type Drill = {
  title: string
  scene: string
  context: string
  question: string
  facts: [string, string][]
  board?: string[]
  hero?: string[]
  dial?: '防守' | '下注'
  options: string[]
  correct: number
  reason: string
  lesson: string
  pitfalls?: Record<string, string>
}

type Prompt = Omit<Drill, 'correct' | 'options'>
type Key = { topic: number; variant: number; seed: number }
export type Mode = number | 'mixed' | 'retry'
type Round = { mode: Mode; items: Key[]; index: number; choices: number[] }
export type Training = {
  counts: { seen: number; hits: number }[]
  missed: Key[]
  round?: Round
}
const variants = [2, 3, 2, 3]
const bounded = (x: number, hi: number) => Number.isInteger(x) && x >= 0 && x < hi
const percent = (p: number) => Number((100 * p).toFixed(1)) + '%'
const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const num = (n: number) => numberFormat.format(Number(n.toFixed(2)))
const dialValues = Array.from({ length: 101 }, (_, i) => i + '%')
const suits = 'shdc'
const symbols = '♠♥♦♣'
const cardText = (code: string) => code[0] + symbols[suits.indexOf(code[1])]
const chips = (n: number) => num(n) + ' 分'
const validKey = (key: Key) =>
  key &&
  bounded(key.topic, topics.length) &&
  bounded(key.variant, variants[key.topic]) &&
  bounded(key.seed, 2 ** 32)
const equal = (a: Key, b: Key) => a.topic === b.topic && a.variant === b.variant && a.seed === b.seed

// Replaying a missed item must reconstruct the exact cards and answer order.
function randomFor(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}
function shuffle<T>(items: readonly T[], random: () => number) {
  const pool = items.slice()
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool
}

export function drill(key: Key): Drill {
  const random = randomFor(key.seed)
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]
  const shuffled = shuffle([...suits], random)
  const [a, b, c, d] = shuffled
  function ask(prompt: Prompt, answer: string, others: string[]): Drill {
    const extras = Array.from(new Set(others.filter((x) => x !== answer))).slice(0, 2)
    const options = shuffle([answer, ...extras], random)
    return { ...prompt, options, correct: options.indexOf(answer) }
  }
  const pot = riverPot
  const bet = pick(riverSizes)[0]
  const model = riverModel(bet, null)
  const riverFacts: [string, string][] = [
    ['下注前底池', chips(pot)],
    ['下注', chips(bet)],
  ]
  const { topic, variant } = key
  if (topic === 0) {
    if (variant === 0) {
      const seat = pick(seats)
      // Balance open and fold cases rather than drawing mostly weak combinations.
      const open = random() < 0.5
      const pool = matrix.filter((h) => seat.open.has(h.hand) === open)
      const { hand } = pick(pool)
      const hero = [hand[0] + a, hand[1] + (hand.endsWith('s') ? a : b)]
      const labels = seats.filter((s) => s.open.has(hand)).map((s) => s.id)
      const action = seat.id === 'SB' ? '加到 3 BB' : '加到 2.5 BB'
      return ask(
        {
          title: '首次加注',
          scene: '六人桌 · 翻牌前',
          context: '采用「学习」里的首次加注教学表。前面无人入池，盲注 0.5/1 BB，无前注、无抽水。',
          question: '按这张示例表，你会怎样行动？',
          facts: [
            ['你的位置', seat.id + ' · ' + seat.name],
            ['有效筹码', '100 BB'],
          ],
          hero,
          reason:
            (labels.length
              ? '示例表中，' + hand + ' 在 ' + labels.join('、') + ' 可以开池。'
              : hand + ' 不在示例表的任何开池范围内。') + seat.hint,
          lesson:
            '本题预设了加注尺寸，教学表只区分开池和弃牌，不提供求解器频率。前面有人跟入或加注时，需要重估范围。',
        },
        open ? action : '弃牌',
        [action, '弃牌'],
      )
    }
    const [high, low] = pick(['AK', 'KQ', 'AQ', 'QJ', 'JT'])
    const hero = [high + a, pick([low + b, low + a, high + b, '5' + b])]
    const suited = random() < 0.5
    const left = (rank: string) => shuffled.filter((s) => !hero.includes(rank + s))
    const highs = left(high),
      lows = left(low)
    const common = highs.filter((s) => lows.includes(s)).length
    const all = highs.length * lows.length
    const count = suited ? common : all - common
    const target = high + low + (suited ? 's' : 'o')
    return ask(
      {
        title: '移除已知牌',
        scene: '翻牌前 · 组合计数',
        facts: [
          ['目标牌型', target],
          ['花色', suited ? '同花' : '非同花'],
        ],
        hero,
        context: '只知道自己的两张底牌，暂不考虑对手的行动频率。',
        question: '对手还可能拿到几种 ' + target + '？',
        reason:
          '剩余 ' +
          highs.length +
          ' 张 ' +
          high +
          ' 和 ' +
          lows.length +
          ' 张 ' +
          low +
          '，共有 ' +
          all +
          ' 种组合。两种点数共同剩下的花色为 ' +
          highs
            .filter((s) => lows.includes(s))
            .map((s) => symbols[suits.indexOf(s)])
            .join('、') +
          '。' +
          (suited
            ? '同花共有 ' + common + ' 种。'
            : '非同花共有 ' + all + ' − ' + common + ' = ' + count + ' 种。'),
        pitfalls: {
          [all + ' 种']: '这是同花与非同花的总数。',
          [suited ? '4 种' : '12 种']: '这是移除已知底牌前的组合数。',
        },
        lesson: '两张底牌若同时占用同一花色，计算同花组合时只扣掉这一种花色。',
      },
      count + ' 种',
      [all, 4, 12, common, all - common, 6].map((n) => n + ' 种'),
    )
  }
  if (topic === 1) {
    if (variant === 0) {
      const open = pick([2, 2.5, 3, 3.5])
      const raise = pick([9, 10, 11, 12, 14])
      const call = raise - open,
        final = 2 * raise + 0.5
      return ask(
        {
          title: '面对再加注',
          scene: '翻牌前 · 庄位对大盲',
          facts: [
            ['你开到', open + ' BB'],
            ['大盲加到', raise + ' BB'],
          ],
          hero: ['A' + a, pick(['J', 'Q', 'K']) + a],
          context: '盲注 0.5/1 BB，无前注。除你和大盲外，其他人均已弃牌。假设跟注后直接摊牌，无抽水。',
          question: '只按底池赔率，跟注的保本权益是多少？',
          reason:
            '只需再付 ' +
            raise +
            ' − ' +
            open +
            ' = ' +
            call +
            ' BB。跟注后底池含小盲死钱，共 ' +
            final +
            ' BB。门槛为 ' +
            call +
            ' ÷ ' +
            final +
            ' ≈ ' +
            percent(call / final) +
            '。',
          pitfalls: {
            [percent(call / (final - call))]: '分母还要加上你这次补的筹码。',
            [percent(raise / final)]: '你已投过 ' + open + ' BB，不能再算一次成本。',
          },
          lesson: '若后面还有下注，还要考虑权益实现，不能仅靠底池赔率判断是否跟注。',
        },
        percent(call / final),
        [
          percent(call / (final - call)),
          percent(raise / final),
          percent(call / (final - 0.5)),
          percent(raise / (final - call)),
        ],
      )
    }
    if (variant === 1) {
      const paid = pick([1000, 1500, 2000, 2400, 3000, 4000])
      const cap = 12000 - paid
      const our = cap + pick([2000, 4000, 6000]),
        their = cap + pick([-2500, -1500, 3000, 5000])
      const effective = Math.min(cap, our, their),
        p = paid * 2,
        spr = effective / p
      return ask(
        {
          title: '封顶局的有效后手',
          scene: '两人桌 · 翻牌',
          facts: [
            ['你的后手', chips(our)],
            ['对手后手', chips(their)],
            ['底池', chips(p)],
          ],
          board: ['Q' + a, '8' + b, '6' + a],
          hero: ['A' + a, 'Q' + b],
          context:
            '每人每手四街共用 12,000 分额度。翻牌前双方各投入 ' + chips(paid) + '，含盲注。现在还未下注。',
          question: '按双方能继续投入的额度，筹码底池比（SPR）约为多少？',
          reason:
            '扣除翻前投入，每人的封顶余额为 ' +
            chips(cap) +
            '。把这个余额和两人的后手取最小值，得 ' +
            chips(effective) +
            '。SPR = ' +
            num(effective) +
            ' ÷ ' +
            num(p) +
            ' ≈ ' +
            num(spr) +
            '。',
          pitfalls: {
            [num(Math.min(our, their) / p)]: '此计算忽略了每手封顶。',
            [num(cap / p)]: '此计算忽略了短筹码的实际后手。',
            [num(12000 / p)]: '封顶额度要扣掉本手已经投入的筹码。',
          },
          lesson: '实际后手和封顶余额中，较小的一项决定双方还能打多大的底池。',
        },
        num(spr),
        [Math.min(our, their) / p, cap / p, 12000 / p, our / p, spr * 2, spr / 2].map(num),
      )
    }
    const n = pick([1, 2])
    const final = pot + (n + 2) * bet
    return ask(
      {
        title: '多人底池的跟注成本',
        scene: n + 2 + ' 人底池 · 河牌',
        facts: [
          ['原底池', chips(pot)],
          ['首家下注', chips(bet)],
          ['已跟注', n + ' 人'],
        ],
        hero: ['K' + c, 'Q' + c],
        board: ['Q' + b, 'J' + c, '8' + a, '5' + b, '2' + a],
        context: '每位跟注者均已跟足。轮到你最后行动，各家筹码足够，没有边池或抽水。',
        question: '你的保本权益是多少？平分底池按实际份额算。',
        reason:
          '跟注后底池是 ' +
          pot +
          ' + ' +
          (n + 2) +
          ' × ' +
          bet +
          ' = ' +
          chips(final) +
          '。跟注 ' +
          chips(bet) +
          ' 需要 ' +
          bet +
          ' ÷ ' +
          final +
          ' ≈ ' +
          percent(bet / final) +
          ' 的权益。',
        pitfalls: {
          [percent(bet / (final - bet))]: '分母要包括你的跟注。',
          [percent(bet / (pot + bet))]: '分母还要算上所有人的跟注。',
        },
        lesson: '多人跟注增加了底池，也可能削弱你能分得的份额。这道题只计算跟注门槛。',
      },
      percent(bet / final),
      [percent(bet / (final - bet)), percent(bet / (pot + bet)), percent(model.breakEven)],
    )
  }
  if (topic === 2) {
    // Each listed set beats hero's Kx and K9. All listed two-suited misses lose.
    const board = ['K' + b, '9' + a, '4' + a, '2' + c, '8' + d]
    const valueRanks = shuffle(['9', '4', '2', '8'], random).slice(0, pick([1, 2, 3]))
    if (!valueRanks.includes('9')) valueRanks[0] = '9'
    const bluffs = shuffle(['AQ', 'AJ', 'AT', 'A7', 'QJ', 'QT', 'JT', 'T7'], random).slice(
      0,
      pick([3, 4, 5]),
    )
    if (!bluffs.some((h) => h.includes('A'))) bluffs[0] = 'AQ'
    // T7 on K9482 misses a straight (needs a six or a jack); 7 does not pair.
    const second = pick(['A' + a, 'A' + c, '9' + d])
    const hero = ['K' + d, second]
    const values = valueRanks.length * 3 - (second[0] === '9' ? 2 : 0)
    const live = bluffs.filter((x) => second !== 'A' + a || !x.includes('A')).length
    const total = live + values
    const delta = live * (pot + bet) - values * bet
    const ev = delta / total
    const play = delta > 0 ? '跟注' : delta < 0 ? '弃牌' : '两者等价'
    const suit = symbols[suits.indexOf(a)]
    const context =
      '对手只用暗三条（' +
      valueRanks.map((r) => r + r).join('、') +
      '）和未成同花（' +
      bluffs.map((h) => h[0] + suit + h[1] + suit).join('、') +
      '）下注。排除已知牌后，各组合等权。无平局、无抽水。'
    const reason =
      (second[0] === '9' ? '你拿走一张 9，99 从 3 种减到 1 种。' : '每个暗三条有 3 种组合。') +
      '共 ' +
      values +
      ' 种价值牌。' +
      (second === 'A' + a
        ? cardText(second) + ' 排除了 ' + (bluffs.length - live) + ' 种诈唬。'
        : '你的底牌没有排除任何诈唬。') +
      '还剩 ' +
      live +
      ' 种诈唬，占 ' +
      live +
      ' ÷ ' +
      total +
      ' ≈ ' +
      percent(live / total) +
      '。'
    const question =
      variant === 0 ? '排除已知牌后，诈唬占对手下注范围的多少？' : '只能跟注或弃牌，你会怎么选？'
    const lesson = '结论依赖给定的下注范围。如果对手还会用较弱的成牌下注，需重算赢牌组合。'
    const data = {
      title: variant === 0 ? '阻断了哪些牌？' : '抓诈的期望收益',
      scene: '单挑 · 河牌',
      facts: riverFacts,
      board,
      hero,
      context,
      question,
      lesson,
    }
    if (variant === 0)
      return ask(
        { ...data, reason },
        percent(live / total),
        [
          percent(bluffs.length / (bluffs.length + 3 * valueRanks.length)),
          percent(live / values),
          percent(model.breakEven),
          percent(model.foldThreshold),
          percent(model.mdf),
          percent(0.2),
        ].filter((v) => parseFloat(v) <= 100),
      )
    return ask(
      {
        ...data,
        reason:
          reason +
          '跟注的期望净收益为 (' +
          live +
          ' × ' +
          (pot + bet) +
          ' − ' +
          values +
          ' × ' +
          bet +
          ') ÷ ' +
          total +
          ' ≈ ' +
          chips(ev) +
          '，弃牌为 0 分。',
      },
      play,
      ['跟注', '弃牌', '两者等价'],
    )
  }
  const fraction = model.bluffWeight
  const scale = pick([2, 4, 6])
  const need = fraction * scale
  const values = model.valueWeight * scale
  const weak = need + pick([2, 4, 6, 8, 12])
  const base = {
    scene: '单挑 · 河牌',
    facts: riverFacts,
    context: '单一尺寸的极化模型。防守方只能跟注或弃牌，摊牌时赢所有诈唬，输给所有强牌。无抽水、无平局。',
  }
  if (variant === 0) {
    const target = percent(model.mdf)
    return {
      ...base,
      title: '最低防守频率',
      dial: '防守',
      options: dialValues,
      correct: Math.round(100 * model.mdf),
      question: '要让纯诈唬恰好保本，防守方应以多大频率跟注？',
      reason:
        '纯诈唬冒着损失 ' +
        chips(bet) +
        ' 的风险争夺 ' +
        chips(pot) +
        '。保本弃牌率为 ' +
        bet +
        ' ÷ ' +
        (pot + bet) +
        ' ≈ ' +
        percent(model.foldThreshold) +
        '。最低防守频率为 100% 减去这个比例，即 ' +
        target +
        '。',
      lesson:
        '这个比例针对整个防守范围。单手跟注的保本权益是 ' + percent(model.breakEven) + '，二者的分母不同。',
    }
  }
  const nudge =
    '为了让抓诈牌跟注和弃牌无差异，诈唬占所有下注的比例应为 ' +
    bet +
    ' ÷ ' +
    model.finalPot +
    ' ≈ ' +
    percent(model.breakEven) +
    '。价值牌与诈唬比为 ' +
    model.valueWeight +
    '∶' +
    fraction +
    '，因此 ' +
    values +
    ' 种价值组合需要 ' +
    need +
    ' 种等权诈唬。'
  if (variant === 1) {
    return ask(
      {
        ...base,
        title: '价值牌与诈唬',
        context: base.context + '下注方有 ' + values + ' 种等权价值组合，全部下注，可用的弱牌足够。',
        question: '配多少种等权诈唬，能让抓诈牌跟注和弃牌无差异？',
        reason: nudge,
        lesson: '诈唬在所有下注中的占比，与诈唬数除以价值组合数得到的比值不同。',
      },
      need + ' 种',
      [values, need + 1, need * 2, need - 1].map((n) => n + ' 种'),
    )
  }
  return {
    ...base,
    title: '弱牌的混合频率',
    dial: '下注',
    options: dialValues,
    correct: Math.round((100 * need) / weak),
    context:
      base.context +
      '下注方有 ' +
      values +
      ' 种强牌和 ' +
      weak +
      ' 种弱牌，均等权且不受阻断。强牌全下注，弱牌以相同频率下注，过牌直接摊牌。',
    question: '为使抓诈牌跟注和弃牌无差异，每种弱牌应以多大频率下注？',
    reason:
      nudge +
      '分到 ' +
      weak +
      ' 种弱牌上，每种下注 ' +
      need +
      ' ÷ ' +
      weak +
      ' ≈ ' +
      percent(need / weak) +
      '。',
    lesson: '要让弱牌本身也愿意混合，防守方需以 ' + percent(model.mdf) + ' 的频率跟注。',
  }
}

export function clearTraining(): Training {
  return { counts: topics.map(() => ({ seen: 0, hits: 0 })), missed: [] }
}
export function readTraining(raw: string | null): Training {
  const state = clearTraining()
  try {
    const t: Training = JSON.parse(raw || 'null')
    if (!t) return state
    if (Array.isArray(t.counts)) {
      for (const i of topics.keys()) {
        const c = t.counts[i]
        if (c && bounded(c.seen, Number.MAX_SAFE_INTEGER) && bounded(c.hits, c.seen + 1))
          state.counts[i] = { seen: c.seen, hits: c.hits }
      }
    }
    if (Array.isArray(t.missed)) state.missed = t.missed.filter(validKey).slice(-100)
    const r = t.round
    if (
      r &&
      (r.mode === 'retry' || r.mode === 'mixed' || bounded(r.mode, topics.length)) &&
      Array.isArray(r.items) &&
      r.items.length > 0 &&
      r.items.length <= 8 &&
      Array.isArray(r.choices) &&
      bounded(r.index, r.items.length + 1) &&
      r.choices.length >= r.index &&
      r.choices.length <= Math.min(r.index + 1, r.items.length) &&
      r.items.every(validKey) &&
      r.choices.every((n, i) => bounded(n, drill(r.items[i]).options.length))
    ) state.round = r
  } catch {
    // Keep any independently validated history if the round is unreadable.
  }
  return state
}

export function beginTraining(state: Training, mode: Mode, rng = Math.random): Training {
  let items: Key[] = []
  if (mode === 'retry') {
    if (!state.missed.length) return state
    items = state.missed.slice(0, 8)
  } else {
    const cases = new Set<string>()
    const selected = mode === 'mixed' ? topics.map((_, i) => i) : [mode]
    for (const topic of selected) {
      const start = Math.floor(rng() * variants[topic])
      for (let i = 0; i < (mode === 'mixed' ? 2 : 6); i++) {
        const variant = (i + start) % variants[topic]
        for (let attempt = 0; attempt < 20; attempt++) {
          const seed = (Math.floor(rng() * 2 ** 32) + attempt * 173 + i * 11) >>> 0
          const key = { topic, variant, seed }
          const q = drill(key)
          const visible = JSON.stringify([q.title, q.context, q.hero, q.board, q.facts])
          if (!cases.has(visible) || attempt === 19) {
            items.push(key)
            cases.add(visible)
            break
          }
        }
      }
    }
    items = shuffle(items, rng)
  }
  return { ...state, round: { mode, index: 0, items, choices: [] } }
}

export function chooseAnswer(t: Training, option: number): Training {
  const r = t.round
  if (!r || r.index !== r.choices.length || r.index >= r.items.length) return t
  const key = r.items[r.index]
  const q = drill(key)
  if (!bounded(option, q.options.length)) return t
  const correct = option === q.correct
  const counts = t.counts.map((c, i) =>
    i !== key.topic || r.mode === 'retry' ? c : { seen: c.seen + 1, hits: c.hits + Number(correct) },
  )
  const missed = t.missed.filter((k) => !equal(k, key))
  if (!correct) missed.push(key)
  return { counts, missed: missed.slice(-100), round: { ...r, choices: [...r.choices, option] } }
}
export function nextDrill(t: Training): Training {
  const r = t.round
  if (!r || r.choices.length !== r.index + 1) return t
  return { ...t, round: { ...r, index: r.index + 1 } }
}
