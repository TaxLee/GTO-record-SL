import { scrollPageTop } from './viewport'
import { useState, useRef } from 'react'
import {
  BookOpen,
  ChartNoAxesCombined,
  Check,
  CircleCheck,
  CircleX,
  Layers,
  List,
  RotateCcw,
  SlidersHorizontal,
  Split,
  Target,
} from 'lucide-react'
import { academyCases, units, type AcademyCase } from './academyCases'
import {
  academyOptionOrder,
  academyQuestions,
  summarizeAcademy,
  beginAcademy,
  answerCoach,
  markAcademy,
  advanceAcademy,
  findQuestion,
  type AcademyState,
} from './academyEngine'
import { academyProgress, useStudyProgress } from './studyProgress'
import { AcademyLab, Deal, RiverTest } from './AcademyLab'
import './academy.css'
const unitIcons = [Layers, ChartNoAxesCombined, Split, Target]
const routes = [11, 16, 16, 13]
const tools = ['Equity 计算器', '多街实验室', '多街实验室', '河牌求解器']
const caseQuestions = (item: AcademyCase) => academyQuestions.filter((q) => q.item === item)
type View = 'home' | 'practice' | 'results' | 'lab'
type Props = { go: (id: number) => void; initialQuestion?: string }
type Round = NonNullable<AcademyState['round']>
export function Academy(props: Props) {
  const { state, save, notice, blocked, revision } = useStudyProgress(academyProgress, '进阶课')
  return (
    <>
      {notice}
      <Course key={revision} {...props} state={state} save={save} blocked={blocked} />
    </>
  )
}
function Course({ go, initialQuestion, state, save, blocked }: Props & {
  state: AcademyState
  save: (next: AcademyState) => boolean
  blocked: boolean
}) {
  const [coach, setCoach] = useState(() =>
    initialQuestion ? beginAcademy({ answers: {} }, [initialQuestion], true).round : undefined,
  )
  const [view, change] = useState<View>(coach ? 'practice' : 'home')
  const [report, show] = useState<Round>()
  const [lab, selectLab] = useState(0)
  const summary = summarizeAcademy(state)
  const feedback = useRef<HTMLDivElement>(null)
  const r = coach ?? state.round
  const question = r && findQuestion(r.ids[r.cursor])
  const focus =
    question ??
    academyQuestions.find((q) => !state.answers[q.id]) ??
    academyQuestions.find((q) => !state.answers[q.id].correct) ??
    academyQuestions[0]
  const [active, setActive] = useState(focus.item.unit)
  function navigate(page: View) {
    if (page === 'home') setCoach(undefined)
    change(page)
    scrollPageTop()
  }
  function start(item: AcademyCase) {
    if (state.round && !window.confirm('开始新案例将替换当前轮次，保留已答记录。继续吗？')) return
    const next = beginAcademy(state, caseQuestions(item).map((q) => q.id))
    if (!save(next)) return
    setActive(item.unit)
    navigate('practice')
  }
  function retry(ids: string[]) {
    if (coach) setCoach(beginAcademy({ answers: {} }, ids, true).round)
    else {
      if (state.round && !window.confirm('重练将替换当前轮次，保留已答记录。继续吗？')) return
      if (!save(beginAcademy(state, ids, true))) return
    }
    navigate('practice')
  }
  function choose(choice: number) {
    if (coach) {
      const result = answerCoach(state, coach, choice)
      if (!result || !save(result.progress)) return
      setCoach(result.round)
    } else {
      const next = markAcademy(state, choice)
      if (next === state || !save(next)) return
    }
    window.requestAnimationFrame(() => feedback.current?.scrollIntoView?.({ block: 'nearest' }))
  }
  function advance() {
    if (!r) return
    if (coach) {
      show(coach)
      navigate('results')
      return
    }
    const next = advanceAcademy(state)
    if (!save(next)) return
    if (!next.round) show(r)
    navigate(next.round ? 'practice' : 'results')
  }
  function openLab(unit: number) {
    selectLab(unit)
    navigate('lab')
  }
  function home() {
    const ongoing = question && r
    const allDone = summary.mastered === summary.total
    const Icon = unitIcons[active]
    return (
      <>
        <section className="ac-cover">
          <div className="between">
            <span>现代扑克理论 · 进阶</span>
            <span>
              已答对 {summary.mastered} / {summary.total}
            </span>
          </div>
          <div className="ac-track">
            <span style={{ width: (100 * summary.mastered) / summary.total + '%' }} />
          </div>
          <h2>{allDone && !ongoing ? '全部案例已答对' : focus.item.title}</h2>
          <p>
            {ongoing
              ? (r.retry ? '错题重练' : '案例练习') + ' · 第 ' + (r.cursor + 1) + ' / ' + r.ids.length + ' 题'
              : allDone
                ? '任选下方案例复习，或调整实验参数。'
                : units[focus.item.unit].name + ' · ' + focus.item.focus}
          </p>
          <div className="ac-actions">
            <button className="primary" onClick={() => (ongoing ? navigate('practice') : start(focus.item))}>
              {ongoing ? '继续练习' : allDone ? '从头复习' : summary.seen ? '进入案例' : '开始第一课'}
            </button>
            {summary.missed.length > 0 && (
              <button className="ac-retry" onClick={() => retry(summary.missed.map((m) => m.id))}>
                <RotateCcw size={16} />
                错题 {summary.missed.length}
              </button>
            )}
          </div>
        </section>
        <section className="card stack">
          <div className="between">
            <h3>课程目录</h3>
            <small>
              {academyCases.length} 个案例 · {units.length} 个实验
            </small>
          </div>
          <div className="ac-units">
            {units.map((u, i) => (
              <button key={u.name} aria-pressed={active === i} onClick={() => setActive(i)}>
                {u.name}
              </button>
            ))}
          </div>
          <div className="ac-focus">
            <Icon size={20} />
            <p>{units[active].intro}</p>
          </div>
          <div className="ac-list">
            {academyCases
              .filter((item) => item.unit === active)
              .map((item) => {
                const qs = caseQuestions(item)
                const count = qs.filter((q) => state.answers[q.id]?.correct).length
                const pending = qs.some((q) => state.answers[q.id]?.correct === false)
                return (
                  <button
                    key={item.id}
                    onClick={() =>
                      ongoing && !r.retry && item === focus.item ? navigate('practice') : start(item)
                    }
                  >
                    <span>
                      <b>{item.title}</b>
                      <small>{item.focus}</small>
                    </span>
                    <span className={pending ? 'neg' : count === qs.length ? 'pos' : ''}>
                      {count === qs.length ? (
                        <CircleCheck size={20} />
                      ) : pending ? (
                        '待复习'
                      ) : (
                        count + ' / ' + qs.length
                      )}
                    </span>
                  </button>
                )
              })}
          </div>
          <button className="secondary" onClick={() => openLab(active)}>
            <SlidersHorizontal size={18} />
            实验 · {units[active].lab}
          </button>
        </section>
        <section className="card stack">
          <div className="between">
            <h3>本机练习记录</h3>
            <small>
              累计答对 {summary.hits} / {summary.seen} 次
            </small>
          </div>
          {summary.missed.length > 0 && (
            <div className="ac-list">
              {summary.missed.map((m) => (
                <button key={m.id} onClick={() => retry([m.id])}>
                  <span>
                    <b>{m.title}</b>
                    <small>{m.question}</small>
                  </span>
                  <span className="neg">重练</span>
                </button>
              ))}
            </div>
          )}
          <button className="secondary" onClick={() => go(17)}>
            用双引擎策略练习 EV 决策
          </button>
          <small>进度按每题最近一次作答计算，答对后移出错题。打开新案例会替换当前练习，保留已答记录。</small>
          <details>
            <summary>教材与判分依据</summary>
            <p>
              按 Michael Acevedo《现代扑克理论》中文自用译本 1.0 的主题编排。各课页码按 PDF
              文件计数，正文页码需减 13。除注明原书例题外，均按题设推导或枚举，不代表求解器的推荐动作。
            </p>
            <p>单挑题默认无抽水，下注额使用筹码分。暂不考虑未写明的未来行动。练习只在本机保存。</p>
          </details>
          <button className="link" onClick={() => go(12)}>
            打开 GTO 专项训练
          </button>
        </section>
      </>
    )
  }
  function practice() {
    if (!r || !question) return home()
    const q = question,
      item = q.item,
      answer = r.choices[r.cursor],
      done = answer !== undefined,
      correct = answer === q.solution
    const last = r.cursor === r.ids.length - 1
    const order = academyOptionOrder(q.id, Math.max(0, (state.answers[q.id]?.seen ?? 0) - Number(done)))
    return (
      <section className="card stack ac-question" key={q.id}>
        <div className="between">
          <span>
            {r.retry ? (coach ? '教练选题' : '错题重练') : units[item.unit].name} · {r.cursor + 1} /{' '}
            {r.ids.length}
          </span>
          <button className="link" onClick={() => navigate('home')}>
            <List size={17} />
            课程目录
          </button>
        </div>
        <h2>{item.title}</h2>
        <details open={!r.retry && r.cursor === 0}>
          <summary>
            <BookOpen size={17} /> {item.focus}
          </summary>
          <p>{item.principle}</p>
        </details>
        <Deal board={q.board} hero={item.hero} />
        <p>{q.situation}</p>
        <h3>{q.question}</h3>
        <div className="ac-options">
          {order.map((i, position) => {
            const option = q.options[i]
            const right = done && i === q.solution,
              wrong = done && !right && i === answer
            return (
              <button
                className={right ? 'ac-correct' : wrong ? 'ac-wrong' : ''}
                key={i}
                disabled={done}
                onClick={() => choose(i)}
              >
                <span>{right ? <Check size={18} /> : wrong ? <CircleX size={18} /> : 'ABC'[position]}</span>
                {option}
              </button>
            )
          })}
        </div>
        {done && (
          <div className="stack" ref={feedback}>
            <div className="ac-note" role="status">
              <b className={correct ? 'pos' : 'neg'}>
                {correct ? '答对了' : '已加入错题'} · {q.options[q.solution]}
              </b>
              <p>{q.why}</p>
              <small>《现代扑克理论》{item.source}</small>
            </div>
            <button className="primary" onClick={advance}>
              {last ? '查看本轮结果' : '下一题'}
            </button>
            {(item.id === 'outs' || item.id === 'straight') && q.index > 0 && (
              <details>
                <summary>试发河牌，验证摊牌结果</summary>
                <RiverTest outs={item.id === 'outs'} />
              </details>
            )}
          </div>
        )}
        {!done && (
          <small>
            按题设选择一项。{r.retry ? '答对本题后会从错题中移除。' : '可随时回到目录，稍后继续。'}
          </small>
        )}
      </section>
    )
  }
  function results() {
    if (!report) return home()
    const qs = report.ids.map((id) => findQuestion(id)!)
    const missed = qs.filter((q, i) => q.solution !== report.choices[i])
    const item = qs[0].item
    const next = academyCases[academyCases.indexOf(item) + 1]
    return (
      <section className="card stack">
        <div className="between">
          <h2>
            答对 {qs.length - missed.length} / {qs.length} 题
          </h2>
          <button className="link" onClick={() => navigate('home')}>
            课程目录
          </button>
        </div>
        {qs.map((q, i) => (
          <details key={q.id} open={missed.includes(q)}>
            <summary>
              {missed.includes(q) ? (
                <CircleX size={18} className="neg" />
              ) : (
                <CircleCheck size={18} className="pos" />
              )}
              {q.question}
            </summary>
            <p>{q.situation}</p>
            <p>
              你选了「{q.options[report.choices[i]]}」。正确选项为「{q.options[q.solution]}」。
            </p>
            <p>{q.why}</p>
            <small>{q.item.source}</small>
          </details>
        ))}
        {missed.length > 0 && (
          <button className="primary" onClick={() => retry(missed.map((q) => q.id))}>
            <RotateCcw size={18} />
            重练这 {missed.length} 题
          </button>
        )}
        {!report.retry && next && (
          <button className={missed.length ? 'secondary' : 'primary'} onClick={() => start(next)}>
            下一课 · {next.title}
          </button>
        )}
        {!report.retry && (
          <button className="secondary" onClick={() => openLab(item.unit)}>
            <SlidersHorizontal size={18} />
            实验 · {units[item.unit].lab}
          </button>
        )}
        <button className="link" onClick={() => navigate('home')}>
          返回课程目录
        </button>
      </section>
    )
  }
  return (
    <div className="academy stack" inert={blocked}>
      {view === 'home' ? (
        home()
      ) : view === 'practice' ? (
        practice()
      ) : view === 'results' ? (
        results()
      ) : (
        <section className="card stack">
          <div className="between">
            <span>{units[lab].name} · 实验</span>
            <button className="link" onClick={() => navigate('home')}>
              <List size={17} />
              课程目录
            </button>
          </div>
          <h2>{units[lab].lab}</h2>
          <AcademyLab unit={lab} />
          <button className="secondary" onClick={() => go(routes[lab])}>
            打开{tools[lab]}
          </button>
          <button className="link" onClick={() => navigate('home')}>
            返回课程目录
          </button>
        </section>
      )}
    </div>
  )
}
