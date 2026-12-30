import { actionName } from './tree'
import { type reviewNode } from './treeReview'

type Review = ReturnType<typeof reviewNode>
export const chips = (x: number) =>
  Math.abs(x) > 0 && Math.abs(x) < 0.00005
    ? x < 0
      ? '>−0.0001'
      : '<0.0001'
    : Number(x.toFixed(4)).toString()
const reach = (p: number) =>
  p === 0 ? '0%' : p < 1e-7 ? '<0.00001%' : Number((100 * p).toPrecision(4)) + '%'

export function TreeDiagnostics({
  review: r,
  actions,
  pot,
  hide,
}: {
  review: Review
  actions: string[]
  pot: number
  hide: boolean
}) {
  const { label, rows, issues, diff, value } = r
  const { hand } = rows.at(-1)!
  return (
    <div className="lab-diagnosis">
      <div className="between">
        <b className={issues.length ? 'lab-caution' : 'lab-check'}>{label} · 仅供参考</b>
        <span>组合到达率 {reach(hand.reach)}</span>
      </div>
      <p>{issues.length ? issues.join('。') + '。' : '本机检查通过。'}未对本节点独立交叉校验，不计分。</p>
      {!hide && (
        <>
          {value !== null && (
            <div className="between">
              <span>
                混合 EV <b>{chips(value)}</b>
              </span>
              <span>近似等价容差 {chips(r.tolerance)} 筹码</span>
            </div>
          )}
          <details>
            <summary>查看收敛检查 · {rows.length} 个检查点</summary>
            <div className="lab-audit-table">
              <table>
                <thead>
                  <tr>
                    <th>轮数</th>
                    <th>全局误差</th>
                    {actions.map((a) => (
                      <th key={a}>{actionName(a)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ step, gapPct, hand }) => (
                    <tr key={step}>
                      <td>{step}</td>
                      <td>{gapPct.toFixed(4)}%</td>
                      {actions.map((a, i) => (
                        <td key={a}>
                          {hand.ev ? (
                            <>
                              {(100 * hand.freq[i]).toFixed(2)}%<br />
                              {chips(hand.ev[i])}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              各行动上行为频率，下行为
              EV（筹码）。全局误差为双方分别改用最佳回应的增益之和（NashConv）除以起始底池。
            </p>
            {diff && (
              <p>
                最后两次检查，频率总变差为 {(100 * diff.tv).toFixed(3)} 个百分点，行动 EV 最大变化为{' '}
                {chips(diff.dq)} 筹码，占当前底池的 {((100 * diff.dq) / pot).toFixed(3)}%。
              </p>
            )}
            <p>
              试算稳定要求全局误差 ≤ 0.10%，最后两次检查的频率总变差 ≤ 3 个百分点，行动 EV 最大变化 ≤
              当前底池的 1%，两次本组合到达率均 ≥ 0.001%。阈值仅用于筛查。
            </p>
            <p>
              到达率计入底牌、发牌及双方行动。给定手牌与当前公共牌后，这条行动路径的条件到达率为{' '}
              {reach(hand.pathReach)}。
            </p>
          </details>
        </>
      )}
    </div>
  )
}
export function ActionFeedback({
  review: r,
  actions,
  choice,
}: {
  review: Review
  actions: string[]
  choice: number
}) {
  const hand = r.rows.at(-1)!.hand
  if (!hand.ev || !r.losses) return <p role="status">该节点缺少可用收益，不评价行动。</p>
  const loss = r.losses[choice]
  const tied = actions.filter((_, i) => r.losses![i] <= r.tolerance).map(actionName)
  return (
    <div className="lab-feedback" role="status">
      <b>
        你选择了{actionName(actions[choice])} · EV {chips(hand.ev[choice])}
      </b>
      <p>相对最高行动 EV 的损失为 {chips(loss)} 筹码。</p>
      {r.issues.length ? (
        <p>证据不足，只展示当前策略下的收益差，不判对错。</p>
      ) : (
        <p>
          在当前试算中，{tied.join('、')}与最高 EV 的差距不超过当前底池的 0.5%。此处仅作比较，不计入成绩。
        </p>
      )}
    </div>
  )
}
