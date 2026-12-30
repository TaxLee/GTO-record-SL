import { summarize as summarizeEV } from './evPractice'
import { evProgress } from './evProgress'
import { LocalTutor } from './LocalTutor'
import { useMemo, useState } from 'react'
import { BookOpen, Check, ClipboardCopy, Search, MessagesSquare } from 'lucide-react'
import { matchTopic, reviewDecisions, studyPlan } from './coachEngine'
import { academyProgress, trainerProgress, useStudyProgress } from './studyProgress'
import { exampleHand, exampleRule } from './examples'
import { download } from './storage'
import type { Data, Session, Hand } from './model'
type Props = { data: Data; go: (n: number, q?: string) => void; replay: (h: Hand, s?: Session) => void }
export function Coach({ data, go, replay }: Props) {
  const [mode, tab] = useState(0),
    [ix, pick] = useState(0),
    [step, choose] = useState(0),
    [draft, set] = useState(''),
    [query, ask] = useState(''),
    [copied, mark] = useState(false)
  const hands: { h: Hand; s?: Session }[] = [
    { h: exampleHand },
    ...(data.studies ?? []).map((h) => ({ h })).reverse(),
    ...data.sessions.flatMap((s) => s.hands.map((h) => ({ h, s }))),
  ].filter((v) => v.h.timeline?.actions.length)
  const { h, s } = hands[ix] ?? hands[0],
    rule = ix === 0 ? exampleRule : { ...(s?.rule ?? exampleRule), ...h.study }
  const academy = useStudyProgress(academyProgress, '进阶课'),
    training = useStudyProgress(trainerProgress, '专项训练'),
    practice = useStudyProgress(evProgress),
    plan = studyPlan(academy.state, training.state),
    next = plan.next
  const steps = reviewDecisions(h, rule),
    scene = steps[step] ?? steps.at(-1)
  const matches = matchTopic(query)
  const ev = useMemo(() => summarizeEV(practice.state.log, practice.state.review), [practice.state.log, practice.state.review])
  const evLine = ev.count
    ? 'EV 实战近期 ' +
      ev.count +
      ' 次计分，均分 ' +
      ev.points.toFixed(1) +
      '，平均损失占当前池 ' +
      (100 * ev.loss).toFixed(2) +
      '%，待重练 ' +
      ev.redo.length +
      ' 题。'
    : 'EV 实战尚未有计分记录。'
  const reportUnavailable = mode === 0 && (academy.error || training.error || practice.error)
  const report = [
    'Pocket 1.7 · 本机学习报告',
    evLine,
    ...plan.levels.map(
      (l) =>
        l.name + '　最近答对 ' + l.mastered + '/' + l.count + ' 题，累计 ' + l.hits + '/' + l.seen + ' 次。',
    ),
    ...plan.practice.map((c) => c.title + '　专项答对 ' + c.hits + '/' + c.seen + ' 次。'),
    '推荐复习　' + next.item.focus,
    '待重练　' + (plan.retry.map((q) => q.question).join('、') || '暂无'),
  ].join('\n')
  const aiContext =
    mode === 1
      ? scene?.modelContext
      : mode === 2
        ? matches.length
          ? 'Concept to study: ' +
            (
              {
                mix: 'conditional hand range weights',
                outs: 'clean versus dirty outs',
                backdoor: 'backdoor flushes',
                symmetry: 'suit isomorphism',
                check: 'equity realization in position',
                simplify: 'bet size abstraction',
                raise: 'check raise pot odds',
                geometry: 'geometric betting',
                posterior: 'Bayesian range updates',
                straight: 'straight outs and flush blockers',
                probe: 'delayed continuation bets',
                cap: 'effective stacks under a cap',
                polar: 'polar river betting frequencies',
                block: 'bluff catcher blockers',
                thin: 'thin value betting',
                audit: 'interpreting NashConv',
              } as Record<string, string>
            )[matches[0].id]
          : undefined
        : 'Study progress by topic: ' +
          plan.levels
            .map(
              (l, i) =>
                ['conditional ranges', 'flop sizing', 'multi-street reasoning', 'river equilibrium'][i] +
                ' ' +
                l.hits +
                ' correct out of ' +
                l.seen +
                ' attempts',
            )
            .join(', ') +
          '. Suggested next subject: ' +
          ['ranges', 'bet sizing', 'updating beliefs across streets', 'river equilibrium'][next.item.unit]
  const prompt = [
    '你是我的中文扑克教练。只做赛后教学。先问我一个判断题，等我回答后，再从范围、底池赔率、可选行动和适用条件分析。未知信息要明确，不要虚构求解器频率。',
    mode === 1
      ? scene?.prompt
      : mode === 2 && matches.length
        ? '请围绕“' + matches[0].focus + '”解释这个原理。' + matches[0].principle
        : report,
  ].join('\n\n')
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      mark(true)
    } catch {
      const box = document.getElementById('prompt13') as HTMLTextAreaElement
      box?.focus()
      box?.select()
    }
  }
  function send(q: string) {
    set(q)
    ask(q)
    mark(false)
  }
  return (
    <div className="stack sl studio coach">
      <div className="sl-presets">
        {['学习报告', '逐手讲解', '概念答疑'].map((x, i) => (
          <button
            key={i}
            className="secondary"
            aria-pressed={i === mode}
            onClick={() => {
              tab(i)
              mark(false)
            }}
          >
            {x}
          </button>
        ))}
      </div>
      {reportUnavailable && (
        <>
          {academy.notice}
          {training.notice}
          {practice.notice}
        </>
      )}
      {mode === 0 && !reportUnavailable && (
        <>
          <section className="card stack">
            <h3>EV 实战</h3>
            <p>{evLine}</p>
            {ev.redo[0] && (
              <small>
                上次损失最高的决策是 {ev.redo[0].e.spot.hand}，损失占底池{' '}
                {(ev.redo[0].ratio * 100).toFixed(2)}%。建议从这手开始复盘。
              </small>
            )}
            <button className="secondary" onClick={() => go(17, ev.redo.length ? 'retry' : undefined)}>
              {ev.redo.length ? '重练高损失决策' : '进入 EV 实战训练'}
            </button>
          </section>
          <section className="studio-felt coach-agenda">
            <div className="between">
              <span>下一项练习</span>
              <span>已练 {plan.total} / 48 题</span>
            </div>
            <h2>{next.item.title}</h2>
            <p>
              {plan.retry.length
                ? '还有 ' + plan.retry.length + ' 道进阶题上次答错，先练「' + next.item.focus + '」。'
                : plan.total === 48
                  ? '上次作答均正确。回访累计错误比例较高的单元。'
                  : plan.total
                    ? '继续未练的题目，检查「' + next.item.focus + '」。'
                    : '先从顶对加听花开始。看过摊牌后，怎样还原翻牌时的判断？'}
            </p>
            <button onClick={() => go(14, next.id)}>{plan.retry.length ? '重练这道题' : '开始练习'}</button>
          </section>
          <section className="card stack">
            <div className="between">
              <h3>进阶课进度</h3>
              <button
                className="link"
                onClick={() => download('Pocket-study.txt', report, 'text/plain;charset=utf-8')}
              >
                导出学习报告
              </button>
            </div>
            {plan.levels.map((l) => (
              <div key={l.name}>
                <div className="between">
                  <b>{l.name}</b>
                  <small>
                    最近答对 {l.mastered} / {l.count}
                  </small>
                </div>
                <div className="sl-bar">
                  <div style={{ width: (100 * l.mastered) / l.count + '%' }} />
                </div>
              </div>
            ))}
            {plan.practice[0] && (
              <div className="sl-info">
                专项训练建议复习「{plan.practice[0].title}」，累计答对 {plan.practice[0].hits} /{' '}
                {plan.practice[0].seen} 次。
                <button className="link" onClick={() => go(12)}>
                  进入专项训练
                </button>
              </div>
            )}
            <details>
              <summary>为什么推荐这一题？</summary>优先重练最近答错的题。同类错题按单元的（累计错误次数 +
              1）/（作答次数 +
              2）排序，减少小样本的影响。没有错题时按课程顺序补齐。这里仅描述答题记录，不推断牌局表现。
            </details>
          </section>
        </>
      )}
      {mode === 1 && (
        <section className="card stack">
          <label className="field">
            选择已记录行动的手牌
            <select
              value={ix}
              onChange={(e) => {
                pick(+e.target.value)
                choose(0)
                mark(false)
              }}
            >
              {hands.map(({ s, h }, i) => (
                <option key={i} value={i}>
                  {i === 0
                    ? '示例 · 顶对与听花'
                    : (s?.date ?? '独立复盘') +
                      ' · ' +
                      h.rows.length +
                      ' 人 · ' +
                      (h.board || '无公共牌') +
                      ' #' +
                      i}
                </option>
              ))}
            </select>
          </label>
          {scene ? (
            <>
              <label className="field">
                要复盘哪一步？
                <select
                  value={scene.i}
                  onChange={(e) => {
                    choose(+e.target.value)
                    mark(false)
                  }}
                >
                  {steps.map((x) => (
                    <option value={x.i} key={x.i}>
                      {x.i + 1}. {x.caption}
                    </option>
                  ))}
                </select>
              </label>
              <div className="sl-info">
                <b>
                  公共牌 {scene.publicCards || '尚未发出'}　·　底牌 {scene.card || '未知'}
                </b>
                <p>{scene.intro}</p>
              </div>
              <h3>这一步先想什么？</h3>
              <p>{scene.focus}</p>
              <div className="sl-io">
                <button className="secondary" onClick={() => (ix ? replay(h, s) : go(10))}>
                  回到牌局
                </button>
                <button className="secondary" onClick={() => go(14, scene.topic)}>
                  练相关问题
                </button>
              </div>
              <small>
                只显示该步的动作、此前的公共信息和当事人底牌。手牌记录若不全，请先补录。此处不判断原动作是否最优。
              </small>
            </>
          ) : (
            <small>这手牌只记录了强制投入，尚无主动决策。</small>
          )}
        </section>
      )}
      {mode === 2 && (
        <section className="card stack">
          <h3>想弄懂哪个概念？</h3>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              send(draft.trim())
            }}
          >
            <input
              aria-label="概念问题"
              placeholder="例如，为什么要考虑阻断牌？"
              maxLength={200}
              value={draft}
              onChange={(e) => set(e.target.value)}
            />
            <button className="primary" disabled={!draft.trim()}>
              <Search size={16} />
              提问
            </button>
          </form>
          <div className="tree-trail">
            {['半池诈唬频率', '后门听花', '过牌加注', 'NashConv'].map((s) => (
              <button key={s} onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
          {!!query &&
            (matches.length ? (
              <>
                <div className="sl-info">
                  <b>{matches[0].focus}</b>
                  <p>{matches[0].principle}</p>
                  <small>《现代扑克理论》{matches[0].source}</small>
                </div>
                {matches.map((item, i) => (
                  <details key={item.id} open={i === 0}>
                    <summary>
                      {i ? '相关内容 · ' : '例题 · '}
                      {item.title}
                    </summary>
                    <p>
                      {item.steps[0].situation} {item.steps[0].question}
                    </p>
                    <p>{item.steps[0].why}</p>
                    <button className="link" onClick={() => go(14, item.id + '-1')}>
                      <BookOpen size={16} />
                      用这道题练习
                    </button>
                  </details>
                ))}
              </>
            ) : (
              <p>课程中没有匹配度足够的内容。可试试“几何下注”或“权益实现”。</p>
            ))}
          <small>本机按关键词和字词组合检索课程，结果仅限教材中的例题。</small>
        </section>
      )}
      {aiContext && !reportUnavailable && <LocalTutor key={aiContext} context={aiContext} />}
      {!reportUnavailable && (mode !== 1 || scene) && (
        <details className="card" key={mode}>
          <summary>
            <MessagesSquare size={16} /> 用 ChatGPT 深入讨论
          </summary>
          <p>
            上面的计划、讲解与检索在本机完成。需要生成式追问时，先核对下方内容，复制后自行粘贴到
            ChatGPT。Pocket 不会自动发送。
          </p>
          <textarea id="prompt13" readOnly rows={6} value={prompt} />
          <div className="between">
            <button className="link" onClick={copy}>
              {copied ? <Check size={16} /> : <ClipboardCopy size={16} />}
              {copied ? '已复制' : '复制提问'}
            </button>
            <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">
              打开 ChatGPT
            </a>
          </div>
        </details>
      )}
    </div>
  )
}
