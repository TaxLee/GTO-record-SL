import { academyCases, units } from './academyCases'
import { academyQuestions, type AcademyState } from './academyEngine'
import { topics, type Training } from './trainerEngine'
import { actionTitles, decisionOptions, decisions, replayFrames, streetTitles, visibleBoard } from './replay'
import { parseCards } from './cards'
import { handoff } from './solver'
import type { Hand, Rule } from './model'

// Chinese character n-grams and English tokens. The nearest case is a
// retrieval result. No observed hand or text ever enters the corpus.
const examples: Record<string, string> = {
  mix: '范围 权益 equity 组合数 移除组合 加权 对手范围怎么算',
  outs: '干净补牌 听牌 几张补牌 同花听牌 脏补牌 outs',
  backdoor: '后门听花 后门同花 连续概率 两张',
  symmetry: '同构 花色互换 换花色 信息集',
  check: '过牌 免费牌 位置 权益实现 eqr',
  simplify: '简化策略 多种尺度 小注大注 单尺度',
  raise: '过牌加注 加注到 加注金额 跟注赔率 底池赔率 最小加注 check raise',
  geometry: '下注几何 几何下注 后手规划 多街打光筹码',
  posterior: '贝叶斯 条件概率 更新范围 下注范围 过牌范围',
  straight: '听顺 两头顺 顺子 花色',
  probe: '延迟持续下注 第二枪 探测下注 probe cbet',
  cap: '封顶 后手 有效筹码 SPR 上限',
  polar: '抓诈 保本权益 诈唬比例 最低防守频率 MDF 半池 诈唬频率',
  block: '阻断牌 阻挡牌 blocker 抓诈候选 阻断诈唬',
  thin: '价值下注 薄价值 过牌 EV 期望收益',
  audit: 'GTO 求解器 TexasSolver OpenSpiel NashConv 可剥削度 均衡误差 收敛',
}
function words(text: string) {
  const a = text.toLowerCase().match(/[a-z]+|[\u4e00-\u9fff]+/g) ?? []
  return new Set(
    a.flatMap((s) =>
      /[a-z]/.test(s)
        ? [s]
        : [2, 3].flatMap((k) =>
            Array.from({ length: Math.max(0, s.length - k + 1) }, (_, i) => s.slice(i, i + k)),
          ),
    ),
  )
}
const docs = academyCases.map((c) => ({
  item: c,
  title: words([examples[c.id], c.title, c.focus].join(' ')),
  text: words(c.principle + ' ' + c.steps.map((s) => s.question + ' ' + s.why).join(' ')),
}))
export function matchTopic(query: string) {
  const terms = [...words(query)]
  const weights = terms.map((x) =>
    Math.log((docs.length + 1) / (1 + docs.filter((d) => d.title.has(x) || d.text.has(x)).length)),
  )
  const hits = docs
    .map((d) => ({
      item: d.item,
      score: terms.reduce((a, x, i) => a + weights[i] * (d.title.has(x) ? 4 : d.text.has(x) ? 1 : 0), 0),
    }))
    .sort((a, b) => b.score - a.score)
  return hits
    .filter((x) => x.score > 2.2)
    .slice(0, 3)
    .map((x) => x.item)
}
export function studyPlan(state: AcademyState, training: Training) {
  const missed = academyQuestions.filter((q) => state.answers[q.id]?.correct === false)
  const levels = units.map((u, i) => {
    const questions = academyQuestions.filter((q) => q.item.unit === i)
    const a = questions.flatMap((q) => (state.answers[q.id] ? [state.answers[q.id]] : []))
    const hits = a.reduce((s, v) => s + v.hits, 0),
      seen = a.reduce((s, v) => s + v.seen, 0)
    // Posterior predictive error probability, Beta(1,1) prior. Used only
    // for ordering review material, never interpreted as performance in play.
    return {
      name: u.name,
      unit: i,
      count: questions.length,
      done: a.length,
      seen,
      hits,
      mastered: a.filter((v) => v.correct).length,
      priority: (seen - hits + 1) / (seen + 2),
    }
  })
  const retry = missed.slice().sort((a, b) => levels[b.item.unit].priority - levels[a.item.unit].priority)
  const next =
    retry[0] ??
    academyQuestions.find((q) => !state.answers[q.id]) ??
    academyQuestions.slice().sort((a, b) => levels[b.item.unit].priority - levels[a.item.unit].priority)[0]
  const practice = training.counts
    .map((c, i) => ({ ...c, title: topics[i].title, priority: (c.seen - c.hits + 1) / (c.seen + 2) }))
    .filter((c) => c.seen > 0)
    .sort((a, b) => b.priority - a.priority)
  return { levels, retry, next, practice, total: levels.reduce((s, v) => s + v.done, 0) }
}
export function reviewDecisions(h: Hand, rule: Rule) {
  const board = parseCards(h.board) ?? [],
    frames = replayFrames(h, board.length, rule)
  const anon = handoff(h, rule)
  return decisions(frames).map((step, i) => {
    const before = frames[step - 1],
      action = frames[step].action!,
      seat = action.seat
    const { call, due, price } = decisionOptions(before, seat, h.timeline?.stacks[seat] ?? null, rule)
    const who = '座位 ' + (seat + 1),
      street = streetTitles[action.street],
      card = anon.seats[seat].cards.join(' ')
    const publicCards = visibleBoard(before, board).join(' '),
      pot = before.knownHistory ? String(before.pot) : '未核实'
    const caption =
      street + ' · ' + who + ' · ' + actionTitles[action.kind] + (action.amount ? ' ' + action.amount : '')
    const intro = '行动前底池 ' + pot + '。' + (due > 0 ? '跟注需再投入 ' + call + '。' : '此时无需补跟。')
    const focus = price
      ? '若跟注后直接摊牌，争夺 ' +
        price.contested +
        '，保本权益约 ' +
        (100 * price.threshold).toFixed(2) +
        '%。列出对方的价值组合和诈唬组合，再与这个阈值比较。'
      : due > 0
        ? '先核对剩余玩家和有效后手。若后面还有人行动或仍有后续下注，单靠底池赔率无法比较整条线的收益。'
        : action.street === 3
          ? '如果下注，哪些更弱的牌能跟？再找出更强但可能弃牌的组合，与过牌摊牌比较。'
          : '写出对手会用什么范围继续，再各选一张有利和不利的后续公共牌，说明你的计划如何变化。'
    const past = frames
      .slice(0, step)
      .flatMap((f) =>
        f.action
          ? [
              streetTitles[f.street] +
                ' 座位' +
                (f.action.seat + 1) +
                ' ' +
                actionTitles[f.action.kind] +
                ' ' +
                f.action.amount,
            ]
          : [],
      )
    const prompt = [
      caption,
      '当时公共牌 ' + (publicCards || '无') + '，行动者底牌 ' + (card || '未知') + '。',
      intro,
      '起始筹码按座位 ' +
        anon.seats.map((s) => s.stack ?? '未知').join('、') +
        '，单手上限 ' +
        (anon.cap === 0 ? '无' : (anon.cap ?? '未知')) +
        '。',
      '此前行动（按新增投入） ' + past.join('，'),
    ].join('\n')
    const modelContext = JSON.stringify({
      street: ['preflop', 'flop', 'turn', 'river'][action.street],
      unit: 'chips',
      actor: seat + 1,
      seats: anon.seats.map((s) => ({ position: s.position, stack: s.stack })),
      cap: anon.cap,
      visibleBoard: publicCards,
      hole: card,
      potBefore: before.knownHistory ? before.pot : null,
      callCost: before.knownHistory ? call : null,
      breakEvenEquityIfClosing: price?.threshold,
      history: frames
        .slice(0, step)
        .flatMap((f) => (f.action ? [{ ...f.action, seat: f.action.seat + 1 }] : [])),
      observed: action.kind,
      additionalChips: action.amount,
    })
    return {
      i,
      modelContext,
      caption,
      card,
      publicCards,
      intro,
      focus,
      prompt,
      topic: price ? 'polar-1' : due ? 'raise-1' : action.street === 3 ? 'thin-1' : 'posterior-1',
    }
  })
}
