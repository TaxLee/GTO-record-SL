import { ChevronDown } from 'lucide-react'
import type { Session } from './model'
import { personalStats } from './personal'

const label = (n: number | null, signed = true) => {
  if (n === null) return '—'
  const x = Math.abs(n)
  const sign = n < 0 ? '−' : n > 0 && signed ? '+' : ''
  return sign + (x > 0 && x < 0.005 ? '<0.01' : x.toLocaleString('zh-CN', { maximumFractionDigits: 2 }))
}
const tint = (n: number) => (n < 0 ? 'neg' : n > 0 ? 'pos' : '')
type Props = { rows: Session[]; open: (s: Session) => void }

export function Personal({ rows, open }: Props) {
  const r = personalStats(rows)
  if (!r.eligible) return null
  const scale = Math.max(1e-10, ...r.recent.days.map((d) => Math.abs(d.total)))
  return (
    <details className="card ps-bb">
      <summary>
        <div>
          按大盲看结果
          <small>
            可换算 {r.count} / {r.eligible} 场
          </small>
        </div>
        {!!r.count && <b className={tint(r.total)}>{label(r.total)} BB</b>}
        <ChevronDown size={18} />
      </summary>
      {!!r.count && (
        <>
          <div className="ps-metrics">
            <span>
              场均 BB<b>{label(r.mean)}</b>
            </span>
            <span>
              单场标准差
              <b>
                {label(r.sd, false)}
                {r.sd !== null ? ' BB' : ''}
              </b>
            </span>
          </div>
          <div className="ps-recent">
            <div className="between">
              <strong>最近可换算的 {r.recent.count} 场</strong>
              <b className={tint(r.recent.total)}>{label(r.recent.total)} BB</b>
            </div>
            {r.recent.days.map((d) => (
              <div className="ps-day" key={d.date}>
                <small>
                  {d.date.slice(2).replaceAll('-', '/')} · {d.count} 场
                </small>
                <div aria-hidden>
                  <i
                    style={{
                      width: (Math.abs(d.total) / scale) * 50 + '%',
                      ...(d.total < 0 ? { right: '50%', background: 'var(--red)' } : { left: '50%' }),
                    }}
                  />
                </div>
                <b className={tint(d.total)}>{label(d.total)}</b>
              </div>
            ))}
            <small>
              按日合并，单位为 BB。{r.recent.count > 5 ? '近 5 场的起始日有多场，已一并纳入。' : ''}
            </small>
          </div>
          <div className="ps-groups">
            <div className="ps-row">
              <span>盲注</span>
              <span>场次</span>
              <span>合计 BB</span>
              <span>场均 BB</span>
            </div>
            {r.groups.map((g) => (
              <details key={g.blind}>
                <summary>
                  <span className="ps-row">
                    <b>{g.blind}</b>
                    <span>{g.count}</span>
                    <b className={tint(g.total)}>{label(g.total)}</b>
                    <span>{label(g.mean)}</span>
                  </span>
                  <ChevronDown size={16} />
                </summary>
                {[...g.items].reverse().map(({ session, value, source }) => (
                  <button key={session.id} onClick={() => open(session)}>
                    <span>
                      {session.title || session.date}
                      <small>
                        {session.title ? session.date + ' · ' : ''}
                        {source} ·{' '}
                        {session.rule.cap === null ? '上限未记' : session.rule.cap ? '封顶' : '无上限'}
                      </small>
                    </span>
                    <b className={tint(value)}>{label(value)} BB</b>
                  </button>
                ))}
              </details>
            ))}
          </div>
          <p className="in-note">
            逐场用净筹码除以当局大盲。现金速记按当局比例换算。整桌未核平时保留原速记。标准差按样本计算，至少需两场。各场时长和规则可能不同，场均值不能换算成每百手表现。
          </p>
        </>
      )}
      {!!r.excluded.length && (
        <details className="ps-excluded" open={!r.count}>
          <summary>
            未计入的 {r.excluded.length} 场<ChevronDown size={16} />
          </summary>
          {r.excluded.map(({ session, reason }) => (
            <button key={session.id} onClick={() => open(session)}>
              <span>
                {session.title || session.date}
                {session.title && <small>{session.date}</small>}
              </span>
              <small>{reason}</small>
            </button>
          ))}
        </details>
      )}
    </details>
  )
}
