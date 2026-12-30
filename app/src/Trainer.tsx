import { useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleX,
  Grid2X2,
  Minus,
  Pause,
  Plus,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { PlayingCard } from './CardUI'
import {
  beginTraining,
  chooseAnswer,
  clearTraining,
  drill,
  nextDrill,
  readTraining,
  topics,
  trainingKey,
  type Drill,
  type Mode,
  type Training,
} from './trainerEngine'

const icons = [Grid2X2, Calculator, ScanEye, SlidersHorizontal]
const label = (mode: Mode) =>
  mode === 'retry' ? '错题重练' : mode === 'mixed' ? '综合训练' : topics[mode].title
const rate = (hits: number, seen: number) => (seen ? Math.round((100 * hits) / seen) + '%' : '—')
function load() {
  try {
    return readTraining(localStorage.getItem(trainingKey))
  } catch {
    return clearTraining()
  }
}

function Deal({ q }: { q: Drill }) {
  return (
    <>
      <div className="tr-table">
        {q.hero && (
          <div className="tr-deal">
            {q.board && (
              <div>
                <small>公共牌</small>
                <div>
                  {q.board.map((c) => (
                    <PlayingCard key={c} card={c} />
                  ))}
                </div>
              </div>
            )}
            <div>
              <small>你的底牌</small>
              <div>
                {q.hero.map((c) => (
                  <PlayingCard key={c} card={c} />
                ))}
              </div>
            </div>
          </div>
        )}
        <dl className="tr-facts">
          {q.facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p>{q.context}</p>
      <b>{q.question}</b>
    </>
  )
}

function Dial({ q, chosen, select }: { q: Drill; chosen?: number; select: (n: number) => void }) {
  const [freq, setFreq] = useState(50)
  const value = chosen ?? freq
  const done = chosen !== undefined
  return (
    <div className="tr-dial">
      <div className="between">
        <span>{q.dial}频率</span>
        <strong>{value}%</strong>
      </div>
      <div className="row">
        <button aria-label="减少一个百分点" disabled={done || !value} onClick={() => setFreq(value - 1)}>
          <Minus size={17} />
        </button>
        <input
          aria-label={q.dial + '频率'}
          aria-valuetext={value + '%'}
          type="range"
          min="0"
          max="100"
          step="1"
          disabled={done}
          value={value}
          onChange={(e) => setFreq(e.target.valueAsNumber)}
        />
        <button
          aria-label="增加一个百分点"
          disabled={done || value === 100}
          onClick={() => setFreq(value + 1)}
        >
          <Plus size={17} />
        </button>
      </div>
      {!done && (
        <>
          <small>按最接近的整数百分比作答。</small>
          <button className="primary full" onClick={() => select(value)}>
            提交频率
          </button>
        </>
      )}
    </div>
  )
}

function Feedback({ q, chosen }: { q: Drill; chosen: number }) {
  const right = chosen === q.correct
  const delta = chosen - q.correct
  let adjustment = right ? '' : (q.pitfalls?.[q.options[chosen]] ?? '')
  if (!right && q.dial) {
    adjustment =
      q.dial === '防守'
        ? delta < 0
          ? '防守过少，纯诈唬能直接获利。'
          : '防守过多，纯诈唬的收益为负。'
        : delta < 0
          ? '诈唬不足，抓诈牌应当弃牌。'
          : '诈唬过多，抓诈牌跟注有利。'
  }
  return (
    <div className="tr-feedback">
      <b className={'row ' + (right ? 'pos' : 'neg')}>
        {right ? <CircleCheck size={20} /> : <CircleX size={20} />}
        {right ? '回答正确' : '你选了 ' + q.options[chosen]} · {q.dial ? '目标' : '答案'}{' '}
        {q.options[q.correct]}
      </b>
      <p>
        {adjustment}
        {q.reason}
      </p>
      <small>{q.lesson}</small>
    </div>
  )
}

function Results({ state, home, start }: { state: Training; home: () => void; start: (mode: Mode) => void }) {
  const r = state.round!
  const qs = r.items.map(drill)
  const score = qs.filter((q, i) => q.correct === r.choices[i]).length
  return (
    <>
      <section className="card stack">
        <div className="between">
          <h3>{label(r.mode)}完成</h3>
          <button className="link" onClick={home}>
            返回训练
          </button>
        </div>
        <div className="tr-score">
          <strong>{rate(score, qs.length)}</strong>
          <p>
            本轮答对 {score} / {qs.length} 题
          </p>
        </div>
        {state.missed.length > 0 && (
          <button className="primary" onClick={() => start('retry')}>
            <RotateCcw size={17} />
            重练错题 · {Math.min(8, state.missed.length)} 题
          </button>
        )}
        <button
          className={state.missed.length ? 'secondary' : 'primary'}
          onClick={() => start(r.mode === 'retry' ? 'mixed' : r.mode)}
        >
          {r.mode === 'retry' ? '开始综合训练' : '再练一轮'}
          <ArrowRight size={17} />
        </button>
      </section>
      <section className="card tr-review">
        <h3>逐题回看</h3>
        {qs.map((q, i) => {
          const ok = q.correct === r.choices[i]
          return (
            <details key={i}>
              <summary>
                {ok ? (
                  <CircleCheck size={18} className="pos" aria-label="答对" />
                ) : (
                  <CircleX size={18} className="neg" aria-label="答错" />
                )}
                {i + 1}. {q.title}
                <ChevronDown size={18} />
              </summary>
              <div className="stack tr-question">
                <small>{q.scene}</small>
                <Deal q={q} />
                <Feedback q={q} chosen={r.choices[i]} />
              </div>
            </details>
          )
        })}
      </section>
    </>
  )
}

export function Trainer({ ev }: { ev?: () => void } = {}) {
  const [state, setState] = useState(load)
  const [active, setActive] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const r = state.round
  const unfinished = r && r.index < r.items.length
  const seen = state.counts.reduce((sum, c) => sum + c.seen, 0)
  const hits = state.counts.reduce((sum, c) => sum + c.hits, 0)
  const remaining = state.missed.length
  function save(next: Training) {
    setState(next)
    try {
      localStorage.setItem(trainingKey, JSON.stringify(next))
      setSaveError(false)
    } catch {
      setSaveError(true)
    }
  }
  function move(on: boolean) {
    setActive(on)
    // Keep the parent page header visible unless the training panel has scrolled away.
    if (top.current && top.current.getBoundingClientRect().top < 0)
      top.current.scrollIntoView?.({ block: 'start' })
  }
  function start(mode: Mode) {
    if (unfinished && !window.confirm('开始新一轮将替换未完成的题目。已答成绩和错题仍然保留，继续吗？'))
      return
    save(beginTraining(state, mode))
    move(true)
  }
  function answer(n: number) {
    save(chooseAnswer(state, n))
    window.requestAnimationFrame?.(() =>
      top.current?.querySelector('.tr-next')?.scrollIntoView?.({ block: 'nearest' }),
    )
  }
  function question(round: NonNullable<Training['round']>) {
    const { index, items, choices } = round
    const key = items[index]
    const q = drill(key)
    const chosen = choices[index]
    const done = chosen !== undefined
    return (
      <section className="card stack tr-question" key={index}>
        <div>
          <div className="between">
            <b>
              {label(round.mode)} · {index + 1} / {items.length}
            </b>
            <button className="link" onClick={() => move(false)}>
              <Pause size={15} />
              暂停
            </button>
          </div>
          <div className="tr-progress" aria-hidden="true">
            {items.map((k, i) => (
              <span
                key={i}
                className={
                  i < choices.length
                    ? choices[i] === drill(k).correct
                      ? 'is-good'
                      : 'is-bad'
                    : index === i
                      ? 'is-current'
                      : ''
                }
              />
            ))}
          </div>
        </div>
        <div>
          <small>{q.scene}</small>
          <h3>{q.title}</h3>
        </div>
        <Deal q={q} />
        {q.dial ? (
          <Dial q={q} chosen={chosen} select={answer} />
        ) : (
          <div className="tr-answers">
            {q.options.map((name, i) => {
              const correct = done && i === q.correct
              const wrong = done && !correct && i === chosen
              return (
                <button
                  key={name}
                  disabled={done}
                  className={correct ? 'is-good' : wrong ? 'is-bad' : ''}
                  onClick={() => answer(i)}
                >
                  {correct ? <Check size={16} /> : wrong ? <X size={16} /> : null}
                  {name}
                </button>
              )
            })}
          </div>
        )}
        {done && (
          <div className="stack" role="status">
            <Feedback q={q} chosen={chosen} />
            <button
              className="primary tr-next"
              onClick={() => {
                save(nextDrill(state))
                move(true)
              }}
            >
              {index === items.length - 1 ? '查看本轮结果' : '下一题'}
              <ArrowRight size={18} />
            </button>
          </div>
        )}
      </section>
    )
  }
  function dashboard() {
    return (
      <>
        {ev && (
          <button className="ev-promo" onClick={() => ev()}>
            <Activity size={23} />
            <span>
              <b>EV 实战训练</b>
              <small>按收益损失判分 · TexasSolver 与 OpenSpiel 交叉验证</small>
            </span>
            <ChevronRight size={20} />
          </button>
        )}
        <section className="tr-hero">
          <div className="tr-fan" aria-hidden="true">
            <PlayingCard card="As" />
            <PlayingCard card="Qh" />
          </div>
          <small>
            累计 {seen} 题 · 正确率 {rate(hits, seen)}
          </small>
          <h2>{unfinished ? label(r.mode) : '综合训练'}</h2>
          <p>
            {unfinished ? '已答 ' + r.choices.length + ' / ' + r.items.length + ' 题' : '4 个专项，每轮 8 题'}
          </p>
          <button onClick={unfinished ? () => move(true) : () => start('mixed')}>
            {unfinished ? '继续训练' : '开始综合训练'}
            <ArrowRight size={17} />
          </button>
        </section>
        <div className="between">
          <h3>专项训练</h3>
          <small>每轮 6 题</small>
        </div>
        <div className="tr-topics">
          {topics.map((t, i) => {
            const c = state.counts[i]
            const Icon = icons[i]
            return (
              <button className="card" key={t.title} onClick={() => start(i)}>
                <span className="between">
                  <span className="tr-icon">
                    <Icon size={19} />
                  </span>
                  <ChevronRight size={17} />
                </span>
                <b>{t.title}</b>
                <small>{t.hint}</small>
                <span className="tr-history">
                  {c.seen ? '答对 ' + c.hits + ' / ' + c.seen + ' 题' : '尚未练习'}
                </span>
              </button>
            )
          })}
        </div>
        <section className="card tr-log">
          <button className="between" disabled={!remaining} onClick={() => start('retry')}>
            <span className="row">
              <RotateCcw size={18} />
              错题重练
            </span>
            <small>
              {remaining ? remaining + ' 题待复习' : '暂无错题'}
              <ChevronRight size={16} />
            </small>
          </button>
          {r && !unfinished && (
            <button className="between" onClick={() => move(true)}>
              回看上一轮
              <small>
                {label(r.mode)}
                <ChevronRight size={16} />
              </small>
            </button>
          )}
          {unfinished && (
            <button className="between" onClick={() => start('mixed')}>
              开始新一轮综合训练
              <ChevronRight size={16} />
            </button>
          )}
        </section>
        <small className="tr-note">
          翻前开池题采用教学范围，其余题按题设推导。结果仅适用于给定模型。错题在本机保留最近 100
          道，每次最多重练 8 道。重练答对即移除，不计入累计成绩。
        </small>
        {(seen > 0 || r) && (
          <button
            className="link tr-reset"
            onClick={() => {
              if (window.confirm('清空本机的专项训练成绩、进度和错题？此操作无法撤销。'))
                save(clearTraining())
            }}
          >
            清空训练记录
          </button>
        )}
      </>
    )
  }
  return (
    <div ref={top} className="stack tr-root">
      {saveError && (
        <small role="alert" className="neg">
          无法保存到本机，离开本页可能丢失进度。
        </small>
      )}
      {active && r ? (
        unfinished ? (
          question(r)
        ) : (
          <Results state={state} home={() => move(false)} start={start} />
        )
      ) : (
        dashboard()
      )}
    </div>
  )
}
