import { useState } from 'react'
import { ChevronDown, Scale, SlidersHorizontal } from 'lucide-react'
import { riverModel, riverPot, riverSizes } from './river'

const pct = (share: number) => Number((share * 100).toFixed(2)) + '%'
const scenarios = [
  [10, '10%'],
  [null, '无差异点'],
  [50, '50%'],
] as const

function Split({ left, right, fraction }: { left: string; right: string; fraction: number }) {
  return (
    <div className="river-split">
      <div className="between">
        <span>
          {left} <b>{pct(fraction)}</b>
        </span>
        <span>
          {right} <b>{pct(1 - fraction)}</b>
        </span>
      </div>
      <div className="river-bar" aria-hidden="true">
        <div style={{ width: 100 * fraction + '%' }} />
      </div>
    </div>
  )
}

export function RiverLab() {
  const [bet, setBet] = useState(150)
  const [bluff, setBluff] = useState<number | null>(null)
  const r = riverModel(bet, bluff)
  const ev = r.callEV
  const q = pct(r.bluffShare)

  return (
    <div className="stack river-lab">
      <section className="card">
        <h3>
          <Scale />
          下注尺度如何影响诈唬占比？
        </h3>
        <p>单挑河牌，底池 {riverPot} 分。对手只用强牌或纯诈唬下注。你的牌能赢所有诈唬，输给所有强牌。</p>
        <div className="between river-control">
          <b>对手下注 {bet} 分</b>
          <span>底池的 {pct(bet / riverPot)}</span>
        </div>
        <input
          aria-label="对手下注分数"
          aria-valuetext={bet + ' 分，底池的 ' + pct(bet / riverPot)}
          type="range"
          min={75}
          max={600}
          step={5}
          value={bet}
          onChange={(e) => setBet(e.target.valueAsNumber)}
        />
        <div className="in-seg river-sizes" role="group" aria-label="常见下注尺度">
          {riverSizes.map(([size, label]) => (
            <button
              type="button"
              key={size}
              aria-pressed={bet === size}
              aria-label={label === '满池' ? label : label + ' 底池'}
              onClick={() => setBet(size)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="river-math">
          <div className="between">
            <b>跟注保本权益</b>
            <strong>{pct(r.breakEven)}</strong>
          </div>
          跟注 {bet} 分，最终底池 {r.finalPot} 分。
          <br />每 {r.valueWeight + r.bluffWeight} 次遇到这样的下注，抓到 {r.bluffWeight} 次诈唬就能保本。
        </div>
        <div className="between river-line">
          <b>价值牌与诈唬组合比</b>
          <strong>
            {r.valueWeight} ∶ {r.bluffWeight}
          </strong>
        </div>
        <Split left="价值牌" right="诈唬" fraction={1 - r.breakEven} />
        <p className="in-note">对手按这个比例下注时，你用抓诈牌跟注或弃牌，期望收益相同。这叫“无差异”。</p>
        <div className="river-line">
          <b>最低防守频率（MDF）</b>
        </div>
        <Split left="防守" right="弃牌" fraction={r.mdf} />
        <p className="in-note">
          对手诈唬时，冒险投入 {bet} 分去赢 {riverPot} 分。你弃牌的比例超过 {pct(r.foldThreshold)}{' '}
          时，这个诈唬就有正收益。防守频率针对整个范围。
        </p>
      </section>

      <section className="card">
        <h3>
          <SlidersHorizontal />
          对手诈唬过多或过少会怎样？
        </h3>
        <div className="between river-control">
          <b>假设对手的诈唬占比</b>
          <span>{q}</span>
        </div>
        <input
          aria-label="对手下注范围中的诈唬占比"
          aria-valuetext={bluff === null ? q + '，无差异点' : q}
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(r.bluffShare * 100)}
          onChange={(e) => setBluff(e.target.valueAsNumber)}
        />
        <div className="in-seg" role="group" aria-label="切换诈唬占比">
          {scenarios.map(([value, label]) => (
            <button type="button" key={label} aria-pressed={bluff === value} onClick={() => setBluff(value)}>
              {label}
            </button>
          ))}
        </div>
        <div className="river-math" role="status">
          <div className="between">
            <b>跟注期望收益（EV）</b>
            <strong className={ev > 0 ? 'pos' : ev < 0 ? 'neg' : ''}>
              {ev > 0 ? '+' : ev < 0 ? '−' : ''}
              {Math.abs(ev)} 分
            </strong>
          </div>
          抓到诈唬净赢 {r.reward} 分，遇到价值牌净亏 {bet} 分。
          {ev === 0
            ? '跟注与弃牌等价。'
            : '相比弃牌，每次跟注平均' + (ev > 0 ? '多赢 ' : '多亏 ') + Math.abs(ev) + ' 分。'}
        </div>
        <details className="in-drill">
          <summary>
            怎么算？哪些牌局适用？
            <ChevronDown size={18} />
          </summary>
          <p>
            跟注保本权益等于跟注额除以最终底池，即 {bet} ÷ {r.finalPot}
            。这里的抓诈牌只有在对手诈唬时才赢，因此保本权益也等于让你无差异的诈唬占比。
          </p>
          <p>
            用对手诈唬的比例乘以 {r.finalPot}，再减去跟注的 {bet} 分，就得到跟注
            EV。选择“无差异点”时，计算使用精确比例，显示最多两位小数。
          </p>
          <p>
            纯诈唬的保本弃牌率为 {bet} ÷ {r.reward}。最低防守频率等于 100% 减去这个弃牌率。
          </p>
          <p>
            本例仅允许跟注或弃牌，双方筹码足够，不抽水、不平分底池。组合数按出现频率加权。多人底池、还有后续下注或单手上限限制下注时，需重新分析。示例数值不代表实际对手的打法。
          </p>
          <a
            href="https://blog.gtowizard.com/mathematical-misconceptions-in-poker/"
            target="_blank"
            rel="noreferrer"
            className="in-link"
          >
            GTO Wizard · 赔率与防守频率（需联网）
          </a>
        </details>
      </section>
    </div>
  )
}
