import { trace, type Tree } from './tree'
import { cut, tol } from './evLogic'

// All limits are study cutoffs, not bounds on single-node solver error.
const labCutoffs = { gapPct: cut.gap * 100, drift: cut.tv, qPot: cut.q, reach: cut.reach, lossPot: cut.free }
type Decision = ReturnType<typeof trace>['hands'][number]
type Observation = { step: number; gapPct: number; hand: Decision }
export function diagnoseNode(rows: Observation[], pot: number) {
  const now = rows.at(-1)!
  const prev = rows.at(-2)
  const {
    hand: { ev, freq, reach },
  } = now
  const defined = (p: Observation) =>
    p.hand.ev &&
    p.hand.ev.length === freq.length &&
    p.hand.ev.every(Number.isFinite) &&
    p.hand.freq.length === freq.length &&
    p.hand.freq.every(Number.isFinite) &&
    Number.isFinite(p.gapPct) &&
    Number.isFinite(p.hand.reach)
  const diff =
    prev && defined(prev) && defined(now) && ev && prev.hand.ev
      ? {
          tv: freq.reduce((s, p, i) => s + Math.abs(p - prev.hand.freq[i]), 0) / 2,
          dq: Math.max(...ev.map((v, j) => Math.abs(v - prev.hand.ev![j]))),
        }
      : null
  const issues: string[] = []
  if (!(reach > 0)) issues.push('当前组合在此路径不可达')
  else if (reach < labCutoffs.reach - tol) issues.push('本组合的到达率低于 0.001%')
  if (!defined(now)) issues.push('缺少可复核的行动收益')
  if (now.gapPct > labCutoffs.gapPct + tol * 100) issues.push('全局误差超过 0.10%')
  if (!prev) issues.push('只有一次策略快照，无法检查迭代变化')
  else if (!diff || prev.hand.reach < labCutoffs.reach - tol)
    issues.push('上一检查点缺少足够的到达或收益数据')
  else {
    if (diff.tv > labCutoffs.drift + tol) issues.push('频率总变差超过 3 个百分点')
    if (diff.dq > (labCutoffs.qPot + tol) * pot) issues.push('行动 EV 变化超过当前底池的 1%')
  }
  const losses = ev && defined(now) && reach > 0 ? ev.map((v) => Math.max(...ev) - v) : null
  const label = !(reach > 0)
    ? '不可达'
    : reach < labCutoffs.reach - tol
      ? '到达率低'
      : !losses
        ? '缺少收益'
        : now.gapPct > labCutoffs.gapPct + tol * 100
          ? '误差偏高'
          : !prev
            ? '单次快照'
            : issues.length
              ? '仍有波动'
              : '试算稳定'
  return {
    label,
    issues,
    diff,
    losses,
    tolerance: labCutoffs.lossPot * pot,
    value: losses ? ev!.reduce((s, v, i) => s + freq[i] * v, 0) : null,
  }
}
export function reviewNode(tree: Tree, path: string[], hand: Decision, pot: number) {
  const rows: Observation[] = (tree.checkpoints ?? []).map(({ step, nodes, reportedGap }) => {
    const point = trace({ request: tree.request, nodes, reportedGap }, path)
    return { step, gapPct: reportedGap, hand: point.hands.find((x) => x.h === hand.h)! }
  })
  rows.push({ step: tree.request.steps, gapPct: tree.reportedGap, hand })
  return { ...diagnoseNode(rows, pot), rows }
}
