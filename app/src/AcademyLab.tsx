import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { PlayingCard } from './CardUI'
import { deck, signs } from './cards'
import { evaluate7 } from './equity'
import { weightedRange, geometry, updateRange, bluffMix } from './academyEngine'

const number = (n: number) => Number(n.toFixed(2)).toString()
const pct = (n: number) => number(100 * n) + '%'
function Slide({
  label,
  value,
  unit,
  min = 0,
  max = 100,
  step = 5,
  update,
}: {
  label: string
  value: number
  unit: string
  min?: number
  max?: number
  step?: number
  update: (n: number) => void
}) {
  return (
    <div className="ac-slide">
      <div className="between">
        <span>{label}</span>
        <strong>
          {value}
          {unit}
        </strong>
      </div>
      <div className="row">
        <button
          aria-label={'减少' + label}
          disabled={value <= min}
          onClick={() => update(Math.max(min, value - step))}
        >
          <Minus size={16} />
        </button>
        <input
          type="range"
          aria-label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => update(e.target.valueAsNumber)}
          aria-valuetext={value + unit}
        />
        <button
          aria-label={'增加' + label}
          disabled={value >= max}
          onClick={() => update(Math.min(max, value + step))}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  )
}
function Gauge({ label, value, color }: { label: string; value: number | null; color?: string }) {
  return (
    <div className="ac-gauge">
      <div className="between">
        <span>{label}</span>
        <b>{value === null ? '分支未发生' : pct(value)}</b>
      </div>
      <div className="ac-track">
        <span
          style={{
            width: (value === null ? 0 : Math.max(0, Math.min(100, value * 100))) + '%',
            background: color,
          }}
        />
      </div>
    </div>
  )
}
function RangeTest() {
  const [w, set] = useState(50)
  const r = weightedRange(w)
  return (
    <>
      <Deal board="Qh 8s 6s" hero="As Qs" />
      <p>大盲的 QQ、88、66 各组合保留全部权重。降低 KQ 与 AQ 的权重，看看你的权益会在哪个区间跌破一半。</p>
      <Slide label="KQ、AQ 每组权重" value={w} unit="%" update={set} />
      <div className="ac-metrics" aria-live="polite">
        <Gauge label="对手的暗三条占比" value={r.setShare} />
        <Gauge label="你的摊牌权益" value={r.equity} color="var(--green)" />
        <small>
          等效组合为 7 + 14 × {w}% = {number(7 + (14 * w) / 100)}
          。先对两类范围分别枚举所有合法转河牌，再按组合权重合并，平局各分一半。
        </small>
      </div>
      <small>试试 25% 和 50%。这里没有计算后续下注、加注或提前弃牌。</small>
    </>
  )
}
function SizingTest() {
  const [stack, set] = useState(350),
    [n, streets] = useState(3)
  const r = geometry(stack, n)
  return (
    <>
      <p>
        起始底池 100 分。每街用同一底池比例下注，对方都跟注。改变后手与剩余街数，看看最后一注如何用完后手。
      </p>
      <Slide label="每人有效后手" value={stack} min={50} max={1000} step={25} unit=" 分" update={set} />
      <div className="ac-segment">
        {[3, 2, 1].map((i) => (
          <button key={i} aria-pressed={i === n} onClick={() => streets(i)}>
            {['', '河牌', '转牌', '翻牌'][i]}起
          </button>
        ))}
      </div>
      <div className="ac-metrics" aria-live="polite">
        <div className="between">
          <span>每街下注比例</span>
          <b>{pct(r.fraction)}</b>
        </div>
        <table>
          <thead>
            <tr>
              <th>街次</th>
              <th>下注前</th>
              <th>下注额</th>
              <th>跟注后</th>
            </tr>
          </thead>
          <tbody>
            {r.bets.map(({ pot, bet }, i) => (
              <tr key={i}>
                <th>{['翻牌', '转牌', '河牌'][3 - n + i]}</th>
                <td>{number(pot)}</td>
                <td>{number(bet)}</td>
                <td>{number(pot + 2 * bet)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <small>
          100 × (1 + 2r) 的逐街增长对应 100 × (1 + 2r)^{n} = {100 + 2 * stack}。r
          为下注比例，显示保留至多两位小数。
        </small>
      </div>
      <small>本例允许连续金额。实际账本使用整数筹码时，末街应按剩余额度调整。这里没有比较行动 EV。</small>
    </>
  )
}
function BranchTest() {
  const [strong, changeStrong] = useState(80),
    [other, changeOther] = useState(30)
  const r = updateRange(strong, other)
  return (
    <>
      <p>
        原范围为 20 组强牌和 80
        组其他牌，只有下注或过牌两种选择。把两类牌的下注频率调成相同，观察动作还能透露多少信息。
      </p>
      <Slide label="强牌下注频率" value={strong} unit="%" update={changeStrong} />
      <Slide label="其他牌下注频率" value={other} unit="%" update={changeOther} />
      <div className="ac-metrics" aria-live="polite">
        <Gauge label="下注后强牌占比" value={r.afterBet} />
        <Gauge label="过牌后强牌占比" value={r.afterCheck} color="var(--green)" />
        <small>
          下注权重 {number(r.bet)}，其中强牌 {number((20 * strong) / 100)}。过牌权重 {number(100 - r.bet)}
          ，其中强牌 {number(20 - (20 * strong) / 100)}。权重为零的分支没有可计算的条件分布。
        </small>
      </div>
      <small>均按发出新公共牌前的分类计算。发新牌后要再剔除冲突组合，并重新判断牌力。</small>
    </>
  )
}
function BluffTest() {
  const [bet, set] = useState(50),
    [air, change] = useState(1)
  const r = bluffMix(bet, air)
  return (
    <>
      <p>单挑河牌，底池 100 分，价值牌必胜且总下注，诈唬候选摊牌必输。改变候选数量，比较两种频率的分母。</p>
      <Slide label="下注额" value={bet} min={25} max={200} step={25} unit=" 分" update={set} />
      <Slide
        label="每份价值牌对应的候选"
        value={air}
        min={0.25}
        max={4}
        step={0.25}
        unit=" 份"
        update={change}
      />
      <div className="ac-metrics" aria-live="polite">
        <Gauge label="下注范围的目标诈唬占比" value={r.bluffShare} />
        {r.possible ? (
          <>
            <Gauge label="诈唬候选需下注的比例" value={r.bluffRate} color="var(--green)" />
            <Gauge label="令纯诈唬保本的跟注率" value={r.defence} color="var(--purple-ink)" />
          </>
        ) : (
          <p className="neg">
            候选不够。按无差异条件需使用候选的 {pct(r.bluffRate)}，超过
            100%。若价值牌全下此注，无法配出目标比例。
          </p>
        )}
        <small>
          要让对手跟弃无差异，每份价值需配 {number(bet / (100 + bet))} 份诈唬。这是下注额除以「底池 +
          下注额」的结果。
        </small>
      </div>
      <small>
        假设对手只能跟或弃，且对手只赢诈唬、不平局。持有慢打强牌、可加注或双方互相阻断时应另建模型。
      </small>
    </>
  )
}
export function AcademyLab({ unit }: { unit: number }) {
  const Lab = [RangeTest, SizingTest, BranchTest, BluffTest][unit]
  return <Lab />
}
export function Deal({ board, hero, opponent }: { board: string; hero?: string; opponent?: string }) {
  const display = (title: string, cards: string) => (
    <div>
      <span>{title}</span>
      <div className="pc-group">
        {cards.split(' ').map((c) => (
          <PlayingCard key={c} card={c} />
        ))}
      </div>
    </div>
  )
  return (
    <div className="ac-deal">
      {display(['', '', '', '翻牌', '转牌', '河牌'][board.split(' ').length], board)}
      {hero && display('你的底牌', hero)}
      {opponent && display('对手', opponent)}
    </div>
  )
}
const ranks = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺']
export function RiverTest({ outs }: { outs: boolean }) {
  const [river, pick] = useState('')
  const board = outs ? 'Qh 8s 6s 2c' : '9h 8h 4d 5s',
    hero = outs ? 'As Qs' : '7d 6d',
    opponent = outs ? '8d 8c' : 'Ah Kh'
  const removed = (board + ' ' + hero + ' ' + opponent).split(' ')
  const cards = deck.filter((c) => !removed.includes(c))
  const result = (hand: string) => evaluate7((board + ' ' + river + ' ' + hand).split(' '))
  const a = river ? result(hero) : 0,
    b = river ? result(opponent) : 0
  return (
    <div className="stack ac-river">
      <Deal board={board + (river ? ' ' + river : '')} hero={hero} opponent={opponent} />
      <div aria-live="polite">
        {river ? (
          <b className={a > b ? 'pos' : a < b ? 'neg' : ''}>
            你是{ranks[a >>> 26]}，对手是{ranks[b >>> 26]}。
            {a > b ? '你赢了。' : a < b ? '对手赢了。' : '平分底池。'}
          </b>
        ) : (
          <p>从 44 张合法河牌中任选一张，比较双方的最佳五张牌。可多次换牌。</p>
        )}
      </div>
      <div className="ac-cards">
        {cards.map((c) => (
          <button key={c} aria-pressed={c === river} onClick={() => pick(c)} className={'pc-' + c[1]}>
            {c[0]}
            {signs[c[1] as keyof typeof signs]}
          </button>
        ))}
      </div>
    </div>
  )
}
