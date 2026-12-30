import { useState } from 'react'
import { Download, Layers3 } from 'lucide-react'
import { PlayingCard } from './CardUI'
import extension from './analysis18.json'
import { deepGames, extendedGames, graded, reference } from './evPractice'
import { cut, streets, type Exercise, type Match } from './evLogic'
import input from './analysis17.json'
import './depth17.css'

type Rate = { rate: number; mass: number; net: number }
type Mix = { mass: number; bins: number[]; extreme: number; mean: number }
type Profile = {
  n: number
  root: { ip: number; lower: number; upper: number; nash: number; gains: number[][] }
  lead: number[]
  barrels: Rate[]
  separate: Record<string, Rate>
  xr: Rate[]
  xrSize: Rate[]
  faced: number[]
  river: Mix[]
  triple: Mix[]
  riverSizing: { pot: number; amount: number; raiseAllowed: boolean; mix: Mix[] }[]
}
type Panel = {
  id: string
  depth: number
  combos: number[]
  pairs: number
  total: number
  paths: number
  sensitivity?: { adopted: boolean; discount: Profile[]; standard: Profile[] }
  ref: { checked: number; error: number }[]
  ts: Profile[]
  os: Profile[]
}
const { panels, control, reverse } = input as unknown as {
  panels: Panel[]
  control: Profile | null
  reverse: Profile | null
}
const pct = (n: number, d = 1) => (n * 100).toFixed(d) + '%'
const signed = (n: number, d = 2) => (n > 0 ? '+' : '') + n.toFixed(d)
const num = (n: number) => n.toLocaleString('en-US')
const first = (p: Profile) => 1 - p.lead[0]
const cbet = (p: Profile) => [first(p), ...p.barrels.map((x) => x.rate)]
const rows = ['翻牌持续下注', '转牌第二枪', '河牌第三枪']
const topic = ['连续下注', '过牌加注', '河牌极化']
const eng = (p: Panel, i: number) => p[i === 0 ? 'ts' : 'os'].at(-1)!
const names = ['TexasSolver', 'OpenSpiel']
function Switch({
  items,
  value,
  set,
  label,
}: {
  items: string[]
  value: number
  set: (i: number) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="seg16">
      {items.map((title, i) => (
        <button key={title} aria-pressed={value === i} onClick={() => set(i)}>
          {title}
        </button>
      ))}
    </div>
  )
}
function Compare({ data, labels, digits = 1 }: { data: number[][]; labels: string[]; digits?: number }) {
  return (
    <table className="rates17">
      <thead>
        <tr>
          <th>BB 的决策</th>
          <th>100 BB</th>
          <th>200 BB</th>
          <th>差值¹</th>
        </tr>
      </thead>
      <tbody>
        {labels.map((label, i) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {data.map((v, j) => (
              <td key={j}>
                <b>{pct(v[i], digits)}</b>
                <span className="bar17">
                  <i style={{ width: pct(v[i], 4) }} />
                </span>
              </td>
            ))}
            <td>{signed(100 * (data[1][i] - data[0][i]), digits)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function Poles({ p }: { p: Profile[] }) {
  const [scope, setScope] = useState(0)
  const mix = (x: Profile) => (scope === 0 ? x.river : scope === 1 ? x.triple : x.riverSizing[0].mix)
  return (
    <>
      <Switch label="河牌路径" value={scope} set={setScope} items={['全部首动', '连打两街', '小注起手']} />
      <p>
        {
          [
            '统计进入河牌且 BB 仍能下注的所有路径。',
            '限定 BB 翻牌下注、转牌再下注，两次都被 UTG 跟注。',
            '再限定翻牌下 ⅓ 池。转牌下注被跟后，河牌底池均为 87.5 BB。',
          ][scope]
        }
      </p>
      <div className="legend17">
        {['低 ≤25%', '中间', '高 ≥75%'].map((v, i) => (
          <span key={v}>
            <i className={'tone17-' + i} />
            {v}
          </span>
        ))}
      </div>
      {p.map((x, i) => (
        <div className="mix17" key={i}>
          <div className="between">
            <b>{panels[i].depth} BB</b>
            <small>下注中两端占 {pct(mix(x)[1].extreme)}</small>
          </div>
          {mix(x).map((a, j) => (
            <div className="pole17" key={j}>
              <b>{j ? '下注' : '过牌'}</b>
              <div>
                <div className="bands17" aria-hidden="true">
                  {a.bins.map((v, k) => (
                    <i key={k} className={'tone17-' + k} style={{ width: pct(v, 6) }} />
                  ))}
                </div>
                <small>{a.bins.map((v) => pct(v)).join('　/　')}</small>
              </div>
            </div>
          ))}
          {scope === 2 && (
            <small>
              下注 {x.riverSizing[0].amount / 4} BB（{pct(x.riverSizing[0].amount / x.riverSizing[0].pot)}{' '}
              池）· {x.riverSizing[0].raiseAllowed ? '对手可加注' : '已全下'}
            </small>
          )}
        </div>
      ))}
      <p>
        按行动前对实际到达对手范围的摊牌权益分档，平分计半。下注范围中间档变化{' '}
        {signed(100 * (mix(p[1])[1].bins[1] - mix(p[0])[1].bins[1]), 1)}{' '}
        个百分点。两端占比高表示这个口径下更极化，低权益占比不能直接当作诈唬率。
      </p>
    </>
  )
}
function Topics() {
  const [engine, select] = useState(0),
    [show, pick] = useState(0)
  const p = panels.map((x) => eng(x, engine))
  return (
    <>
      <Switch label="研究主题" items={topic} value={show} set={pick} />
      <Switch label="策略来源" items={names} value={engine} set={select} />
      {show === 0 ? (
        <>
          <Compare data={p.map(cbet)} labels={rows} />
          <small>
            ¹ 200 减 100，单位为百分点。第二枪只看翻牌下注被跟后的机会，第三枪要求前两次下注都被跟。
          </small>
          <p>
            从全部起手配对看，BB 三次都下注的概率从 {pct(p[0].barrels[1].net, 2)} 变为{' '}
            {pct(p[1].barrels[1].net, 2)}。这个数还取决于 UTG 是否跟注。
          </p>
          <details className="ev-info">
            <summary>从翻牌尺度追踪到河牌</summary>
            <Compare
              labels={[
                '翻牌下 ⅓ 池',
                '翻牌下 ⅔ 池',
                '小注后第二枪',
                '大注后第二枪',
                '小注起手第三枪',
                '大注起手第三枪',
              ]}
              data={p.map((v) => [
                ...v.lead.slice(1),
                ...['t10', 't20', 't1010', 't2010'].map((k) => v.separate[k].rate),
              ])}
            />
            <p>
              大注后可打第三枪的路径仅占开局的 {p.map((x) => pct(x.separate.t2010.mass, 3)).join('、')}
              。各自的分母很小，频率更容易波动。
            </p>
            <p>
              小注起手，连打两街被跟，河牌底池为 87.5 BB。100 BB 只剩 56.5 BB 可打，200 BB 仍有 156.5
              BB。后者下注满池后还可能面对加注。
            </p>
          </details>
        </>
      ) : show === 1 ? (
        <>
          <Compare data={p.map((x) => x.xr.map((y) => y.rate))} labels={streets.map((x) => x + '过牌加注')} />
          <small>
            ¹ 200 减 100，单位为百分点。分母限于 BB 过牌、UTG 下注且 BB 仍可加注的路径。面对全下时不计入分母。
          </small>
          <p>
            翻牌过牌后有机会加注的路径占开局的 {p.map((x) => pct(x.xr[0].mass)).join('、')}
            ，最终发生过牌加注的比例为 {p.map((x) => pct(x.xr[0].net, 2)).join('、')}。
          </p>
          <details className="ev-info">
            <summary>UTG 的下注尺度会改变分母</summary>
            <Compare
              labels={['对小注加注率', '对大注加注率', '河牌可加注占比']}
              data={p.map((x) => [...x.xrSize.map((v) => v.rate), x.xr[2].mass / x.faced[2]])}
            />
            <p>
              UTG 在翻牌过牌后下 ⅔ 池的路径占开局的 {p.map((x) => pct(x.xrSize[1].mass, 3)).join('、')}
              。最后一行在河牌过牌面对下注时计算，反映后手限制。
            </p>
          </details>
        </>
      ) : (
        <Poles p={p} />
      )}
    </>
  )
}
function Control({ control, reverse }: { control: Profile; reverse: Profile }) {
  const [which, pick] = useState(0)
  const [a, b] = panels.map((p) => eng(p, 0))
  const v = (p: Profile) => [...cbet(p), p.xr[0].rate, p.triple[1].extreme, p.root.ip / 4]
  const A = v(a),
    B = v(control),
    C = v(b),
    D = v(reverse)
  return (
    <details className="ev-info control17">
      <summary>分开看翻前范围与后手的影响</summary>
      <p>
        翻前范围和有效后手都随深度改变。加做两组 DCFR 对照，把 100 BB 与 200 BB
        的范围互换，再算同一牌面和尺度。前五行以百分点计。
      </p>
      <Switch label="拆分顺序" items={['两种顺序均值', '先换范围', '先加深后手']} value={which} set={pick} />
      <table>
        <thead>
          <tr>
            <th>指标</th>
            <th>换范围</th>
            <th>加深后手</th>
            <th>总变化</th>
          </tr>
        </thead>
        <tbody>
          {[...rows, '翻牌过牌加注', '第三枪两端', 'UTG EV · BB'].map((label, i) => {
            const prior = [(B[i] - A[i] + C[i] - D[i]) / 2, B[i] - A[i], C[i] - D[i]][which]
            return (
              <tr key={i}>
                <th scope="row">{label}</th>
                {[prior, C[i] - A[i] - prior, C[i] - A[i]].map((x, j) => (
                  <td key={j}>{i === 5 ? signed(x, 3) : signed(x * 100, 1)}</td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>
        按最佳回应边界，保持翻前范围不变，仅将初始深度从 100 加到 200 BB，UTG 翻牌博弈值的变化区间如下。EV
        从翻牌起算，不扣翻前投入。
      </p>
      <table>
        <thead>
          <tr>
            <th>固定范围</th>
            <th>下界 · BB</th>
            <th>上界 · BB</th>
          </tr>
        </thead>
        <tbody>
          {[
            [a, reverse],
            [control, b],
          ].map(([start, end], j) => (
            <tr key={j}>
              <th scope="row">{100 + 100 * j} BB</th>
              <td>{signed((end.root.lower - start.root.upper) / 4, 3)}</td>
              <td>{signed((end.root.upper - start.root.lower) / 4, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        两种顺序的差值反映范围与后手的交互。频率变化没有同样的误差界。两组对照全局误差为{' '}
        {pct(control.root.nash / 90, 4)} 和 {pct(reverse.root.nash / 90, 4)}，仅用于分析。
      </small>
    </details>
  )
}
function Conditional({ g, start }: { g: Match; start: Props['start'] }) {
  const list = graded.filter((e) => e.game === g)
  const river = g.board.length === 5
  const after = [g, g.alternate!].map((x) => Math.max(x.ts.at(-1)!.nash, x.os.at(-1)!.nash) / g.pot)
  return (
    <div className="restart17">
      <b>{river ? '两次下注被跟 · 9♥ 2♦' : '过牌加注被跟 · 9♥'}</b>
      <span>
        {river ? '翻牌 ⅓ 池、转牌 ⅔ 池均被跟注。' : 'BB 过牌，UTG 下注 7.5 BB，BB 加至 30 BB，UTG 跟注。'}
      </span>
      <details className="ev-info">
        <summary>起点与局部误差</summary>
        <table>
          <thead>
            <tr>
              <th>起始范围</th>
              <th>到达路径</th>
              <th>原策略</th>
              <th>重算后</th>
            </tr>
          </thead>
          <tbody>
            {g.before!.map((v, i) => (
              <tr key={i}>
                <th scope="row">{i ? 'OS' : 'TS'}</th>
                <td>{pct((i ? g.alternate! : g).parentReach!, 5)}</td>
                <td>{pct(v.nash / g.pot, 4)}</td>
                <td>{pct(after[i], 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <small>
          误差按当前起始池归一化。每行采用一个引擎给出的到达范围，重算后取两种算法中较大的误差。两套起点联合分布的总变差为{' '}
          {pct(g.jointTV!, 2)}。
        </small>
        <p>
          本街共检查 {num(g.reviewed!.total)} 个决策，第一套范围通过 {num(g.reviewed!.nominal!)}{' '}
          个，换范围后仍通过 {num(g.reviewed!.passed)} 个。只从原树双方到达率都不足 0.001% 的手牌中选题。
        </p>
      </details>
      <button className="secondary" disabled={!list.length} onClick={() => start(g.title, list)}>
        练条件{river ? '河牌' : '转牌'} · {list.length} 题
      </button>
    </div>
  )
}
type Props = {
  start: (title: string, src: Exercise[]) => void
  inspect: (key: string) => void
  path: string
  pick: (id: string) => void
}
export function Depth17({ start, inspect, path, pick }: Props) {
  const active = [...deepGames, ...extendedGames]
  const i = active.find((g) => g.id === path)?.depth === 200 ? 1 : 0
  const current = i === 1 && path !== 'D200'
  const panel = current ? (extension as unknown as Panel) : panels[i]
  const g = active.find((x) => x.id === panel.id)
  if (!g) return null
  const local = deepGames.filter((x) => x.depth === panel.depth && x.mode === 'resolve')
  const ready = graded.filter((e) => e.game === g)
  const resolved = graded.filter((e) => local.includes(e.game))
  const obs = reference.filter((e) => e.game.depth === g.depth)
  const t = eng(panel, 0),
    o = eng(panel, 1)
  const ok = Math.max(t.root.nash, o.root.nash) / g.pot <= cut.gap
  return (
    <section className="card stack depth17">
      <div className="between">
        <h3>
          <Layers3 size={19} />
          深筹码三街训练
        </h3>
        <small>{current ? '1.8' : '1.7'}</small>
      </div>
      <div className="board17">
        <div>
          {g.board.map((c) => (
            <PlayingCard key={c} card={c} />
          ))}
        </div>
        <div>
          <b>UTG 对 BB · 3-bet 池</b>
          <small>2.5 → 11 BB · UTG 跟注</small>
        </div>
      </div>
      <Switch label="训练深度" items={['100 BB', '200 BB']} value={i} set={(j) => pick(j ? extension.id : panels[0].id)} />
      <div className="evline16">
        <span>
          翻牌 SPR<b>{(g.stack / g.pot).toFixed(2)}</b>
        </span>
        <span>
          合法配对<b>{num(g.pairs)}</b>
        </span>
        <span>
          本深度计分题<b>{ready.length + resolved.length}</b>
        </span>
      </div>
      {!ok && (
        <div className="warning17">
          <b>1.7 主树仅供观察</b>
          <span>
            全局误差为 TS {pct(t.root.nash / 90, 4)}、OS {pct(o.root.nash / 90, 4)}。两份解都须低于或等于 0.1%
            才能从主树计分。可练习已单独复核的条件题。
          </span>
        </div>
      )}
      {ready.length > 0 ? (
        <div className="ev-pair">
          {streets.slice(0, 2).map((label, k) => {
            const list = ready.filter((e) => e.spot.board.length === 3 + k)
            return (
              <button
                className={k ? 'secondary' : 'primary'}
                key={k}
                disabled={!list.length}
                onClick={() => start(panel.depth + ' BB · ' + label, list)}
              >
                练{label} · {list.length} 题
              </button>
            )
          })}
        </div>
      ) : (
        <div className="ev-pair">
          {local.map((entry, k) => {
            const list = resolved.filter((e) => e.game === entry)
            return (
              <button
                className={k ? 'secondary' : 'primary'}
                key={entry.id}
                disabled={!list.length}
                onClick={() => start(entry.title, list)}
              >
                条件{entry.board.length === 4 ? '转牌' : '河牌'}练习 · {list.length} 题
              </button>
            )
          })}
        </div>
      )}
      <button className="link" onClick={() => inspect(g.scenario!)}>
        查看 {panel.depth} BB 翻前范围和权重
      </button>
      <div className="separator17" />
      <b>100 → 200 BB，哪些决策变了？</b>
      <small>以下图表和对照报告使用 1.7 的原始策略。200 BB 计分题采用 1.8 延长解，条件题仍沿用原来的独立重算。</small>
      <Topics />
      {control && reverse && <Control control={control} reverse={reverse} />}
      <a className="link" href="./Pocket-Depth-1.7.html" target="_blank" rel="noopener">
        查看深度对照报告与误差分析
      </a>
      <details className="ev-info verify17">
        <summary>
          {current ? '1.8' : '1.7'} · {panel.depth} BB · 三街求解{ok ? '通过全局门槛' : '仅供观察'}
        </summary>
        <p>
          完整教学范围 {panel.combos.join(' × ')}，共 {panel.paths} 个公开决策节点，{num(panel.total)}{' '}
          个具体信息集。每个合法配对枚举 1,980 种有序发牌。翻牌首注 ⅓、⅔ 池，转牌 ⅔
          池，河牌满池，按后手封顶。每街最多四次主动下注或加注。
        </p>
        <table>
          <thead>
            <tr>
              <th>实现</th>
              <th>轮次</th>
              <th>UTG EV</th>
              <th>全局误差</th>
            </tr>
          </thead>
          <tbody>
            {[t, o].map((p, j) => (
              <tr key={j}>
                <th scope="row">{j ? 'OS' : 'TS'}</th>
                <td>{p.n}</td>
                <td>{(p.root.ip / 4).toFixed(4)} BB</td>
                <td>{pct(p.root.nash / 90, 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          两份解都需满足双方最佳回应增益之和不超过起始池的
          0.1%。再逐手比较两引擎各三期的到达率、频率、EV、损失和容差判断，末轮对手后验总变差上限为 10%。
        </p>
        <p>
          全树用 TexasSolver DCFR 与 OpenSpiel CFR+ 的加速实现。原生 OpenSpiel
          在固定续局后核对翻牌行动收益。小树长程策略有分歧，不能据此保证任意手牌的频率准确。
        </p>
        <p>
          每份策略核对 {num(panel.ref[0].checked)} 个翻牌行动 EV，原生复核的最大绝对差为{' '}
          {Math.max(...panel.ref.map((v) => v.error)).toExponential(2)} 筹码。这是同一策略的计算误差。
        </p>
        {panel.sensitivity && (
          <>
            <b>改变 CFR+ 的早期平均权重</b>
            <p>
              第 1 至 400 轮的权重保留 5%，此后保持原线性权重。原平均全局误差{' '}
              {pct(panel.sensitivity.standard.at(-1)!.root.nash / 90, 4)}，调整后为{' '}
              {pct(panel.sensitivity.discount.at(-1)!.root.nash / 90, 4)}。
              {panel.sensitivity.adopted
                ? '主树采用调整后策略，原平均额外检查局部稳定性。条件重算沿用原平均到达范围。'
                : '主树保留原平均，调整结果仅供比较。'}
            </p>
          </>
        )}
        <b>两份不同策略的逐街差异</b>
        <table>
          <thead>
            <tr>
              <th>街次</th>
              <th>频率 TV</th>
              <th>行动 EV 差</th>
              <th>节点 EV 差</th>
            </tr>
          </thead>
          <tbody>
            {streets.map((label, j) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{pct(g.metrics[0].tv[j], 2)}</td>
                <td>{(g.metrics[0].absQ[j] / 4).toFixed(4)}</td>
                <td>{(g.metrics[0].absV[j] / 4).toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <small>
          按两份策略到达率中较小者加权，EV 列为平均绝对差（BB），行动 EV
          还按平均行动频率加权。低到达率节点对均值影响很小。
        </small>
        <b>全局误差主要来自哪一街？</b>
        <table>
          <thead>
            <tr>
              <th>实现</th>
              {streets.map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[t, o].map((x, k) => (
              <tr key={k}>
                <th scope="row">{k ? 'OS' : 'TS'}</th>
                {streets.map((label, j) => (
                  <td key={label}>{pct((x.root.gains[0][j] + x.root.gains[1][j]) / 90, 4)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <small>
          按原策略到达权重，把此后采用最佳回应时的单步改进量分到各街。每行相加得到全局误差，分母始终为翻牌底池。
        </small>
        <a className="link" download href="./Pocket-Solver-1.7.zip">
          <Download size={16} />
          1.7 复算代码与逐街数据
        </a>
      </details>
      <details className="ev-info local17">
        <summary>低到达率重算 · {panel.depth} BB</summary>
        <p>
          分别从 1.7 的两套三街策略提取起始范围。在相同公牌和行动历史下重新求解，对两套范围都通过判据的决策才计分。结果仅适用于本条件题，原树不改写。
        </p>
        {local.map((x) => (
          <Conditional key={x.id} g={x} start={start} />
        ))}
      </details>
      {!!obs.length && (
        <button className="link" onClick={() => start(panel.depth + ' BB · 观察', obs)}>
          看未通过的决策 · {obs.length} 题，不计分
        </button>
      )}
    </section>
  )
}
