import { scrollPageTop } from './viewport'
import { Depth17 } from './Depth17'
import { Full16 } from './Full16'
import { parseScenario, geometry, comboWeight } from './preflop15.ts'
import { useMemo, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Layers3,
  Scale,
  Eye,
  ListFilter,
  Play,
  Download,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { PlayingCard } from './CardUI'
import { signs } from './cards'
import { evaluate7 } from './equity'
import {
  audit,
  canGrade,
  cut,
  tol,
  levels,
  loss,
  score,
  situation,
  street,
  streets,
  two,
  seatLabel,
  type Exercise,
  type Match,
} from './evLogic'
import {
  graded,
  latest,
  retired,
  games,
  bank,
  reference,
  summarize,
  planned,
  recommend,
  nextSet,
  answer,
  advanceEv,
  type Progress,
} from './evPractice'
import { evProgress } from './evProgress'
import { useStudyProgress } from './studyProgress'
import { download } from './storage'
import './decision.css'
const f = (n: number, d = 2) =>
  Math.abs(n) < 0.5 / 10 ** d ? (n ? '≈0' : '0') : n.toFixed(d).replace('-', '−')
const pct = (n: number, d = 2) =>
  n > 0 && n * 100 < 0.5 / 10 ** d ? '<' + (10 ** -d).toFixed(d) + '%' : f(n * 100, d) + '%'
const symbols = (cards: string[]) => cards.map((c) => c[0] + signs[c[1] as keyof typeof signs]).join(' ')
const hand = (h: string) => symbols(two(h))
const model = (g: Match) => (g.tsEngine === 'dcfr' ? 'DCFR · 二次加权' : 'CFR+ · 线性加权')
const tags: Record<string, string> = {
  anchor: '原例 · 收敛反例',
  flopQ: 'Q 高两同花',
  turnK: 'K 高转牌',
  riverA: 'A 高干燥面',
  riverJ: '同花河牌',
}
for (const game of games) if (game.mode) tags[game.id] = game.title
tags.D200 = '200 BB · 旧主树观察（1.7）'
function pathText(g: Match) {
  if (!g.scenario) return ''
  const sc = parseScenario(g.scenario),
    geo = geometry(sc)
  return (
    sc.opener +
    ' 开至 ' +
    geo.open +
    ' BB · ' +
    sc.defender +
    (sc.line === 'srp' ? ' 跟注' : ' 再加到 ' + geo.three + ' BB · ' + sc.opener + ' 跟注')
  )
}
function Scope({ g }: { g: Match }) {
  if (!g.mode) return null
  if (g.mode === 'resolve')
    return (
      <div className="study-scope conditional">
        <b>
          {g.depth} BB · 条件{g.board.length === 4 ? '转牌' : '河牌'} · UTG 对 BB
        </b>
        <span>UTG 开至 2.5 BB，BB 再加到 11 BB，UTG 跟注。1 BB = 4 筹码。</span>
        <span>
          {g.board.length === 4
            ? '翻牌 BB 过牌，UTG 下 30，BB 加到 120，UTG 跟注。转牌 9♥。'
            : '翻牌 BB 下 30，UTG 跟注。转牌 9♥，BB 下 100，UTG 跟注。河牌 2♦。'}
        </span>
        <span>
          本题起始池 {g.pot}，双方后手各 {g.stack}。两套三街策略到达本路径的概率为 {pct(g.parentReach!, 5)} 和{' '}
          {pct(g.alternate!.parentReach, 5)}。按条件范围重新计分。
        </span>
      </div>
    )
  if (g.mode === 'conditional')
    return (
      <div className="study-scope conditional">
        <b>条件河牌 · UTG 对 BB · 40 BB</b>
        <span>翻牌 BB 下 30，UTG 跟注。转牌 9♠ 双方过牌，河牌 7♥。</span>
        <span>
          1 BB = 4 筹码 · 起始池 150，后手 86。原树到达此公共路径的概率为 {pct(g.parentReach!, 5)}
          。此处从河牌重新计分。
        </span>
      </div>
    )
  if (g.mode === 'full' || g.mode === 'depth')
    return (
      <div className="study-scope full">
        <b>{g.depth ? g.depth + ' BB · ' : ''}完整位置范围 · 三街下注</b>
        <span>{pathText(g)}</span>
        <span>
          1 BB = 4 筹码 · 翻牌 SPR {f(g.stack / g.pot)}。翻牌 ⅓ 或 ⅔ 池，转牌 ⅔
          池，河牌满池。下注和加注受后手限制。
        </span>
      </div>
    )
  return (
    <div className={'study-scope ' + g.mode}>
      <b>
        {g.mode === 'closed'
          ? '完整位置范围 · 仅翻牌下注'
          : g.mode === 'sample'
            ? '指定组合 · 三街下注'
            : '等权对照 · 三街下注'}
      </b>
      {g.scenario && <span>{pathText(g)}</span>}
      <span>
        {g.scenario ? '1 BB = 4 筹码 · ' : ''}翻牌 SPR {f(g.stack / g.pot)}
        {g.mode === 'closed'
          ? ' · 翻牌结束后直接发完转牌和河牌，双方不再下注。'
          : g.mode === 'sample'
            ? ' · 双方各取 5 组具体底牌。'
            : ' · 双方各 6 组具体底牌。'}
      </span>
    </div>
  )
}
function Weight({ ex }: { ex: Exercise }) {
  const { game: g, spot: s } = ex
  if (!g.scenario) return null
  const sc = parseScenario(g.scenario)
  const w = comboWeight(sc, s.seat, s.hand)
  const own = s.seat === 'IP' ? g.ip : g.oop
  const ww = (s.seat === 'IP' ? g.wip : g.woop)!
  return (
    <p>
      你的 {hand(s.hand)} 在翻前沿这条行动路径的权重为 <b>{pct(w)}</b>。在本方 {own.length}{' '}
      种可用组合中，按本方权重归一化后占 {pct(w / ww.reduce((a, b) => a + b, 0), 3)}
      。对手阻断和翻后行动会继续改变条件分布。
    </p>
  )
}
function History({ ex }: { ex: Exercise }) {
  return (
    <div className="ev-path">
      {situation(ex).lines.map((l) => (
        <div key={l.street}>
          <b>{l.street}</b>
          <span>{l.actions.join('  ·  ') || seatLabel('OOP', ex.game) + ' 先行动'}</span>
        </div>
      ))}
    </div>
  )
}
function RangeList({ ex, show, inspect }: { ex: Exercise; show: boolean; inspect?: (key: string) => void }) {
  const g = ex.game,
    s = ex.spot
  return (
    <details className="ev-info">
      <summary>
        {show ? '起始范围与对手后验' : '查看双方起始范围'} · {g.ip.length} × {g.oop.length}
      </summary>
      <p>{g.context}</p>
      <p>
        原底池 {g.pot}，后手 {g.stack}。从 {g.pairs} 个合法配对开始。
        {g.scenario
          ? '每个配对按双方翻前路径权重的乘积归一化。'
          : g.mode === 'conditional' || g.mode === 'resolve'
            ? '以到达本街的双方权重相乘，排除冲突后归一化。下方各方权重按各自最大组合缩放。'
            : '配对等权。'}
        划线组合被已知牌排除。范围采用教学假设，未拟合实际玩家。
      </p>
      <Weight ex={ex} />
      {g.scenario && inspect && (
        <button className="link" onClick={() => inspect(g.scenario!)}>
          {g.mode === 'sample' ? '查看完整先验 · 本题仅选其中各 5 手' : '查看本题翻前范围矩阵'}
        </button>
      )}
      {(['ip', 'oop'] as const).map((pos) => {
        const own = s.seat.toLowerCase() === pos
        const dead = [...s.board, ...(own ? [] : two(s.hand))]
        return (
          <details key={pos} open={g[pos].length <= 16}>
            <summary>
              {seatLabel(pos === 'ip' ? 'IP' : 'OOP', g)}
              {pos === 'ip' ? ' · 后位' : ' · 前位'} {own ? '（你）' : ''} · {g[pos].length} 组
            </summary>
            <div className="ev-combos">
              {g[pos].map((h, idx) => (
                <span
                  key={h}
                  className={
                    two(h).some((c) => dead.includes(c)) ? 'dead' : own && h === s.hand ? 'mine' : ''
                  }
                >
                  {hand(h)}
                  {(g.scenario || g.mode === 'conditional' || g.mode === 'resolve') &&
                    ' · ' + pct((pos === 'ip' ? g.wip : g.woop)![idx])}
                </span>
              ))}
            </div>
          </details>
        )
      })}
      {show && s.post && (
        <>
          <b>对手在此处的手牌分布</b>
          <p>按 TexasSolver 末轮策略和已发生的动作更新，列出概率最高的 6 手。</p>
          {s.post
            .map((w, i) => ({ w, h: (s.seat === 'IP' ? g.oop : g.ip)[i] }))
            .filter((v) => v.w > 0)
            .sort((a, b) => b.w - a.w)
            .slice(0, 6)
            .map(({ w, h }) => (
              <div className="ev-bar" key={h}>
                <b>{hand(h)}</b>
                <i>
                  <span style={{ width: w * 100 + '%' }} />
                </i>
                <span>{pct(w)}</span>
              </div>
            ))}
        </>
      )}
    </details>
  )
}
function Flash({ ex }: { ex: Exercise }) {
  const { spot: s, game: g } = ex
  const scene = situation(ex)
  return (
    <div className="ev-felt">
      <div className="ev-flags">
        <span>{seatLabel(s.seat === 'IP' ? 'OOP' : 'IP', g)} · 对手</span>
        <strong>后手 {scene.other}</strong>
      </div>
      <div className="ev-board">
        {s.board.map((c) => (
          <PlayingCard card={c} key={c} />
        ))}
        {Array.from({ length: 5 - s.board.length }, (_, i) => (
          <span key={i} className="ev-slot" aria-hidden="true" />
        ))}
      </div>
      <div className="ev-pot">
        <span>
          当前底池 <b>{s.pot}</b>
        </span>
        {scene.due > 0 && (
          <span>
            需跟注 <b>{scene.due}</b>
          </span>
        )}
      </div>
      <div className="ev-bottom">
        <div>
          <b>你在 {seatLabel(s.seat, g)}</b>
          <small>{s.seat === 'IP' ? '后位 IP' : '前位 OOP'}</small>
        </div>
        <div className="ev-cards">
          {two(s.hand).map((c) => (
            <PlayingCard key={c} card={c} />
          ))}
        </div>
        <div>
          <b>{scene.left}</b>
          <small>剩余筹码</small>
        </div>
      </div>
      <div className="ev-sizes">
        本街首注尺度 {g.bets[scene.d].map((b) => Number(b.toFixed(1)) + '%').join(' / ')} ·
        取整到筹码，加注受后手限制
      </div>
    </div>
  )
}
function Note({ ex }: { ex: Exercise }) {
  const { spot: s, game: g } = ex,
    { due, names } = situation(ex)
  const x = s.ts.at(-1)!,
    top = x.q.indexOf(Math.max(...x.q)),
    chosen = s.actions.indexOf('c')
  if (s.bounds)
    return (
      <p>
        本题有额外的线性规划基准。允许对手自由回应时，A♠Q♠ 的均衡跟注频率约为 <b>{pct(s.bounds.min)}</b>
        。两套 401 轮解都约为 32.5%。这一局部偏差被很小的整体收益误差掩盖，因此禁用判分。
      </p>
    )
  if (s.board.length === 5 && due && chosen >= 0 && s.post) {
    const own = evaluate7([...s.board, ...two(s.hand)]),
      opp = s.seat === 'IP' ? g.oop : g.ip
    const eq = s.post.reduce(
      (a, w, i) => (w ? a + (w * (1 + Math.sign(own - evaluate7([...s.board, ...two(opp[i])])))) / 2 : a),
      0,
    )
    return (
      <p>
        对手下注范围中，计入平分后的摊牌权益为 <b>{pct(eq)}</b>。跟注保本线为 {due} ÷ {s.pot + due} ={' '}
        {pct(due / (s.pot + due))}。因此跟注 EV 约为 {s.pot + due} × {pct(eq)} − {due} = {f(x.q[chosen], 3)}{' '}
        筹码。{names.length > 2 ? '还要比较全下的收益。' : ''}
      </p>
    )
  }
  const close = x.q.map((q, i) => ({ q, i })).filter(({ i }) => loss(x, i) <= s.pot * cut.free)
  if (close.length > 1)
    return (
      <p>
        {close.map(({ i }) => '「' + names[i] + '」').join('、')}在当前模型下的 EV 相差不超过{' '}
        {f(s.pot * cut.free)} 筹码。低频动作也可能收益相近。单次决策无法检验长期混合比例。
      </p>
    )
  if (g.mode === 'closed' && due && chosen >= 0) {
    const equity = (x.q[chosen] + due) / (s.pot + due)
    return (
      <p>
        跟注后双方不再下注。按对手此时的范围，你的摊牌权益为 {pct(equity)}，保本需要{' '}
        {pct(due / (s.pot + due))}。两者的差额乘以跟注后的底池 {s.pot + due}，得到跟注 EV {f(x.q[chosen], 3)}
        。若允许转河继续下注，需重新比较。
      </p>
    )
  }
  if (due && s.board.length < 5 && situation(ex).other > 0)
    return (
      <p>
        跟注还需 {due}。平跟后底池为 {s.pot + due}，后面仍可能下注。这里的 EV
        已计入双方后续策略及全部合法发牌，单靠当前底池赔率无法比较全部动作。
      </p>
    )
  if (due)
    return (
      <p>
        对手已全下。跟注需要 {pct(due / (s.pot + due))} 的保本权益。EV
        包含发完所有剩余公共牌后的摊牌结果，弃牌从当前决策计为 0。
      </p>
    )
  const check = s.actions.indexOf('x'),
    bet = s.actions
      .map((a, i) => (a[0] === 'b' ? i : -1))
      .filter((i) => i >= 0)
      .sort((a, b) => x.q[b] - x.q[a])[0]
  return (
    <p>
      按这组范围和后续应对，比较过牌与{names[bet]}，「{names[top]}」的期望收益高{' '}
      {f(Math.abs(x.q[check] - x.q[bet]), 3)} 筹码。
      {(s.board.length === 5 || g.mode === 'closed') && s.seat === 'IP'
        ? '过牌后将发完剩余公共牌并摊牌，下注还要计入对手弃牌、跟注与加注的可能。'
        : '过牌仍可能进入后续决策，不能按直接摊牌估算。'}
    </p>
  )
}
function Convergence({ ex, choice }: { ex: Exercise; choice: number }) {
  const s = ex.spot,
    g = ex.game,
    r = audit(ex)
  const stats: [string, number, number][] = [
    ['全局 NashConv / 起始池', r.gap, cut.gap],
    ['相邻检查点频率总变差', r.tv, cut.tv],
    ['相邻检查点最大 EV 变化 / 现池', r.q, cut.q],
    ['两引擎频率总变差', r.crossTV, cut.tv],
    ['两引擎最大 EV 差 / 当前池', r.crossQ, cut.q],
    [g.mode === 'conditional' || g.mode === 'resolve' ? '条件最低到达率' : '最低到达率', r.reach, cut.reach],
  ]
  if (g.mode) stats.push(['行动损失最大变化 / 当前池', r.spread, cut.free])
  return (
    <details className="ev-info" open={!canGrade(ex)}>
      <summary>收敛性检查 · {levels[r.level]}</summary>
      <div className="ev-checks">
        {stats.map(([name, v, limit], i) => {
          const ok = i === 5 ? v >= limit - tol : v <= limit + tol
          return (
            <div key={name} className={ok ? '' : 'is-warning'}>
              <span>
                {ok ? <CheckCircle2 size={15} /> : <TriangleAlert size={15} />}
                {name}
              </span>
              <b>{pct(v, i === 5 ? 5 : 3)}</b>
              <small>
                {i === 5 ? '≥' : '≤'} {pct(limit, i === 5 ? 3 : 2)}
              </small>
            </div>
          )
        })}
      </div>
      <p>
        检查末{g.mode ? '三' : '两'}
        个检查点，时间变化取两引擎相邻两次之间的最大值，引擎间比较取末轮。频率总变差为各动作概率差绝对值之和的一半。到达率含私牌、公牌和双方行动，取检查期内的最小值。
        {g.mode ? '每个行动在六份快照中都要保持相同的容差判断。损失变化同时检查时间和引擎差异。' : ''}
      </p>
      {g.osWeight && s.standard && (
        <p>
          本题 OS 的前 400 轮平均权重保留 5%。所选动作在原平均末轮的 EV 为{' '}
          {f(s.standard.at(-1)!.q[choice], 4)} 筹码。计分还要复核两种平均方式下此处所有动作的稳定性。
        </p>
      )}
      {s.opponentTV != null && (
        <p>剔除阻断牌后，末轮两套策略给出的对手范围总变差为 {pct(s.opponentTV, 3)}，本组上限 10%。</p>
      )}
      {s.precision && (
        <p>
          另用原精度路径核对 OpenSpiel。原路径相邻两期的最大行动 EV 变化为当前池的{' '}
          {pct(
            Math.max(
              ...s.precision
                .slice(1)
                .flatMap((v, i) => v.q.map((q, j) => Math.abs(q - s.precision![i].q[j]) / s.pot)),
            ),
            4,
          )}
          ，上限为 1%。
          {r.level === 'precision'
            ? '主检通过，但精度复算超过门槛，本题仅供观察。'
            : '两种计算方式都通过检查。'}
        </p>
      )}
      {s.original && s.alt && (
        <p>
          两引擎在原树中到达本信息集的概率为 {pct(s.original[0].reach, 8)} 和 {pct(s.original[1].reach, 8)}
          。上表只列第一组条件范围。换用另一组后，所选动作的 TexasSolver EV 从 {f(
            s.ts.at(-1)!.q[choice],
            4,
          )}{' '}
          变为 {f(s.alt.ts.at(-1)!.q[choice], 4)} 筹码。两组分别通过检查后，还要求换范围前后的频率、EV
          与损失变化达标。
        </p>
      )}
      <b>所选动作 · {situation(ex).names[choice]}</b>
      <table>
        <thead>
          <tr>
            <th>轮次</th>
            <th>引擎</th>
            <th>频率</th>
            <th>行动 EV</th>
          </tr>
        </thead>
        {g.steps.map((n, i) => (
          <tbody key={n}>
            {(['ts', 'os'] as const).map((k) => (
              <tr key={k}>
                <td>{k === 'ts' ? n : (g.osSteps?.[i] ?? '')}</td>
                <td>{k.toUpperCase()}</td>
                <td>{pct(s[k][i].p[choice])}</td>
                <td>{f(s[k][i].q[choice], 4)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <p>通过以上检查表示在本题阈值内稳定，仍可能存在多组均衡或共同偏差。</p>
    </details>
  )
}
function Feedback({ ex, choice }: { ex: Exercise; choice: number }) {
  const s = ex.spot,
    result = score(ex, choice)!,
    { names } = situation(ex)
  const [engine, setEngine] = useState<'ts' | 'os'>('ts')
  const cur = s[engine].at(-1)!
  const pass = result.points !== null
  return (
    <section className="stack ev-answer">
      <div className={'ev-outcome ' + (!pass ? 'hold' : result.ok ? 'good' : 'cost')} role="status">
        <div className="between">
          <strong>{!pass ? '仅供观察' : result.ok ? '在容差内' : '有更高 EV 的行动'}</strong>
          <b>{!pass ? '不计分' : f(result.points!, 1) + ' 分'}</b>
        </div>
        <p>
          你选择了{names[choice]}。{pass ? '' : '参考值 · '}TexasSolver 的 EV 损失为{' '}
          <b>{f(result.loss, 3)}</b> 筹码，占当前底池 {pct(result.ratio)}。OpenSpiel 对应为{' '}
          {f(result.other, 3)} 筹码。
        </p>
        {!pass && (
          <p>
            {result.report.level === 'border'
              ? '同一动作在不同检查点或引擎下的损失分处容差两侧。'
              : levels[result.report.level] + '。'}
            本次不影响均分，也不会进入错题。
          </p>
        )}
      </div>
      <div className="ev-compare">
        <div className="ev-switch">
          {(['ts', 'os'] as const).map((k) => (
            <button aria-pressed={engine === k} key={k} onClick={() => setEngine(k)}>
              {k === 'ts' ? 'TexasSolver' : 'OpenSpiel'}
            </button>
          ))}
        </div>
        <table>
          <thead>
            <tr>
              <th>行动</th>
              <th>频率</th>
              <th>EV</th>
              <th>损失</th>
            </tr>
          </thead>
          <tbody>
            {s.actions.map((a, i) => (
              <tr key={a} className={choice === i ? 'selected' : ''}>
                <td>
                  {names[i]}
                  {choice === i && <small>你的选择</small>}
                </td>
                <td>
                  <b>{pct(cur.p[i], 1)}</b>
                  <i style={{ width: 100 * cur.p[i] + '%' }} />
                </td>
                <td>{f(cur.q[i], 3)}</td>
                <td>{f(loss(cur, i), 3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Note ex={ex} />
        <small>
          解析采用 TexasSolver（{model(ex.game)}）。EV 从当前决策算起，扣除后续投入。加注金额为本次新增筹码。
        </small>
      </div>
      <Convergence ex={ex} choice={choice} />
    </section>
  )
}
function Rules() {
  return (
    <details className="ev-info">
      <summary>判分规则与适用范围</summary>
      <p>
        两人、无抽水。TexasSolver 给出主解，OpenSpiel
        独立复核。题库来自离线求解，手机端按检查点重新核对。带位置的题目使用翻前教学权重。学习分数采用 Pocket
        的教学容差。
      </p>
      <p>
        EV 损失 = 本节点最高行动 EV − 所选行动 EV。以当前底池为分母，损失不超过 0.5% 得 100 分，超出部分每 1
        个百分点扣 4 分，最低 0 分，保留一位小数。超出容差的题最高 99.9 分，并进入重练。
      </p>
      <p>
        两引擎的 NashConv 均不超过起始池 0.10%，末轮引擎间和相邻检查点间的频率总变差均不超过 3%，最大行动 EV
        差均不超过当前底池的 1%，到达率均至少
        0.001%，才具备判分条件。若有任何动作的容差判断不一致，整题转为观察题。
      </p>
      <p>
        1.5 起新增的题组检查末三期，每个动作的损失变化不超过当前池
        0.5%，六次容差判断一致。原题保留末两期检查。若另有线性规划给出的频率区间，偏离区间超过 3
        个百分点也不计分。模型范围、筹码或行动菜单变化后需要重算。概念课与赔率题沿用各自题设，成绩分开。
      </p>
    </details>
  )
}
function Continuation({ g }: { g: Match }) {
  const a = g.control
  if (!a || !a.node) return null
  const n = a.node
  return (
    <section className="card stack ev-report">
      <h3>
        <Scale size={19} /> 后两街还能下注，会改变翻牌吗？
      </h3>
      <p>
        {g.title}，{symbols(g.board)}。固定双方各 5 组手牌、翻前权重和翻牌菜单。BB 拿 {hand(n.hand)}{' '}
        首动，比较两棵树中下注 68（约 ¾ 池）的频率。
      </p>
      <table>
        <thead>
          <tr>
            <th>转河规则</th>
            <th>TexasSolver</th>
            <th>OpenSpiel</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>强制过牌</td>
            <td>{pct(n.closed)}</td>
            <td>{pct(n.closedOS)}</td>
          </tr>
          <tr>
            <td>允许下注</td>
            <td>{pct(n.open)}</td>
            <td>{pct(n.openOS)}</td>
          </tr>
        </tbody>
      </table>
      <p>
        允许后两街下注后，过牌保留了后续下注和应对的选择。这手牌的两套解都大幅减少翻牌大注，但具体比例尚未通过局部检查，只用于比较模型。
      </p>
    </section>
  )
}
function Evidence({ g, start }: { g: Match; start: (title: string, src: Exercise[]) => void }) {
  const t = g.ts.at(-1)!,
    o = g.os.at(-1)!,
    m = g.metrics.at(-1)!
  const ready = graded.filter((e) => e.game.id === g.id)
  const other = reference.filter((e) => e.game.id === g.id)
  return (
    <details className="ev-info ev-report">
      <summary>
        <span>
          {tags[g.id]}{' '}
          <small>
            {g.ip.length} × {g.oop.length} · {g.pairs} 个合法配对
          </small>
        </span>
      </summary>
      <p>{g.context}</p>
      <Scope g={g} />
      {g.mode === 'closed' && (
        <p>
          双方的花色组合均按实际权重参与。对应每个合法配对穷举 990
          种转河发牌。后两街无行动，因此同一对转河牌只需计算一次。
        </p>
      )}
      {g.mode === 'full' && (
        <p>
          32,452 个合法配对，每对 1,980 种有序转河发牌。两套加速程序分别对照原生 TexasSolver 和 OpenSpiel
          的早期快照。完整树上独立计算双方最佳回应。固定各自续局后，以原生 OpenSpiel 核验翻牌行动 EV。
        </p>
      )}
      {g.mode === 'depth' && (
        <p>
          每个合法私牌配对穷举 1,980 种有序转河发牌。全树分别使用 TexasSolver 的双精度 DCFR 移植版和 OpenSpiel
          CFR+ 的公共树实现。独立程序计算双方最佳回应。固定转河策略后，原生 OpenSpiel 逐项核对翻牌行动 EV。
        </p>
      )}
      {g.osWeight && (
        <p>
          OS 采用调整后的平均策略，前 400 轮权重保留 5%，其余轮次按原线性权重计。原平均末轮全局误差为{' '}
          {pct(g.standardRoots!.at(-1)!.nash / g.pot, 5)}，仅作额外的局部复核。
        </p>
      )}
      {(g.mode === 'conditional' || g.mode === 'resolve') && (
        <p>
          本组从{g.board.length === 4 ? '转牌' : '河牌'}
          重新起算。两组起始范围分别来自原树两个引擎，配对分布的总变差为 {pct(g.jointTV!, 3)}
          。下表取 TexasSolver 推算的起始范围。使用另一组范围时，两引擎的最终误差分别为{' '}
          {pct(g.alternate!.ts.at(-1)!.nash / g.pot, 5)}、{pct(g.alternate!.os.at(-1)!.nash / g.pot, 5)}。
        </p>
      )}
      {g.control && (
        <p>
          同范围、同下注菜单下，关闭转河下注时后位 EV 为 {f(g.control.ts.ip, 4)}，允许三街下注后为{' '}
          {f(t.ip, 4)}。对照数据不用于判分。
        </p>
      )}
      {g.id === 'flopQ' && <p>下列为 1.4 原树结果。翻牌决策已移入延长求解组，此处只保留转牌和河牌题。</p>}
      {g.mode === 'closed' && (
        <p>
          四组完整范围合计 27,523 个翻牌决策。按同一标准，1,000、2,000、3,200 轮分别通过 769、1,338、2,235
          个。每组优先从不同花色等价类、手牌和行动路径中选择 64 题。
        </p>
      )}
      {g.reviewed && (
        <p>
          已检查 {g.reviewed.total.toLocaleString()} 个候选节点，{g.reviewed.passed.toLocaleString()}{' '}
          {g.mode === 'depth' ? '个通过初筛。代表题还须核对对手后验。' : '个符合判分条件。'}
          本组收录 {ready.length} 道计分题和 {other.length} 道观察题。
        </p>
      )}
      <div className="ev-ribbon">
        {g.board.map((c) => (
          <PlayingCard key={c} card={c} />
        ))}
        <span>{g.infosets.toLocaleString()} 个信息集</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>求解方式</th>
            <th>后位 EV</th>
            <th>全局误差</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['TS 1.3', g.old],
              ['TS · CFR+', g.linear?.at(-1) ?? (g.tsEngine !== 'dcfr' ? t : undefined)],
              ['TS · DCFR', g.tsEngine === 'dcfr' ? t : g.dcfr?.at(-1)],
              ['OpenSpiel', o],
              ['线性规划', g.lp],
            ] as const
          ).map(
            ([name, row]) =>
              row && (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{f(row.ip, 5)}</td>
                  <td>{Math.abs(row.nash) < 1e-8 ? '≈0' : pct(row.nash / g.pot, 5)}</td>
                </tr>
              ),
          )}
        </tbody>
      </table>
      <p>
        <b>训练主解 · {model(g)}</b>
      </p>
      <p>
        每人初始后手 {g.stack}，起始池 {g.pot}。终轮为{' '}
        {g.osSteps ? 'TS / OS ' + g.steps.at(-1) + ' / ' + g.osSteps.at(-1) : g.steps.at(-1)}{' '}
        轮。全局误差按双方分别单独改用最佳回应的收益之和除以起始底池计算。
        {g.lp ? '线性规划独立求解，不适用迭代轮数。' : ''}
      </p>
      <b>两套解相差多少</b>
      <table>
        <thead>
          <tr>
            <th>街次</th>
            <th>频率 TV</th>
            <th>平均 |ΔQ|</th>
            <th>平均 |ΔV|</th>
          </tr>
        </thead>
        <tbody>
          {m.tv.map((v, i) => (
            <tr key={i}>
              <td>{streets[g.board.length - 3 + i]}</td>
              <td>{pct(v, 4)}</td>
              <td>{f(m.absQ[i], 5)}</td>
              <td>{f(m.absV[i], 5)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        逐街取双方到达率的较小值加权。Q 为具体行动的 EV，按两套策略平均行动概率加权，V 为节点的混合
        EV。互换位置后，TS 执后位的 EV 为 {f(m.tsIP_osOOP, 5)}，OpenSpiel 执后位为 {f(m.osIP_tsOOP, 5)}。
      </p>
      <b>主解与 OpenSpiel 的全局误差</b>
      <table>
        <thead>
          <tr>
            <th>轮次</th>
            <th>TS</th>
            <th>OpenSpiel</th>
          </tr>
        </thead>
        <tbody>
          {g.steps.map((n, i) => (
            <tr key={n}>
              <td>
                {n}
                {g.osSteps ? ' / ' + g.osSteps[i] : ''}
              </td>
              <td>{pct(g.ts[i].nash / g.pot, 5)}</td>
              <td>{pct(g.os[i].nash / g.pot, 5)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {(g.id === 'flopQ' || g.mode === 'extended' || g.mode === 'sample') && (
        <p>
          这一组三街的 OpenSpiel
          将合法性和胜负完全相同的发牌分支合并，保留发牌概率，再展开到完整树评分。TexasSolver
          逐张发牌。没有随机抽样。
        </p>
      )}
      <div className="ev-pair">
        {ready.length > 0 && (
          <button className="secondary" onClick={() => start(tags[g.id], ready)}>
            练习这组 · {ready.length}
          </button>
        )}
        {other.length > 0 && (
          <button className="secondary" onClick={() => start('观察 · ' + tags[g.id], other)}>
            观察题 · {other.length}
          </button>
        )}
      </div>
    </details>
  )
}
function Totals({ stats: st }: { stats: ReturnType<typeof summarize> }) {
  return (
    <div className="ev-totals">
      <div>
        <b>{st.count ? f(st.points, 1) : '—'}</b>
        <small>平均分</small>
      </div>
      <div>
        <b>{st.count ? pct(st.loss) : '—'}</b>
        <small>平均损失 / 池</small>
      </div>
      <div>
        <b>{st.count ? st.perfect + ' / ' + st.count : '—'}</b>
        <small>容差内 / 计分</small>
      </div>
    </div>
  )
}
const modelKey = (g: Match) =>
  ['full', 'conditional', 'resolve', 'depth'].includes(g.mode || '') ? g.id : g.scenario
type DecisionProps = { initial?: string; go: (n: number, q?: string) => void }
export function Decision(props: DecisionProps) {
  const { state, save, notice, blocked, revision } = useStudyProgress(evProgress)
  // #ev, #full and #depth share a route. Reset only the local filters and
  // dashboard on a new entry, while nested pages share the same round.
  return (
    <div className="stack">
      {notice}
      <Practice
        key={revision + '/' + (props.initial ?? 'all')}
        {...props}
        saved={state}
        save={save}
        blocked={blocked}
      />
    </div>
  )
}
type PracticeProps = DecisionProps & { saved: Progress; save: (next: Progress) => boolean; blocked: boolean }
function Practice({ initial, go, saved, save, blocked }: PracticeProps) {
  const [path, pickPath] = useState(initial && games.some((g) => modelKey(g) === initial) ? initial : 'all')
  const [streetAction, setStreetAction] = useState('all')
  const [home, showHome] = useState(true)
  const [filter, choose] = useState(initial === 'retry' ? '重练' : '全部')
  const stats = useMemo(() => summarize(saved.log, saved.review), [saved.log, saved.review]),
    r = saved.round,
    finished = r && r.cursor === r.ids.length
  const picks = useMemo(() => recommend(saved, Date.now(), stats), [saved, stats])
  const high = stats.redo.map((v) => v.e)
  const current = games.find((g) => modelKey(g) === path)
  const deep = games.find((g) => g.id === 'deepQ')
  const example = reference.find((e) => e.game === deep && !e.spot.history.length && e.spot.hand === 'KdQd')
  const allFlops = graded.filter((e) => e.spot.board.length === 3)
  const full = allFlops.filter((e) => e.game.mode === 'closed')
  const open = allFlops.filter((e) => e.game.mode !== 'closed')
  const byStreet =
    filter === '全部'
      ? graded
      : filter === '重练'
        ? high
        : filter === '观察'
          ? reference
          : graded.filter((e) => street(e.spot) === filter)
  const list = byStreet.filter(
    (e) =>
      (path === 'all' ||
        modelKey(e.game) === path ||
        (filter === '全部' &&
          current?.mode === 'depth' &&
          e.game.mode === 'resolve' &&
          e.game.depth === current.depth &&
          !graded.some((y) => y.game === current)) ||
        (path === 'multi' && e.game.mode !== 'closed' && e.game.board.length < 5) ||
        (path === 'closed' && e.game.mode === 'closed')) &&
      (streetAction === 'all' ||
        (streetAction === 'first' && situation(e).lines.at(-1)!.actions.length === 0) ||
        (streetAction === 'checked' &&
          situation(e).lines.at(-1)!.actions.length === 1 &&
          e.spot.history.at(-1) === 'x') ||
        (streetAction === 'facing' && situation(e).due > 0)),
  )
  const inspect = (key: string) => go(18, key)
  function move(toHome = false) {
    showHome(toHome)
    scrollPageTop()
  }
  function begin(title: string, src: Exercise[], inOrder = false) {
    if (!src.length) return
    if (blocked) return scrollPageTop()
    if (
      r &&
      !finished &&
      !confirm('当前一轮尚未结束。换题会保留已答记录，替换本轮进度。继续吗？')
    )
      return
    const ids = inOrder ? src.slice(0, 6).map((e) => e.id) : planned(src, saved)
    if (save(nextSet(saved, title, ids))) move()
  }
  function ask() {
    if (!r) return null
    const ex = bank.get(r.ids[r.cursor])!,
      s = ex.spot,
      scene = situation(ex),
      choice = r.choices[r.cursor],
      done = choice != null
    const lev = audit(ex).level
    return (
      <section className="card stack ev-ask" key={ex.id}>
        <div className="between">
          <b>
            {street(s)} · 第 {r.cursor + 1} / {r.ids.length} 题
          </b>
          <button className="link" onClick={() => move(true)}>
            {done ? '返回题库' : '暂停'}
          </button>
        </div>
        <div className="ev-meter">
          {r.ids.map((id, i) => (
            <i key={id} className={r.choices.length > i ? 'done' : i === r.cursor ? 'active' : ''} />
          ))}
        </div>
        <div className="ev-id">
          <span className={lev === 'pass' ? '' : 'hold'}>
            {lev === 'pass' ? <ShieldCheck size={16} /> : <Eye size={16} />}
            {levels[lev]}
          </span>
          <small>
            {tags[ex.game.id]} ·{' '}
            {ex.game.osSteps
              ? 'TS / OS ' + ex.game.steps.at(-1) + ' / ' + ex.game.osSteps.at(-1)
              : ex.game.steps.at(-1)}{' '}
            轮
          </small>
        </div>
        <Scope g={ex.game} />
        <Flash ex={ex} />
        <History ex={ex} />
        <RangeList key={done ? 'show' : 'ask'} ex={ex} show={done} inspect={inspect} />
        <div className="ev-choices">
          {scene.names.map((name, j) => (
            <button
              key={name}
              className={j === choice ? 'pick' : ''}
              disabled={done || blocked}
              onClick={(event) => {
                const panel = event.currentTarget.closest('.ev-ask')
                if (done || !save(answer(saved, j))) return
                requestAnimationFrame(() =>
                  panel?.querySelector('.ev-outcome')?.scrollIntoView?.({ block: 'nearest' }),
                )
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {!done && (
          <small>
            请选择一个动作。{lev === 'pass' ? '按所选动作的 EV 损失计分。' : '本题仅作观察，不计分。'}
            {scene.names.some((x) => x.includes('+')) ? '加注金额含补跟。' : ''}
          </small>
        )}
        {done && (
          <>
            <Feedback ex={ex} choice={choice} />
            <button
              className="primary"
              disabled={blocked}
              onClick={() => {
                if (save(advanceEv(saved))) move()
              }}
            >
              {r.cursor + 1 === r.ids.length ? '查看本轮小结' : '下一题'}
            </button>
          </>
        )}
      </section>
    )
  }
  function summary() {
    if (!r) return null
    const ids = r.ids.map((id) => bank.get(id)!)
    return (
      <section className="card stack">
        <div className="between">
          <h2>本轮小结</h2>
          <button className="link" onClick={() => move(true)}>
            返回题库
          </button>
        </div>
        <Totals stats={summarize(r.choices.map((choice, i) => ({ id: r.ids[i], choice })))} />
        <small>观察题不计入均分。展开每一手可复查决策和求解精度。</small>
        {ids.map((e, i) => {
          const choice = r.choices[i],
            x = score(e, choice)!
          return (
            <details className="ev-info" key={e.id}>
              <summary>
                {i + 1}. {street(e.spot)} · {hand(e.spot.hand)}　
                {x.points === null ? '观察' : f(x.points, 1) + ' 分'}
              </summary>
              <Flash ex={e} />
              <History ex={e} />
              <RangeList ex={e} show />
              <Feedback ex={e} choice={choice} />
            </details>
          )
        })}
        {high.length > 0 && (
          <button className="secondary" onClick={() => begin('重练', high, true)}>
            优先重练高损失题
          </button>
        )}
        <button className="primary" onClick={() => begin('综合练习', graded)}>
          再练一组
        </button>
      </section>
    )
  }
  function dashboard() {
    return (
      <>
        <section className="ev-hero">
          <div className="ev-heading">
            <div>
              <span className="ev-brand">
                <Activity size={17} />
                TEXASSOLVER　×　OPENSPIEL
              </span>
              <h2>选一个动作，比较收益</h2>
            </div>
            <span className="ev-emblem" aria-hidden="true">
              <PlayingCard card="As" />
              <PlayingCard card="Qh" />
            </span>
          </div>
          <Totals stats={stats} />
          <div className="ev-dash">
            <span>
              {stats.distinct} / {graded.length} 题已练
            </span>
            <span>{high.length} 题待重练</span>
          </div>
          <div className="ev-track">
            <i style={{ width: (100 * stats.distinct) / (graded.length || 1) + '%' }} />
          </div>
          {r && !finished && (
            <button onClick={() => move()}>
              <Play size={17} />
              继续{r.title} · 第 {r.cursor + 1} / {r.ids.length} 题
            </button>
          )}
        </section>
        {path === 'all' && filter === '全部' && !initial && (
          <section className="card stack ev-review">
            <div className="between">
              <h3><Clock3 size={19} /> 为你推荐</h3>
              <small>{picks.length ? '本轮 ' + picks.length + ' 题' : '暂无到期题'}</small>
            </div>
            {picks.length ? (
              <>
                <p>{[...new Set(picks.map(x => x.reason))].map(reason => {
                  const group = picks.filter(x => x.reason === reason)
                  const label = reason === '薄弱街次' ? street(group[0].e.spot) + '加强' : reason
                  return label + ' ' + group.length + ' 题'
                }).join(' · ')}</p>
                <button className="primary" disabled={blocked}
                  onClick={() => begin('推荐练习', picks.map(x => x.e), true)}>开始推荐练习</button>
              </>
            ) : <p>本轮复习已完成。你仍可按街练习或手动重练错题。</p>}
            <details className="ev-info">
              <summary>推荐依据与各街表现</summary>
              <p>错题隔 1 天再练，答对后隔 3 天复习。优先选取两道到期错题，再补充薄弱街次和新题。观察题不参与。</p>
              {streets.map(label => {
                const group = stats.last.filter(x => street(x.e.spot) === label)
                const mean = group.reduce((sum,x) => sum+x.ratio,0) / group.length
                return <p key={label}>{label} · 已练 {group.length} 题{group.length > 0 &&
                  ' · 最近选择平均损失 ' + pct(mean, 2) + ' 底池'}</p>
              })}
              <small>同一街至少练过两题，且平均损失超过底池的 0.5% 时，优先加强损失最高的一街。旧记录仅采用本机还保留的选择。</small>
            </details>
          </section>
        )}
        {path === 'F40' && <Full16 start={begin} inspect={inspect} />}
        <Depth17
          start={begin}
          inspect={inspect}
          path={path}
          pick={(id) => {
            pickPath(id)
            choose('全部')
            setStreetAction('all')
          }}
        />
        {path !== 'F40' && <Full16 start={begin} inspect={inspect} />}
        <section className="card stack ev-deck">
          <div className="between">
            <h3>
              <ListFilter size={19} /> 按街练习
            </h3>
            <small>每组最多 6 题</small>
          </div>
          <div className="ev-filters">
            {['全部', ...streets, '重练', '观察'].map((a) => (
              <button
                key={a}
                aria-pressed={filter === a}
                onClick={() => {
                  choose(a)
                  pickPath('all')
                  setStreetAction('all')
                }}
              >
                {a}
              </button>
            ))}
          </div>
          {filter !== '重练' && (
            <div className="ev-sort15">
              <label>
                训练模型
                <select value={path} onChange={(e) => pickPath(e.target.value)}>
                  <option value="all">不限场景</option>
                  <option value="multi">允许后续街下注</option>
                  <option value="closed">完整范围 · 仅翻牌下注</option>
                  {games
                    .filter(
                      (g) =>
                        !!modelKey(g) &&
                        (!streets.includes(filter) || g.spots.some((s) => street(s) === filter)),
                    )
                    .map((g) => (
                      <option key={g.id} value={modelKey(g)}>
                        {g.title}
                        {g.mode === 'closed' ? ' · 仅翻牌' : g.mode === 'sample' ? ' · 指定组合' : ''}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                决策位置
                <select value={streetAction} onChange={(e) => setStreetAction(e.target.value)}>
                  <option value="all">全部决策</option>
                  <option value="first">前位首动</option>
                  <option value="checked">对手过牌后</option>
                  <option value="facing">面对下注或加注</option>
                </select>
              </label>
            </div>
          )}
          {(current?.mode === 'conditional' || current?.mode === 'resolve') && <Scope g={current} />}
          {current?.scenario && (
            <>
              <Scope g={current} />
              {current.mode === 'depth' && filter === '全部' && !graded.some((x) => x.game === current) && (
                <p>主树仅供观察。下方只抽取该深度的独立条件题。</p>
              )}
              <button className="link" onClick={() => inspect(current.scenario!)}>
                查看本组翻前范围与权重
              </button>
            </>
          )}
          <p>
            {filter === '重练'
              ? '按最近一次作答的损失占比从高到低排列，进入容差后移出。'
              : filter === '观察'
                ? '观察题保留未达标的求解结果，练习识别低到达率、混合波动或收益分歧。全程不计分。'
                : '从通过收敛检查的题中优先抽取未练过的手牌。EV 相近的动作可以同分。'}
          </p>
          <button
            className="primary"
            disabled={!list.length}
            onClick={() => begin(filter === '全部' ? '综合练习' : filter, list, filter === '重练')}
          >
            {!list.length
              ? '暂无符合条件的题'
              : (filter === '重练' ? '开始重练' : filter === '观察' ? '进入观察题' : '开始实战训练') +
                ' · ' +
                list.length +
                ' 题可选'}
          </button>
          {r && finished && (
            <button className="link" onClick={() => move()}>
              回看上一轮
            </button>
          )}
          {filter === '翻牌' && (
            <p>
              共 {allFlops.length} 道可计分翻牌题。其中 {open.length} 道允许转河继续下注，{full.length}{' '}
              道采用完整位置范围，限制为翻牌决策。两类题的 EV 不能直接互用。
            </p>
          )}
          <Rules />
        </section>
        <section className="card stack position-deck">
          <div className="between">
            <h3>
              <Layers3 size={19} /> 按位置练翻牌
            </h3>
            <button className="link" onClick={() => go(18)}>
              翻前矩阵
            </button>
          </div>
          <p>翻前的开池、跟注和再加注频率决定起始权重。首注尺度按底池计算。</p>
          {games
            .filter((g) => g.scenario)
            .map((g) => {
              const pool = graded.filter((e) => e.game.id === g.id && e.spot.board.length === 3)
              return (
                <div key={g.id} className="pos-game">
                  <button disabled={!pool.length} onClick={() => begin(g.title, pool)}>
                    <span>
                      <b>{g.title}</b>
                      <small>
                        {symbols(g.board)} ·{' '}
                        {g.mode === 'closed'
                          ? '仅翻牌下注'
                          : g.mode === 'full' || g.mode === 'depth'
                            ? '三街 · 完整范围'
                            : '三街 · 指定组合'}
                      </small>
                    </span>
                    <strong>{pool.length} 题</strong>
                  </button>
                  <button className="link" onClick={() => inspect(g.scenario!)}>
                    {pathText(g)}
                  </button>
                </div>
              )
            })}
        </section>
        {deep && (
          <section className="card stack">
            <h3>
              <Activity size={19} /> 翻牌收敛对照
            </h3>
            <p>
              Q♥ 8♠ 6♠ · 原 6 × 6 三街树。保持 1.4 的标准，36 个翻牌决策在 400、800、1,600、3,200 轮分别通过
              4、9、14、15 个。改用最近三次检查的行动损失和容差判据，1,600 轮通过 7 个，3,200 轮通过 11 个。
            </p>
            <div className="ev-totals ev-progress15">
              {[
                15,
                graded.filter((x) => x.game === deep).length,
                reference.filter((x) => x.game === deep).length,
              ].map((n, i) => (
                <div key={i}>
                  <b>{n}</b>
                  <small>{['旧标准通过', '新标准通过', '仍需观察'][i]}</small>
                </div>
              ))}
            </div>
            <p>
              3,200 轮时，有 18 个节点以 BB 过牌开始。该分支到达率过低，继续迭代也未必能让这些决策适合计分。
            </p>
            {example && (
              <>
                <p>
                  BB 持 K♦ Q♦ 首动时，两套策略都以超过 99.98% 的频率下注。过牌 EV 却分别为{' '}
                  {f(example.spot.ts.at(-1)!.q[0], 3)} 和 {f(example.spot.os.at(-1)!.q[0], 3)}，差值超过底池的
                  1%，因此保留为观察题。
                </p>
                <button className="link" onClick={() => begin('首动分歧', [example])}>
                  核对 K♦ Q♦ 的行动 EV
                </button>
              </>
            )}
            <div className="ev-pair">
              <button
                className="secondary"
                onClick={() =>
                  begin(
                    '三街翻牌',
                    graded.filter((x) => x.game === deep),
                  )
                }
                disabled={!graded.some((x) => x.game === deep)}
              >
                练习通过的题
              </button>
              <button
                className="secondary"
                onClick={() =>
                  begin(
                    '未稳定节点',
                    reference.filter((x) => x.game === deep),
                  )
                }
                disabled={!reference.some((x) => x.game === deep)}
              >
                查看分歧
              </button>
            </div>
          </section>
        )}
        {games
          .filter((g) => g.control)
          .map((g) => (
            <Continuation key={g.id} g={g} />
          ))}
        {reference.find((e) => e.game.id === 'anchor') && (
          <button
            className="card ev-example"
            onClick={() =>
              begin(
                '收敛反例',
                reference.filter((e) => e.game.id === 'anchor'),
              )
            }
          >
            <Scale />
            <span>
              <b>两套解相近，就能当标准答案吗？</b>
              <small>Q♥ 8♠ 6♠ · A♠Q♠ 面对首注 90 · 不计分</small>
            </span>
            <ChevronRight size={18} />
          </button>
        )}
        <section className="card stack">
          <h3>
            <Layers3 size={19} /> 算例与交叉验证
          </h3>
          <p>
            位置题与延长求解使用 DCFR，OpenSpiel 以 CFR+
            交叉复核。长程计算采用经原生快照核对的加速程序。各组的复核范围见下表。1.4
            的等权算例保留原检查点，已重新求解的翻牌题只在新版题组出现。
          </p>
          {[...games]
            .sort((a, b) => Number(!!b.mode) - Number(!!a.mode))
            .map((g) => (
              <Evidence key={g.id} g={g} start={begin} />
            ))}
          <a href="./Pocket-Solver-1.6.zip" download className="link">
            <Download size={17} /> 1.6 三街复算程序与逐手对照表
          </a>
          <small>复算旧版时请将以下两包解压到同一目录，按 README 操作。</small>
          <a href="./Pocket-Solver-1.5.zip" download className="link">
            <Download size={17} /> 1.5 复算工具与范围数据（1/2）
          </a>
          <a href="./Pocket-Deep-1.5.zip" download className="link">
            <Download size={17} /> 1.5 三街策略快照（2/2）
          </a>
        </section>
        <section className="card stack">
          <h3>
            <Clock3 size={19} /> 练习记录
          </h3>
          <small>
            每道计分题的最近选择保存在本机。计分与观察明细各保留最近 500 次。当前为 {stats.count} 次计分、
            {saved.log.length - stats.count} 次观察。
          </small>
          {stats.rows
            .slice(-8)
            .reverse()
            .map(({ e, choice, points, ratio }, i) => (
              <button className="ev-row" key={i} onClick={() => begin('单题回访', [latest(e)])}>
                <span>
                  <b>
                    {street(e.spot)} · {hand(e.spot.hand)}
                  </b>
                  <small>
                    {symbols(e.spot.board)} · {situation(e).names[choice]}
                    {retired(e) && ' · 1.4 记录，重练用新版'}
                  </small>
                </span>
                <span>{points === null ? '观察' : '损失 ' + pct(ratio)}</span>
                <ChevronRight size={16} />
              </button>
            ))}
          {!!saved.log.length && (
            <div className="ev-pair">
              <button
                className="secondary"
                onClick={() =>
                  download(
                    'Pocket-EV.json',
                    JSON.stringify(
                      {
                        version: '1.8',
                        review: saved.review,
                        attempts: stats.rows.map(({ e, choice, points, loss, ratio, other }) => ({
                          id: e.id,
                          board: e.spot.board,
                          hole: e.spot.hand,
                          seat: e.spot.seat,
                          history: e.spot.history,
                          action: e.spot.actions[choice],
                          level: audit(e).level,
                          points,
                          loss,
                          ratio,
                          other,
                        })),
                      },
                      null,
                      2,
                    ),
                    'application/json',
                  )
                }
              >
                导出记录
              </button>
              <button
                className="link"
                disabled={blocked}
                onClick={() => {
                  if (confirm('清空 EV 实战的记录和本轮进度？其他练习与账本保持不变。')) {
                    if (save({ log: [] })) choose('全部')
                  }
                }}
              >
                清空本项记录
              </button>
            </div>
          )}
        </section>
      </>
    )
  }
  return (
    <div className="stack ev14" inert={blocked}>
      {home || !r ? dashboard() : finished ? summary() : ask()}
    </div>
  )
}
