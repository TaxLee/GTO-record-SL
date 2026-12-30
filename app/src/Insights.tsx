import { scrollPageTop } from './viewport'
import { Activity as EvPulse, ChevronRight as EvMore } from 'lucide-react'
import { useState, type PointerEvent } from 'react'
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  RotateCcw,
  CircleDot,
  ChevronDown,
  Clock,
  Grid3X3,
  Layers,
  Lightbulb,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react'
import { money, presets, today, type Props, type Session } from './model'
import { stats, result } from './logic'
import { matrix, seats, lessons } from './lessons'
import { beginnerLessons } from './beginnerCourse'
import { Segments } from './Segments'
import { createStudyProgress, useStudyProgress } from './studyProgress'
import { blindKey, rateLabel, rateKey, autoRule } from './stakes'
import { RiverLab } from './RiverLab'
import './insights.css'
import { Personal } from './Personal.tsx'
import { GraduationCap, MessagesSquare } from 'lucide-react'

type Report = ReturnType<typeof stats>
const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '')
const cash = (n: number) => <b className={tone(n)}>{money(n)}</b>
const compact = (n: number) => money(n).replace(/\.00$/, '')
const signed = (n: number) => <b className={tone(n)}>{compact(n)}</b>
const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return today(d)
}
const periods = ['全部', '近30天', '近90天', '本月', '自定义']
function optionsFor(rows: Session[]) {
  const prices = new Map<string, string>()
  const blinds = new Set<string>()
  for (const r of [...presets, ...rows.map((s) => s.rule)]) {
    if (r.rate) prices.set(rateKey(r), rateLabel(r))
    const pair = blindKey(r)
    if (pair) blinds.add(pair)
  }
  return {
    unitOptions: [['', '全部单价'], ...prices, ['null', '未记录单价']],
    blindOptions: [
      ['', '全部盲注'],
      ...Array.from(blinds)
        .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }))
        .map((v) => ['pair:' + v, v]),
      ['null', '未记录盲注'],
    ],
  }
}
const byBlind = (s: Session) => (blindKey(s.rule) ? 'pair:' + blindKey(s.rule) : 'null')
const capOptions = [
  ['', '全部规则'],
  ['0', '无上限'],
  ['12000', '12000 封顶'],
  ['null', '未记录规则'],
]
function Entries({ rows, open }: { rows: Session[]; open: Props['open'] }) {
  return (
    <div className="in-entries">
      {rows
        .slice()
        .reverse()
        .map((s) => {
          const n = result(s)
          return (
            <button key={s.id} onClick={() => open(s)}>
              <span>
                {s.title || (s.rule.rate ? s.rule.name : s.players ? '整桌记账' : '个人速记')}
                <small>
                  {s.date}{' '}
                  {s.players?.length && !s.me ? '· 未选「我」' : s.players && !s.closed ? '· 待核对' : ''}
                </small>
              </span>
              {n !== null ? signed(n) : <small>去补齐</small>}
            </button>
          )
        })}
    </div>
  )
}
function Plot({ report: r, open, mode }: { report: Report; open: Props['open']; mode: number }) {
  const [pick, setPick] = useState(-1)
  const points =
    mode === 0
      ? r.days.map((d) => ({ label: d.date, y: d.cumulative, rows: d.sessions }))
      : mode === 1
        ? r.entries.map((e) => ({ label: e.session.date, y: e.value, rows: [e.session] }))
        : r.months.map((m) => ({ label: m.month, y: m.total, rows: m.sessions }))
  const n = points.length
  if (!n) return null
  const chosen = pick < 0 || pick >= n ? n - 1 : pick
  const active = points[chosen]
  const top = points.reduce((v, p) => Math.max(v, p.y), 0)
  const bottom = points.reduce((v, p) => Math.min(v, p.y), 0)
  const y = (v: number) => (top === bottom ? 60 : 111 - (102 * (v - bottom)) / (top - bottom))
  const ticks = top === bottom ? [0] : Math.min(y(0) - 9, 111 - y(0)) > 16 ? [top, 0, bottom] : [top, bottom]
  const tick = (v: number) => (Math.abs(v) >= 1e6 ? +(v / 1e6).toFixed(1) + '万' : String(v / 100))
  const x = (i: number) => 6 + ((i + (mode ? 0.5 : 1)) * 308) / n
  const line = 'M6 ' + y(0) + ' ' + points.map(({ y: v }, i) => 'L' + x(i) + ' ' + y(v)).join(' ')
  function choose(e: PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const t = ((((e.clientX - rect.left) / rect.width) * 320 - 6) / 308) * n
    setPick(Math.min(n - 1, Math.max(0, Math.round(t - (mode ? 0.5 : 1)))))
  }
  return (
    <div className="in-plot">
      <div className="between">
        <span className="muted">
          {active.label} · {mode === 0 ? '累计' : mode === 1 ? '本场' : '月计'}
        </span>
        {cash(active.y)}
      </div>
      <div className="in-graph">
        <div className="in-scale">
          {ticks.map((v) => (
            <span key={v} style={{ top: (y(v) * 100) / 120 + '%' }}>
              {tick(v)}
            </span>
          ))}
        </div>
        <div className="in-canvas">
          <svg viewBox="0 0 320 120" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="curveBlue" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="var(--blue)" stopOpacity=".23" />
                <stop offset="1" stopColor="var(--blue)" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[9, 60, 111].map((a) => (
              <path key={a} d={'M6 ' + a + 'h308'} stroke="var(--edge)" strokeDasharray="4 4" />
            ))}
            <path d={'M6 ' + y(0) + 'h308'} stroke="var(--track)" />
            {mode ? (
              points.map((p, i) => (
                <rect
                  key={i}
                  x={x(i) - Math.min(12, 110 / n)}
                  y={Math.min(y(p.y), y(0))}
                  width={Math.min(24, 220 / n)}
                  height={Math.max(2, Math.abs(y(p.y) - y(0)))}
                  rx={Math.min(3, 50 / n)}
                  fill={p.y === 0 ? 'var(--muted)' : p.y > 0 ? 'var(--green)' : 'var(--red)'}
                  opacity={i === chosen ? 1 : 0.68}
                />
              ))
            ) : (
              <>
                <path d={line + 'L314 115 L6 115Z'} fill="url(#curveBlue)" />
                <path
                  d={line}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  fill="none"
                  stroke="var(--blue)"
                  strokeWidth="2.3"
                />
              </>
            )}
            <path d={'M' + x(chosen) + ' 4v112'} stroke="var(--blue)" strokeDasharray="3 3" />
            <circle cx={x(chosen)} cy={y(active.y)} r="4.6" fill="var(--blue)" stroke="var(--surface)" strokeWidth="2" />
          </svg>
          <button
            aria-label={active.label + ' ' + money(active.y) + '，左右键选择记录'}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                setPick(Math.min(n - 1, Math.max(0, chosen + (e.key === 'ArrowLeft' ? -1 : 1))))
              }
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              choose(e)
            }}
            onPointerMove={(e) => {
              if (e.buttons) choose(e)
            }}
          />
        </div>
      </div>
      <div className="between in-axis">
        <span>{mode === 0 ? '起点 · ¥0' : n > 1 ? points[0].label : '单位 · 元'}</span>
        <span>{points[n - 1].label}</span>
      </div>
      <details className="in-drill">
        <summary>
          <span>
            {mode === 0 ? '当日' : '所选'}明细 · {active.rows.length} 场
          </span>
          <ChevronDown size={17} />
        </summary>
        <Entries rows={active.rows} open={open} />
      </details>
      {mode === 2 && (
        <div className="in-months">
          {points.map((p, i) => (
            <button key={p.label} aria-pressed={chosen === i} onClick={() => setPick(i)}>
              <span>
                {p.label} · {p.rows.length} 场
              </span>
              {signed(p.y)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
function Groups({ r, open }: { r: Report; open: Props['open'] }) {
  const [group, setGroup] = useState(0)
  const byGroup = (s: Session) => {
    const { rate, cap } = s.rule
    if (group === 1) return rateLabel(s.rule)
    if (group === 3) return blindKey(s.rule) ? '盲注 ' + blindKey(s.rule) : '未记录盲注'
    if (group === 2) return capOptions.find((a) => a[0] === String(cap))?.[1] || '未记录规则'
    return !rate && cap === null
      ? '规则不完整'
      : autoRule(s.rule).name + (cap === null ? ' · 上限未记录' : '')
  }
  const groups = new Map<string, Session[]>()
  for (const e of r.entries) {
    const key = byGroup(e.session)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(e.session)
  }
  return (
    <section className="card">
      <h3>
        <Layers />
        分组对比
      </h3>
      <Segments
        items={['组合', '单价', '封顶规则', '盲注']}
        value={group}
        onSelect={setGroup}
        name="分组方式"
      />
      {[...groups].map(([name, rows]) => {
        const g = stats(rows)
        return (
          <details className="in-group" key={name}>
            <summary>
              <div className="between">
                <strong>{name}</strong>
                <span>
                  {g.count} 场 <ChevronDown size={16} />
                </span>
              </div>
              <div className="in-kpis three">
                <div>合计{signed(g.total)}</div>
                <div>场均{signed(g.mean)}</div>
                <div>中位数{signed(g.median)}</div>
              </div>
            </summary>
            <Entries rows={rows} open={open} />
          </details>
        )
      })}
      <p className="in-note">金额以元计。单价、时长、人数和记录完整性都会影响比较结果。</p>
    </section>
  )
}
function Summary({ r }: { r: Report }) {
  const best = r.wins ? r.entries.reduce((n, e) => Math.max(n, e.value), 0) : null
  const worst = r.losses ? r.entries.reduce((n, e) => Math.min(n, e.value), 0) : null
  return (
    <section className="card in-summary">
      <div className="between">
        <span>累计净盈亏</span>
        <span>{r.count} 场</span>
      </div>
      <div className="in-total">{cash(r.total)}</div>
      <div className="in-strip">
        <i style={{ flex: r.wins }} />
        <i style={{ flex: r.losses }} />
        <i style={{ flex: r.ties }} />
      </div>
      <div className="in-legend">
        <span>赢 {r.wins}</span>
        <span>输 {r.losses}</span>
        <span>平 {r.ties}</span>
      </div>
      <div className="in-kpis">
        <div>
          盈利场次占比<b>{(r.winRate * 100).toFixed(1).replace(/\.0$/, '')}%</b>
        </div>
        <div>
          按日最大回撤<b>{money(r.maxDrawdown, false)}</b>
        </div>
        <div>场均盈亏{cash(r.mean)}</div>
        <div>单场中位数{cash(r.median)}</div>
        {best !== null && <div>最大单场盈利{cash(best)}</div>}
        {worst !== null && <div>最大单场亏损{cash(worst)}</div>}
      </div>
      {r.hourly !== null && (
        <div className="in-hour">
          <Clock size={16} />
          <div>
            每小时净盈亏 {cash(r.hourly)}
            <small>
              有时长记录的 {r.timedCount} 场，共 {+(r.minutes / 60).toFixed(2)} 小时
            </small>
          </div>
        </div>
      )}
    </section>
  )
}
function Observations({ r, open }: { r: Report; open: Props['open'] }) {
  return (
    <section className="card in-observe">
      <h3>
        <Lightbulb />
        数据解读
      </h3>
      <p>
        {r.count} 场合计 {signed(r.total)}，单场中位数为 {signed(r.median)}。
      </p>
      {r.count > 1 && r.withoutBest !== null && (
        <p>
          去掉盈利最多的 1 场，剩余 {r.count - 1} 场合计 {signed(r.withoutBest)}。
        </p>
      )}
      {r.count > 1 && r.withoutWorst !== null && (
        <p>
          去掉亏损最多的 1 场，剩余 {r.count - 1} 场合计 {signed(r.withoutWorst)}。
        </p>
      )}
      {r.comparison === 'ambiguous' ? (
        <p>近 10 场与此前 10 场的分界有同日多场牌局，需补充先后顺序才能比较。</p>
      ) : (
        r.comparison && (
          <p>
            近 10 场合计 {signed(r.comparison.recent)}，此前 10 场合计 {signed(r.comparison.previous)}。
          </p>
        )
      )}
      <p className="in-note">
        只统计已记录的场次。若更容易记住大输赢，结果可能偏离真实情况。盈利场次占比的分母包括持平场次。
      </p>
      <details className="in-drill">
        <summary>
          <span>查看 {r.count} 场记录</span>
          <ChevronDown size={18} />
        </summary>
        <Entries rows={r.entries.map((e) => e.session)} open={open} />
      </details>
    </section>
  )
}

export function Stats({ data, open }: Props) {
  const [period, setPeriod] = useState(0),
    [mode, setMode] = useState(0)
  const [from, setFrom] = useState(daysAgo(29)),
    [to, setTo] = useState(today())
  const { unitOptions, blindOptions } = optionsFor(data.sessions)
  const [blind, setBlind] = useState('')
  const [unit, setUnit] = useState(''),
    [cap, setCap] = useState(''),
    [show, setShow] = useState(false)
  const start = ['', daysAgo(29), daysAgo(89), today().slice(0, 7) + '-01', from][period]
  const end = period === 0 ? '' : period === 4 ? to : today()
  const invalid = period === 4 && (!from || !to || from > to)
  const rows = data.sessions.filter(
    (s) =>
      (!start || s.date >= start) &&
      (!end || s.date <= end) &&
      (!unit || rateKey(s.rule) === unit) &&
      (!blind || byBlind(s) === blind) &&
      (!cap || String(s.rule.cap) === cap),
  )
  const r = stats(rows)
  const reset = () => {
    setPeriod(0)
    setUnit('')
    setBlind('')
    setCap('')
    setShow(false)
  }
  return (
    <div className="stack in-scope">
      <div className="in-filters">
        <Segments items={periods} name="日期范围" onSelect={setPeriod} value={period} />
        {period === 4 && (
          <div className="in-pair">
            <label>
              开始日期
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              结束日期
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
        )}
        <div className="between">
          <button className="in-link" aria-expanded={show} onClick={() => setShow(!show)}>
            <SlidersHorizontal size={16} />
            {unit || cap || blind
              ? [
                  unit && unitOptions.find((o) => o[0] === unit)?.[1],
                  cap && capOptions.find((o) => o[0] === cap)?.[1],
                  blind && (blind === 'null' ? '未记录盲注' : '盲注 ' + blind.slice(5)),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : '筛选单价、盲注和规则'}
          </button>
          {period || unit || cap || blind ? (
            <button className="in-link" onClick={reset}>
              重置
            </button>
          ) : null}
        </div>
        {show && (
          <div className="in-pair">
            <select aria-label="单价" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {unitOptions.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <select aria-label="封顶规则" value={cap} onChange={(e) => setCap(e.target.value)}>
              {capOptions.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <select
              className="full"
              aria-label="盲注"
              value={blind}
              onChange={(e) => setBlind(e.target.value)}
            >
              {blindOptions.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {invalid ? (
        <div className="card">请检查日期，开始日期应早于或等于结束日期。</div>
      ) : (
        <>
          {r.pending.length > 0 && (
            <details className="card in-drill">
              <summary>
                <span>待补齐的整桌记录 · {r.pending.length} 场</span>
                <ChevronDown size={18} />
              </summary>
              <p className="in-note">有个人速记的场次仍按速记统计。其余场次在核平并标记「我」后计入。</p>
              <Entries rows={r.pending} open={open} />
            </details>
          )}
          {!r.count ? (
            <div className="card in-empty">
              <BarChart3 size={36} />
              <h3>暂无记录</h3>
              {data.sessions.length && (unit || cap || blind || period) ? (
                <button className="secondary" onClick={reset}>
                  查看全部时间和规则
                </button>
              ) : (
                <p>记下第一场输赢后，就能在这里查看累计盈亏和个人趋势。</p>
              )}
            </div>
          ) : (
            <>
              <Summary r={r} />
              <section className="card">
                <h3>
                  <TrendingUp />
                  盈亏走势
                </h3>
                <Segments
                  items={['按日累计', '单场', '按月']}
                  value={mode}
                  onSelect={setMode}
                  name="趋势图类型"
                />
                <Plot
                  key={[mode, period, unit, cap, blind, from, to].join('/')}
                  report={r}
                  open={open}
                  mode={mode}
                />
                <p className="in-note">
                  {
                    [
                      '从零起算，同日合并。按日最大回撤为累计盈亏从高点到随后低点的最大跌幅。',
                      '按日期排列，每根柱表示一场。同日多场的排列仅供展示。',
                      '每根柱表示当月筛选范围内的净盈亏。',
                    ][mode]
                  }
                  点选图表可查明细。
                </p>
              </section>
              <Personal rows={rows} open={open} />
              <Observations r={r} open={open} />
              <Groups r={r} open={open} />
            </>
          )}
        </>
      )}
    </div>
  )
}

const topics = ['策略基础', '翻前决策', '翻后读牌', '河牌均衡']
const courseKey = 'pocket:study:answers:v1'
type Answers = Record<string, number>
function loadAnswers(raw: string | null): Answers {
  try {
    const json = JSON.parse(raw || '{}')
    const previous: Answers = {}
    for (const l of lessons) {
      const answer = json[l.quiz]
      if (Number.isInteger(answer) && l.options[answer]) previous[l.quiz] = answer
    }
    return previous
  } catch {
    return {}
  }
}
const courseProgress = createStudyProgress(courseKey, loadAnswers)
type CourseProps = { switchTo: (tab: number) => void }
function Course(props: CourseProps) {
  const { state, save, notice, blocked, revision } = useStudyProgress(courseProgress, '随堂练习')
  return (
    <>
      {notice}
      <Lessons key={revision} {...props} answers={state} save={save} blocked={blocked} />
    </>
  )
}
function Lessons({ switchTo, answers, save, blocked }: CourseProps & {
  answers: Answers
  save: (answers: Answers) => boolean
  blocked: boolean
}) {
  const [topic, setTopic] = useState(() => {
    try {
      const last = Number(localStorage.getItem('pocket:study:topic'))
      return Number.isInteger(last) && topics[last] ? last : 0
    } catch {
      return 0
    }
  })
  const [attempted, attempt] = useState<string[]>([])
  const [review, setReview] = useState<string[] | null>(null)
  const [focus, setFocus] = useState('')
  const correct = lessons.filter((l) => answers[l.quiz] === l.answer).length
  const wrong = lessons.filter((l) => answers[l.quiz] !== undefined && answers[l.quiz] !== l.answer)
  const sections = review
    ? lessons.filter((l) => review.includes(l.quiz))
    : lessons.slice(topic * 4, topic * 4 + 4)
  function changeTopic(index: number) {
    setTopic(index)
    setFocus('')
    setReview(null)
    try {
      localStorage.setItem('pocket:study:topic', String(index))
    } catch {}
  }
  function go(tab: number) {
    switchTo(tab)
    scrollPageTop()
  }
  return (
    <div className="stack course">
      <section className="card in-lessons">
        <div className="between study-title">
          <h3>
            <BookOpen />
            GTO 与实战复盘
          </h3>
          <span>
            答对 <b>{correct}</b> / {lessons.length}
          </span>
        </div>
        <div
          className="study-progress"
          role="progressbar"
          aria-label="答对题数"
          aria-valuenow={correct}
          aria-valuemin={0}
          aria-valuemax={lessons.length}
        >
          {lessons.map((l) => (
            <i
              key={l.quiz}
              className={answers[l.quiz] === l.answer ? 'good' : answers[l.quiz] !== undefined ? 'retry' : ''}
            />
          ))}
        </div>
        <Segments items={topics} value={review ? -1 : topic} onSelect={changeTopic} name="课程主题" />
        {review && (
          <div className="between study-retry">
            <b>错题重练</b>
            <button className="in-link" onClick={() => changeTopic(topic)}>
              返回课程
            </button>
          </div>
        )}
        {sections.map((l) => {
          const answer = review && !attempted.includes(l.quiz) ? undefined : answers[l.quiz]
          const done = answer === l.answer
          const show = focus === l.quiz
          const link =
            lessons.indexOf(l) === 3 ? 1 : lessons.indexOf(l) >= 12 || lessons.indexOf(l) === 1 ? 2 : 0
          return (
            <div className="in-lesson" key={l.quiz}>
              <button
                className="study-open"
                aria-expanded={show}
                onClick={() => setFocus(show ? '' : l.quiz)}
              >
                <span>
                  <strong>{l.title}</strong>
                  <small>{l.subtitle}</small>
                </span>
                {done ? (
                  <CheckCircle2 className="pos" aria-label="已答对" size={18} />
                ) : answer !== undefined ? (
                  <CircleDot className="study-wrong" aria-label="待复习" size={18} />
                ) : null}
                <ChevronDown size={18} />
              </button>
              {show && (
                <div className="study-content">
                  {l.text.map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                  <div className="in-quiz" inert={blocked}>
                    <b>随堂练习</b>
                    <p>{l.quiz}</p>
                    <Segments
                      items={l.options}
                      name="练习选项"
                      onSelect={(i) => {
                        if (!save({ ...answers, [l.quiz]: i })) return
                        if (review && !attempted.includes(l.quiz)) attempt([...attempted, l.quiz])
                      }}
                      value={answer ?? -1}
                    />
                    {answer !== undefined && (
                      <p role="status">
                        <b className={done ? 'pos' : 'neg'}>{done ? '答对了。' : '再想想。'}</b>
                        {l.why}
                      </p>
                    )}
                  </div>
                  {!!link && (
                    <button className="secondary full" onClick={() => go(link)}>
                      {link === 1 ? '查看起手牌矩阵' : '试试河牌实验'}
                    </button>
                  )}
                  <details className="in-source">
                    <summary>
                      延伸阅读（需联网）
                      <ChevronDown size={16} />
                    </summary>
                    {l.sources.map(([name, url]) => (
                      <a key={url} target="_blank" rel="noreferrer" href={url}>
                        {name}
                      </a>
                    ))}
                  </details>
                </div>
              )}
            </div>
          )
        })}
        {review && !wrong.length && sections.every((l) => answers[l.quiz] === l.answer) && (
          <p className="in-note">本轮错题已全部答对。</p>
        )}
        {Object.keys(answers).length > 0 && (
          <div className="between study-bottom">
            {!review && wrong.length > 0 ? (
              <button
                className="in-link"
                onClick={() => {
                  setReview(wrong.map((l) => l.quiz))
                  setFocus(wrong[0].quiz)
                  attempt([])
                  scrollPageTop()
                }}
              >
                重练错题（{wrong.length}）
              </button>
            ) : (
              <small>{blocked ? '进度尚未确认' : '进度保存在本机'}</small>
            )}
            <button
              className="in-link"
              disabled={blocked}
              onClick={() => {
                if (confirm('清除本机的答题记录？牌局账目不受影响。') && save({})) changeTopic(0)
              }}
            >
              <RotateCcw size={15} />
              重新练习
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
export function Learn(_props: Props & { train?: () => void; go?: (id: number, question?: string) => void }) {
  const [position, setPosition] = useState(3),
    [zoom, setZoom] = useState(false),
    [section, setSection] = useState(0)
  const [picked, setPicked] = useState('A9o')
  const selected = matrix.find((c) => c.hand === picked)!
  const seat = seats[position]
  const included = seat.open.has(selected.hand)
  return (
    <div className="stack in-scope">
      <Segments
        name="学习内容"
        items={['教程与练习', '开牌范围', '河牌实验']}
        value={section}
        onSelect={setSection}
      />
      {section === 0 && (
        <button className="ev-promo" onClick={() => _props.go?.(20)}>
          <BookOpen size={23} />
          <span>
            <b>零基础入门</b>
            <small>{beginnerLessons.length} 节短课 · 规则、牌型、位置与英文缩写</small>
          </span>
          <EvMore size={20} />
        </button>
      )}
      {section === 0 && (
        <div className="learn-pair">
          <button onClick={() => _props.go?.(14)}>
            <GraduationCap size={22} /> <b>GTO 进阶课</b>
            <span>按《现代扑克理论》练习</span>
          </button>
          <button onClick={() => _props.go?.(15)}>
            <MessagesSquare size={22} /> <b>私人教练</b>
            <span>查看个人复习计划</span>
          </button>
        </div>
      )}
      {(section === 0 || section === 1) && (
        <button className="ev-promo pf-link" onClick={() => _props.go?.(18)}>
          <Grid3X3 size={23} />
          <span>
            <b>翻前位置与范围</b>
            <small>六人桌 · 40 / 100 / 200 BB · 查看每手牌的到达权重</small>
          </span>
          <EvMore size={20} />
        </button>
      )}
      {section === 0 && (
        <button className="ev-promo" onClick={() => _props.go?.(17)}>
          <EvPulse size={23} />
          <span>
            <b>EV 实战训练</b>
            <small>按收益损失判分 · TexasSolver 与 OpenSpiel 交叉验证</small>
          </span>
          <EvMore size={20} />
        </button>
      )}
      {section === 0 && (
        <button className="ev-promo pf-link" onClick={() => _props.go?.(17, 'D100')}>
          <EvPulse size={23} />
          <span>
            <b>深筹码三街训练</b>
            <small>100 与 200 BB · 连续下注、过牌加注与河牌极化</small>
          </span>
          <EvMore size={20} />
        </button>
      )}
      {section === 0 && (
        <button className="ev-promo pf-link" onClick={() => _props.go?.(17, 'F40')}>
          <EvPulse size={23} />
          <span>
            <b>完整范围三街训练</b>
            <small>UTG 对 BB · 40 BB · 对比转河下注前后的策略</small>
          </span>
          <EvMore size={20} />
        </button>
      )}
      {_props.train && (
        <button className="hub-practice" onClick={_props.train}>
          进入 GTO 专项训练 <span>答题、解析与错题重练</span>
        </button>
      )}
      <div hidden={section !== 0}>
        <Course switchTo={setSection} />
      </div>
      <section className="card in-range" hidden={section !== 1}>
        <div className="between">
          <h3>
            <Grid3X3 />
            开池入门示例
          </h3>
          <button className="in-link" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
            {zoom ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            {zoom ? '适应屏幕' : '放大'}
          </button>
        </div>
        <p className="in-note">六人无限注 · 翻牌前首次加注（RFI）教学示例</p>
        <Segments name="开池位置" items={seats.map((s) => s.id)} value={position} onSelect={setPosition} />
        <div className="in-matrix-info">
          <b>
            {seat.name} · 开到 {seat.id === 'SB' ? 3 : 2.5} 倍大盲
          </b>
          <span>
            {seat.combos} 组合 · {(seat.combos / 13.26).toFixed(1)}%
          </span>
        </div>
        <div className={'in-viewport' + (zoom ? ' in-zoom' : '')}>
          <div className="in-matrix">
            {matrix.map((c) => (
              <button
                key={c.hand}
                aria-pressed={picked === c.hand}
                aria-label={c.hand + ' ' + c.kind + ' ' + (seat.open.has(c.hand) ? '加注' : '弃牌')}
                onClick={() => setPicked(c.hand)}
                className={seat.open.has(c.hand) ? 'is-open' : ''}
              >
                {c.hand}
              </button>
            ))}
          </div>
        </div>
        <div className="in-matrix-key">
          <span>加注</span>
          <span>弃牌</span>
          <small>{zoom ? '可左右滑动' : '点选任意手牌'}</small>
        </div>
        <div className="in-picked" aria-live="polite">
          <div className="between">
            <strong>{selected.hand}</strong>
            <span>
              {selected.kind} · {selected.combos} 种组合
            </span>
            <b>{included ? '加注' : '弃牌'}</b>
          </div>
          <div className="in-seat-compare">
            {seats.map((s) => (
              <span key={s.id}>
                {s.id}
                <b className={s.open.has(selected.hand) ? 'is-open' : ''}>
                  {s.open.has(selected.hand) ? '加注' : '弃牌'}
                </b>
              </span>
            ))}
          </div>
        </div>
        <p>{seat.hint}</p>
        <p className="in-note">对角线是对子，右上角的 s 表示同花，左下角的 o 表示非同花。T 代表 10。</p>
        <details className="in-drill" open>
          <summary>
            <span>适用条件与局限</span>
            <ChevronDown size={18} />
          </summary>
          <p>
            小盲 0.5，大盲 1，有效筹码为 100
            个大盲。无前注、无抽水、无额外强制盲注。只适用于前面所有人都弃牌，或枪口位第一个行动的情景。大盲前若所有人都弃牌，牌局已经结束。
          </p>
          <p>
            本例只设加注和弃牌两种选择，未使用求解器验证。百分比按 1326
            种组合计算，不能当作单手牌的加注概率，也不代表 12000 分封顶局的均衡策略。
          </p>
        </details>
      </section>
      <div hidden={section !== 2}>
        <RiverLab />
      </div>
    </div>
  )
}
