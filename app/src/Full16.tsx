import { useState } from 'react'
import { Layers3, ArrowUpRight } from 'lucide-react'
import { PlayingCard } from './CardUI'
import { games, graded, reference } from './evPractice'
import { street, streets, type Exercise, type Match } from './evLogic'
import './full16.css'

const fmt = (n: number, d = 2) => n.toFixed(d)
const pct = (n: number, d = 1) => fmt(n * 100, d) + '%'
const diff = (n: number, d = 1) => (n > 0 ? '+' : '') + fmt(n, d)
const action = (a: string) =>
  a === 'x'
    ? '过牌'
    : a === 'c'
      ? '跟注'
      : a === 'f'
        ? '弃牌'
        : (a.startsWith('r') ? '全下 +' : '下注 ') + a.slice(1)

function Delta({ game }: { game: Match }) {
  const [engine, pick] = useState(0),
    [index, jump] = useState(0),
    [ev, mode] = useState(false)
  const study = game.matched![engine],
    line = study.nodes[index]
  const before = ev ? line.EVclosed : line.fClosed,
    after = ev ? line.EVopen : line.fOpen
  return (
    <details className="ev-info change16">
      <summary>打开转河下注，翻牌怎么变？</summary>
      <div className="seg16">
        {['TexasSolver', 'OpenSpiel'].map((v, i) => (
          <button key={v} aria-pressed={engine === i} onClick={() => pick(i)}>
            {v}
          </button>
        ))}
      </div>
      <small>UTG 翻牌起点 EV · 以 BB 计，未扣翻前沉没成本</small>
      <div className="evline16">
        <span>
          仅翻牌<b>{fmt(study.ipClosed / 4, 3)}</b>
        </span>
        <span>
          开放三街<b>{fmt(study.ipOpen / 4, 3)}</b>
        </span>
        <span>
          变化<b>{diff(study.delta / 4, 3)}</b>
        </span>
      </div>
      <p>
        双方各自改用最佳回应，得到两棵树的博弈值上下界。相减后，UTG 的变化落在 {fmt(study.lowerDelta / 4, 4)}{' '}
        至 {fmt(study.upperDelta / 4, 4)} BB。BB 的变化与之相反。
      </p>
      <label>
        翻牌行动路径
        <select value={index} onChange={(e) => jump(Number(e.target.value))}>
          {study.nodes.map((q, i) => (
            <option key={q.id} value={i}>
              {q.history.length ? q.history.map(action).join(' → ') : '尚无人行动'} · 轮到 {q.seat}
            </option>
          ))}
        </select>
      </label>
      <div className="seg16">
        {['行动频率', '行动 EV · 筹码'].map((v, i) => (
          <button key={v} aria-pressed={ev === !!i} onClick={() => mode(!!i)}>
            {v}
          </button>
        ))}
      </div>
      <table>
        <thead>
          <tr>
            <th>{line.seat}</th>
            <th>仅翻牌</th>
            <th>三街</th>
            <th>{ev ? '差值' : '差值 / 百分点'}</th>
          </tr>
        </thead>
        <tbody>
          {line.actions.map((a, j) => (
            <tr key={a}>
              <td>{action(a)}</td>
              <td>{ev ? fmt(before[j]) : pct(before[j])}</td>
              <td>{ev ? fmt(after[j]) : pct(after[j])}</td>
              <td>
                <b>{diff((after[j] - before[j]) * (ev ? 1 : 100), ev ? 2 : 1)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        此路径的到达率从 {pct(line.probClosed, 4)} 变为 {pct(line.probOpen, 4)}。同手牌的平均策略总变差为{' '}
        {pct(line.meanTV, 2)}。
      </p>
      <small>
        按各自到达范围加权。行动 EV
        假设此时所有到达的手牌都选择该动作，其后按原策略继续。两组后续到达范围可不同。路径极少出现时，仅看趋势。
      </small>
      {index === 0 && (
        <p>
          BB 的主要下注从 ⅔ 池换到 ⅓ 池。小注被跟后底池为 150，后手 86。大注被跟后底池为 210，后手只剩
          56。两种尺度留给后续街的决策空间不同。
        </p>
      )}
      <p>
        翻牌跟注后，直接摊牌能兑现全部权益。保留转河行动时，跟注者可能再面对下注，强牌也能继续取值。这里同时放开两街，无法单独归因给转牌或河牌。
      </p>
    </details>
  )
}
export function Full16({
  start,
  inspect,
}: {
  start: (name: string, items: Exercise[]) => void
  inspect: (p: string) => void
}) {
  const game = games.find((g) => g.mode === 'full'),
    river = games.find((g) => g.mode === 'conditional')
  if (!game?.matched || !river?.alternate) return null
  const pool = graded.filter((e) => e.game === game),
    local = graded.filter((e) => e.game === river)
  const obs = reference.filter((e) => e.game === river)
  const testCase = reference.filter((e) => e.game === game && e.spot.status === 'precision')
  return (
    <section className="card stack full16">
      <div className="between">
        <h3>
          <Layers3 size={19} /> 三街训练
        </h3>
        <small>1.6 · 新增 {pool.length + local.length} 题</small>
      </div>
      <div className="board16">
        <div>
          {game.board.map((c) => (
            <PlayingCard card={c} key={c} />
          ))}
        </div>
        <span>
          <b>UTG 对 BB · 40 BB</b>
          <small>3-bet 底池 · 起始 22.5 BB</small>
        </span>
      </div>
      <p>
        UTG 开到 2.5 BB，BB 再加到 11 BB，UTG 跟注。翻牌可下 ⅓ 或 ⅔ 池，转牌可下 ⅔
        池，河牌可下满池，筹码不足时全下。
      </p>
      <button className="link" onClick={() => inspect(game.scenario!)}>
        查看双方完整翻前路径与权重 <ArrowUpRight size={16} />
      </button>
      <div className="ev-pair">
        {streets.map((s, i) => {
          const list = pool.filter((e) => street(e.spot) === s)
          return list.length ? (
            <button
              key={s}
              className={i === 0 ? 'primary' : 'secondary'}
              onClick={() => start('完整三街 · ' + s, list)}
            >
              {s} · {list.length} 题
            </button>
          ) : null
        })}
      </div>
      <Delta game={game} />
      <details className="ev-info">
        <summary>为什么原树的河牌题暂不计分？</summary>
        <table>
          <thead>
            <tr>
              <th>街次</th>
              <th>信息集</th>
              <th>低到达</th>
              <th>通过</th>
            </tr>
          </thead>
          <tbody>
            {game.reviewed!.streets!.map((r, i) => (
              <tr key={i}>
                <td>{streets[i]}</td>
                <td>{game.counts![i].toLocaleString()}</td>
                <td>{r.low.toLocaleString()}</td>
                <td>{r.pass.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          每手私牌、两张后续公牌和双方行动共同决定到达率。整棵树的误差很小，仍可能掩盖罕见路径的错误。原树的河牌信息集均未达到十万分之一的门槛。通过数含花色等价组合，入库时再按手牌和路径筛选，并对候选题复核两种浮点计算方式。
        </p>
        {testCase.length > 0 && (
          <button className="secondary" onClick={() => start('精度复算 · 观察', testCase)}>
            查看 A♠A♣ 未通过精度复算的原因
          </button>
        )}
        <p>
          例如，BB 过牌后面对 UTG 下 60，BB 持 A♦Q♥ 或 A♦Q♣ 的到达率都约为 2.36 ×
          10⁻⁹。这两手牌在模型中花色等价，TexasSolver 的全下频率都超过 99.998%，跟注 EV 却相差 11.12
          筹码，因此两手均不计分。
        </p>
        <p>
          下方将河牌单独设为起点。分别用两个引擎估计到达范围，每组都从头求解 2,000
          轮。两组合法配对的分布总变差为 {pct(river.jointTV!, 2)}。单组通过 {river.reviewed!.nominal}{' '}
          个，换范围复核后剩 {river.reviewed!.passed} 个。只评价给定范围下的决策，结果不会写回原树。
        </p>
        <table>
          <thead>
            <tr>
              <th>到达范围来源</th>
              <th>原策略</th>
              <th>重算后</th>
            </tr>
          </thead>
          <tbody>
            {river.before!.map((b, i) => (
              <tr key={i}>
                <td>{i === 0 ? 'TexasSolver' : 'OpenSpiel'}</td>
                <td>{pct(b.nash / river.pot, 5)}</td>
                <td>{pct((i === 0 ? river.ts : river.alternate!.os).at(-1)!.nash / river.pot, 5)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <small>每行固定同一组到达范围，比较同一引擎在该河牌子博弈的 NashConv，占河牌起始池的比例。</small>
        {obs.length > 0 && (
          <button className="secondary" onClick={() => start('观察 · 条件河牌', obs)}>
            查看未通过的河牌例题
          </button>
        )}
      </details>
      <div className="river16">
        <b>河牌专项 · 9♠ → 7♥</b>
        <small>翻牌 BB 下 30，UTG 跟注。转牌双方过牌。固定此时的范围，单独练习河牌。</small>
        <button className="secondary" disabled={!local.length} onClick={() => start('河牌条件重算', local)}>
          条件河牌 · {local.length} 题
        </button>
      </div>
    </section>
  )
}
