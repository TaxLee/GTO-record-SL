import { useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, CircleDot, ExternalLink, RotateCcw, Search } from 'lucide-react'
import { Segments } from './Segments'
import { BeginnerExample } from './BeginnerExamples'
import {
  beginnerKey,
  beginnerLessons as lessons,
  findTerms,
  readBeginner,
  type BeginnerProgress,
} from './beginnerCourse'
import { scrollPageTop } from './viewport'
import { createStudyProgress, useStudyProgress } from './studyProgress'
import './beginner.css'

function Glossary() {
  const [query, setQuery] = useState('')
  const results = findTerms(query)
  return (
    <section className="card basic-glossary">
      <label>
        <Search size={18} />
        <input
          type="search"
          aria-label="搜索中文、英文或缩写"
          placeholder="搜索中文、英文或缩写，如 BTN"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {!results.length && <p role="status">没有找到这个词。试试“庄位”或“Button”。</p>}
      {results.map(({ group, terms }) => (
        <div key={group}>
          <h3>{group}</h3>
          <dl className="basic-lines">
            {terms.map(({ name, short, english, meaning }) => (
              <div key={english}>
                <dt>
                  {short && <b>{short} </b>}{name}
                  <small lang="en">{english}</small>
                </dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  )
}

const store = createStudyProgress(beginnerKey, readBeginner)

export function Beginner({ back }: { back: () => void }) {
  const progress = useStudyProgress(store, '零基础入门')
  return <Course key={progress.revision} back={back} progress={progress} />
}

function Course({ back, progress }: {
  back: () => void
  progress: ReturnType<typeof useStudyProgress<BeginnerProgress>>
}) {
  const { state, status, blocked, notice } = progress
  const readOnly = status === 'conflict' || status === 'unavailable'
  const [preview, setPreview] = useState<string>()
  const [view, select] = useState(0)
  const [review, setReview] = useState(false)
  const current = preview ?? state.current
  const { answers } = state
  const index = lessons.findIndex((item) => item.id === current)
  const lesson = lessons[index]
  const choice = answers[current]
  const passed = (item: typeof lesson) => answers[item.id] === item.answer
  const correct = lessons.filter(passed).length
  const practiceRemaining = review || index === lessons.length - 1
  const next = practiceRemaining
    ? lessons.find((item) => item !== lesson && !passed(item))
    : lessons[index + 1]

  function save(next: BeginnerProgress) {
    return status === 'failed' ? store.editFailed(state, next) : progress.save(next)
  }
  function show(tab: number) {
    select(tab)
    scrollPageTop()
  }
  function open(id: string, retry = false) {
    if (readOnly) setPreview(id)
    else if (!save({ current: id, answers })) return
    setReview(retry)
    show(0)
  }
  function restart() {
    if (!confirm('清除入门课的答题记录，从第一课开始？其他课程和账本不受影响。')) return
    if (!progress.save(readBeginner(null))) return
    setReview(false)
    show(0)
  }

  return (
    <div className={'stack in-scope basic' + (view === 2 ? ' basic-lookup' : '')}>
      <Segments items={['当前课程', '课程目录', '术语速查']} name="入门学习" value={view} onSelect={show} />
      {notice}
      {status === 'failed' && <small role="status">暂时无法保存到本机。可以继续答题，重试时会一起保存。</small>}
      {view === 2 && <Glossary />}
      <section className="card" hidden={view === 2} inert={status === 'saving'}>
        <div className="between study-title">
          <h2 aria-live="polite">{view === 0 ? lesson.title : '课程目录'}</h2>
          <span>{view === 0 ? `第 ${index + 1} / ${lessons.length} 课` : `答对 ${correct} / ${lessons.length}`}</span>
        </div>
        <div
          className="study-progress"
          role="progressbar"
          aria-label="入门课答对题数"
          aria-valuenow={correct}
          aria-valuemin={0}
          aria-valuemax={lessons.length}
        >
          {lessons.map((item) => (
            <i
              key={item.id}
              className={passed(item) ? 'good' : answers[item.id] !== undefined ? 'retry' : ''}
              aria-current={item.id === current ? 'step' : undefined}
            />
          ))}
        </div>
        {view === 1 && (
          <>
            {lessons.map((item, i) => (
              <button className="basic-chapter" key={item.id} onClick={() => open(item.id)}>
                <span>{i + 1}</span>
                <strong>{item.title}</strong>
                {passed(item) ? (
                  <CheckCircle2 size={18} className="pos" aria-label="已答对" />
                ) : answers[item.id] !== undefined ? (
                  <CircleDot size={18} className="study-wrong" aria-label="待复习" />
                ) : item === lesson && <small>在读</small>}
                <ChevronRight size={17} />
              </button>
            ))}
            <div className="between study-bottom">
              <small>{blocked ? '进度尚未确认' : '进度保存在本机'}</small>
              <button className="in-link" disabled={blocked} onClick={restart}><RotateCcw size={15} />重新练习</button>
            </div>
          </>
        )}
        <article className="study-content" hidden={view !== 0} key={current}>
          <p>{lesson.intro}</p>
          <BeginnerExample id={current} />
          <p>{lesson.note}</p>
          <div className="in-quiz" inert={readOnly}>
            <b>随堂练习</b>
            <p>{lesson.quiz}</p>
            <Segments
              items={lesson.options}
              name="入门练习选项"
              value={choice ?? -1}
              onSelect={(value) => save({ current, answers: { ...answers, [current]: value } })}
            />
            {choice !== undefined && (
              <p role="status">
                <b className={passed(lesson) ? 'pos' : 'neg'}>{passed(lesson) ? '答对了。' : '再试一次。'}</b>
                {lesson.why}
              </p>
            )}
          </div>
          {correct === lessons.length && practiceRemaining && (
            <p className="pos" role="status">
              {correct} 道题全部答对！接下来可以到学习中心的「GTO 与实战复盘」学习策略基础。
            </p>
          )}
          <div className="between basic-nav">
            {index > 0 ? (
              <button className="in-link" onClick={() => open(lessons[index - 1].id)}>
                <ChevronLeft size={17} />上一课
              </button>
            ) : <button className="in-link" onClick={() => show(1)}>查看目录</button>}
            {next ? (
              <button className="primary" onClick={() => open(next.id, practiceRemaining)}>
                {practiceRemaining ? '补练剩余题目' : '下一课'}<ChevronRight size={17} />
              </button>
            ) : <button className="primary" onClick={back}>返回学习中心</button>}
          </div>
          <a href={lesson.source[1]} className="basic-source" target="_blank" rel="noreferrer">
            延伸阅读 · {lesson.source[0]}（英文，需联网）<ExternalLink size={14} />
          </a>
        </article>
      </section>
    </div>
  )
}
