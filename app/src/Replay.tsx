import { scrollPageTop } from './viewport'
import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ArrowUp,
  Bookmark,
  ScanEye,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileDown,
  Pause,
  PencilLine,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { potName } from './sidePots'
import { PlayingCard } from './CardUI'
import { parseCards } from './cards'
import { bbLabel, blindsOf } from './stakes'
import type { Hand, HandAction, Rule } from './model'
import {
  actionTitles,
  applyTimeline,
  cardCounts,
  delta,
  decisions,
  decisionOptions,
  describeDecision,
  potSnapshot,
  equitySeed,
  replayFrames,
  seatPoints,
  streetTitles,
  validateTimeline,
  visibleBoard,
  type Frame,
  type Timeline,
} from './replay'

type Props = {
  hand: Hand
  rule: Rule
  onSave?: (next: Hand) => void
  onEquity: (seed: ReturnType<typeof equitySeed>) => void
  onSolve: (hand: Hand) => void
  back: () => void
}

const chips = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('zh-CN'))
const playerName = (hand: Hand, i: number) => hand.rows[i].name || '玩家 ' + (i + 1)
const actionLabel = (a: HandAction) =>
  actionTitles[a.kind] + (a.amount ? ' ' + chips(a.amount) + ' 分' : '')
const caption = (hand: Hand, f: Frame) =>
  f.action
    ? playerName(hand, f.action.seat) + ' · ' + actionLabel(f.action)
    : f.aggregate
      ? f.round.every((n) => n === null)
        ? '本街投入未记录'
        : '本街合计'
      : f.street
        ? '发出' + streetTitles[f.street]
        : '开始发牌'
const bb = (v: number, rule: Rule) => bbLabel(v, rule).replace(/^\+/, '')

function parseHand(hand: Hand) {
  const board = parseCards(hand.board)
  const pockets = hand.rows.map((r) => parseCards(r.cards))
  const cards = [...(board ?? []), ...pockets.flatMap((v) => v ?? [])]
  const duplicate = new Set(cards).size !== cards.length
  const malformed = !board || board.length > 5 || pockets.some((v) => !v || v.length > 2)
  return {
    board: board && board.length <= 5 ? board : [],
    pockets: pockets.map((v) => (v && v.length <= 2 ? v : [])),
    issue: duplicate
      ? '牌面有重复，请先核对手牌。'
      : malformed
        ? '部分牌面未识别，已隐藏。请核对底牌及公共牌。'
        : '',
  }
}

export function Replay(props: Props) {
  const n = props.hand.rows.length
  if (!n || n > 10)
    return (
      <section className="card stack">
        <p>请先在手牌记录中填写 1 至 10 名玩家。</p>
        <button className="secondary" onClick={props.back}>
          返回
        </button>
      </section>
    )
  // An undo can replace this hand while a seat or its editor is open.
  return <ReplayView key={props.hand.id + ':' + n + ':' + actionStamp(props.hand)} {...props} />
}

// Invalidate local bookmarks when the replay changes. Only a numeric change
// detector and frame indexes are persisted, never card, name or ledger text.
function actionStamp(hand: Hand) {
  let code = 17
  for (const c of JSON.stringify([hand.board, hand.rows.map((r) => [r.cards, r.streets]), hand.timeline])) {
    code = (Math.imul(code, 31) + c.charCodeAt(0)) >>> 0
  }
  return code
}
function readMarks(hand: Hand): number[] {
  try {
    const data = JSON.parse(localStorage.getItem('pocket:v13:marks:' + hand.id) ?? 'null')
    return data?.stamp === actionStamp(hand) && Array.isArray(data.indexes)
      ? data.indexes.filter((v: unknown) => Number.isInteger(v))
      : []
  } catch {
    return []
  }
}
function PotView({ hand, frame }: { hand: Hand; frame: Frame }) {
  const snap = potSnapshot(frame)
  if (!frame.pot) return null
  if (!snap.settlement) return <small className="rp-pot-note">{snap.note}</small>
  return (
    <div className="rp-pots">
      {snap.settlement.pots.map((p, i) => (
        <div key={i}>
          <b>
            {potName(i)} · {chips(p.amount)} 分
          </b>
          <span>{p.eligible.map((j) => playerName(hand, snap.liveSeats[j])).join('、')}</span>
        </div>
      ))}
      {snap.settlement.refunds.map(
        (n, i) =>
          n > 0 && (
            <div key={'r' + i}>
              <b>待退 · {chips(n)} 分</b>
              <span>{playerName(hand, snap.liveSeats[i])}</span>
            </div>
          ),
      )}
      {frame.action?.kind === 'return' && <small>本步退回已从累计投入中扣除。</small>}
    </div>
  )
}

type ReviewQueue = { indexes: number[]; current: number; answer?: string }
function ReplayView({ hand: source, rule, onSave, onEquity, onSolve }: Props) {
  const [trial, setTrial] = useState<Hand | null>(null)
  const hand = trial ?? source
  const [editing, edit] = useState(false)
  const [pos, setPos] = useState(0)
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [hide, conceal] = useState(false)
  const [focus, selectSeat] = useState<number | null>(null)
  const { board, pockets, issue } = useMemo(() => parseHand(hand), [hand])
  const frames = useMemo(() => replayFrames(hand, board.length, rule), [hand, board, rule])
  const [queue, setQueue] = useState<ReviewQueue | null>(null)
  const [hero, setHero] = useState(0)
  const [marks, setMarks] = useState<number[]>(() => readMarks(hand))
  const [temporary, setTemporary] = useState(false)
  const choices = decisions(frames)
  const target =
    choices.length && !choices.some((i) => frames[i].action?.seat === hero)
      ? frames[choices[0]].action!.seat
      : hero
  const playerChoices = decisions(frames, target)
  const setOfMarks = new Set(marks)
  const marked = choices.filter((i) => setOfMarks.has(i))
  const last = frames.length - 1
  const cursor = Math.min(pos, last),
    frame = frames[cursor]
  const promptIndex = queue?.indexes[queue.current] ?? -1
  const prompt = frames[promptIndex]?.action
  const selected = Math.min(focus ?? prompt?.seat ?? frame.action?.seat ?? 0, hand.rows.length - 1)
  const decision =
    prompt && decisionOptions(frame, prompt.seat, hand.timeline?.stacks[prompt.seat] ?? null, rule)
  const markIndex = prompt ? promptIndex : cursor
  const isMarked = marked.includes(markIndex)
  const markButton = choices.includes(markIndex) && (
    <button
      className="link"
      aria-pressed={isMarked}
      onClick={() => {
        play(false)
        const indexes = isMarked ? marked.filter((i) => i !== markIndex) : [...marked, markIndex]
        setMarks(indexes)
        if (trial) return
        try {
          const key = 'pocket:v13:marks:' + hand.id
          if (indexes.length)
            localStorage.setItem(key, JSON.stringify({ stamp: actionStamp(hand), indexes }))
          else localStorage.removeItem(key)
          setTemporary(false)
        } catch {
          setTemporary(true)
        }
      }}
    >
      <Bookmark size={16} fill={isMarked ? 'currentColor' : 'none'} />
      {isMarked ? '取消标记' : '标记决策'}
    </button>
  )
  const row = hand.rows[selected]
  const stack = hand.timeline?.stacks[selected]
  const points = seatPoints(hand.rows.length)
  const visible = visibleBoard(frame, board)
  const seed = equitySeed(hand, frame, board, pockets)
  const equityIssue =
    issue ||
    (seed.players.length < 2
      ? '至少需要两名尚未弃牌的玩家。'
      : pockets.some((v, i) => v.length === 1 && !frame.folded[i])
        ? '有玩家仅录入一张底牌，请先补全或清空该手底牌。'
        : visible.length !== cardCounts[frame.street]
          ? '本街公共牌不全，请先补录。'
          : '')
  const active = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  function jump(i: number) {
    play(false)
    selectSeat(null)
    setPos(i)
  }
  function promptAt(indexes: number[], current = 0) {
    if (!indexes.length) return
    jump(indexes[current] - 1)
    setQueue({ indexes, current })
    scrollPageTop()
  }
  function exitPractice(reveal = false) {
    setQueue(null)
    jump(reveal ? promptIndex : cursor)
  }
  useEffect(() => {
    if (!playing || queue) return
    if (cursor >= last) {
      play(false)
      return
    }
    const timer = window.setTimeout(() => setPos(cursor + 1), 1500 / speed)
    return () => window.clearTimeout(timer)
  }, [cursor, last, playing, speed, queue])
  useEffect(() => {
    const current = active.current,
      container = list.current
    if (!current || !container) return
    const top = current.offsetTop,
      bottom = top + current.offsetHeight
    if (top < container.scrollTop || bottom > container.scrollTop + container.clientHeight)
      container.scrollTop = top - (container.clientHeight - current.offsetHeight) / 2
  }, [cursor, editing, queue])
  function closeEditor() {
    edit(false)
    scrollPageTop()
  }
  if (editing)
    return (
      <Editor
        hand={hand}
        rule={rule}
        demo={!onSave}
        cancel={closeEditor}
        save={(next) => {
          if (onSave) onSave(next)
          else {
            setTrial(next)
            setMarks([])
          }
          jump(0)
          closeEditor()
        }}
      />
    )
  return (
    <div className="stack rp">
      <section className="card rp-view">
        <div className="between rp-head">
          <div>
            <strong>{streetTitles[frame.street]}</strong>{' '}
            <small>{queue ? '盲练 ' + (queue.current + 1) : cursor + 1 + ' / ' + frames.length}</small>
          </div>
          {queue ? (
            <button className="link" onClick={() => exitPractice()}>
              退出盲练
            </button>
          ) : (
            <>
              {!!playerChoices.length && (
                <button className="link rp-start" onClick={() => promptAt(playerChoices)}>
                  <ScanEye size={17} />
                  盲练
                </button>
              )}
              <button className="link" aria-pressed={hide} onClick={() => conceal(!hide)}>
                {hide ? <Eye size={17} /> : <EyeOff size={17} />}
                {hide ? '显示底牌' : '隐藏底牌'}
              </button>
            </>
          )}
        </div>
        <div className={'rp-stage' + (points.length >= 9 ? ' rp-full' : '')}>
          <div className="rp-felt" />
          <div className="rp-center">
            <span>已记底池</span>
            <b>
              <i className="rp-chip" />
              {chips(frame.pot)}
            </b>
            <div className="rp-board" aria-label={'公共牌 ' + (visible.join(' ') || '未发牌')}>
              {Array.from({ length: 5 }, (_, i) =>
                visible[i] ? <PlayingCard key={i + visible[i]} card={visible[i]} /> : <i key={i} />,
              )}
            </div>
            <span>{bb(frame.pot, rule) || '筹码分'}</span>
          </div>
          {points.map(([x, y], i) => {
            const name = playerName(hand, i),
              pos = hand.rows[i].pos
            const folded = frame.folded[i],
              actor = (prompt?.seat ?? frame.action?.seat) === i,
              masked = prompt ? prompt.seat !== i : hide
            return (
              <button
                key={i}
                type="button"
                style={{ left: x + '%', top: y + '%' }}
                className={'rp-seat' + (actor ? ' rp-actor' : '') + (folded ? ' rp-folded' : '')}
                onClick={() => {
                  play(false)
                  selectSeat(i)
                }}
                aria-pressed={focus === i}
                aria-label={name + ' ' + pos + ' 本街 ' + chips(frame.round[i]) + (folded ? ' 已弃牌' : '')}
              >
                <span className="rp-pair">
                  <PlayingCard card={masked ? '' : pockets[i][0] || ''} />
                  <PlayingCard card={masked ? '' : pockets[i][1] || ''} />
                </span>
                <span className="rp-tag">
                  <strong>
                    {pos && <em>{pos}</em>}
                    {name}
                  </strong>
                  <span>
                    {folded
                      ? '已弃牌'
                      : frame.allin[i]
                        ? rule.cap === frame.total[i]
                          ? '已封顶'
                          : '已全下'
                        : chips(frame.round[i])}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        <div className="rp-inset">
          <div className="rp-readout" aria-live="polite">
            <strong>{caption(hand, frame)}</strong>
            <small>
              {[
                row.pos,
                playerName(hand, selected),
                '本街 ' + chips(frame.round[selected]),
                '累计 ' + chips(frame.total[selected]),
                stack != null ? '后手 ' + chips(stack - frame.total[selected]) : '',
                rule.cap ? '距封顶 ' + chips(rule.cap - frame.total[selected]) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          {prompt && queue && decision ? (
            <div className="rp-prompt">
              <div className="between">
                <h3>{playerName(hand, prompt.seat)} 会怎么打？</h3>
                {markButton}
              </div>
              {pockets[prompt.seat].length !== 2 && <small>该座位底牌未记全，只能按位置和行动回顾。</small>}
              {!frame.knownHistory && <small>前序行动缺失，金额仅按现有记录展示。</small>}
              <small>
                {decision.due ? '跟注还需 ' + chips(decision.call) + ' 分' : '当前可过牌'}
                。只显示该座位底牌，全下按跟注、下注或加注归类。
              </small>
              <div className="rp-options">
                {decision.options.map((choice) => (
                  <button
                    key={choice}
                    disabled={!!queue.answer}
                    className={queue.answer === choice ? 'primary' : 'secondary'}
                    aria-pressed={queue.answer === choice}
                    onClick={() => setQueue({ ...queue, answer: choice })}
                  >
                    {choice}
                  </button>
                ))}
              </div>
              {queue.answer && (
                <div className="rp-compare" role="status">
                  <b>你的选择 · {queue.answer}</b>
                  <b>
                    原局 · {actionLabel(prompt)}
                    {prompt.kind === 'allin' ? '（' + describeDecision(prompt, frame) + '）' : ''}
                  </b>
                  <small>原局只作对照，不判对错。</small>
                  {decision.price ? (
                    <p>
                      若跟注后直接摊牌，无抽水时保本权益为 {chips(decision.call)} ÷{' '}
                      {chips(decision.price.contested)} = {(decision.price.threshold * 100).toFixed(1)}
                      %。对手有哪些更弱的牌会走到这一步？
                    </p>
                  ) : (
                    <p>
                      {!decision.due
                        ? '若下注，哪些更弱的牌能跟？哪些更强的牌可能弃掉？再想想过牌能保留多少摊牌价值。'
                        : '如果跟注，后面还有谁能加注？哪些公共牌会改变你继续投入的计划？'}
                    </p>
                  )}
                  <div className="rp-next">
                    <button className="link" onClick={() => exitPractice(true)}>
                      回看原局
                    </button>
                    {queue.current + 1 < queue.indexes.length ? (
                      <button
                        className="primary"
                        onClick={() => promptAt(queue.indexes, queue.current + 1)}
                      >
                        下一处决策
                      </button>
                    ) : (
                      <button className="primary" onClick={() => exitPractice(true)}>
                        完成盲练
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="rp-controls">
                <button aria-label="回到开始" disabled={!cursor} onClick={() => jump(0)}>
                  <RotateCcw size={18} />
                </button>
                <button aria-label="上一步" disabled={!cursor} onClick={() => jump(cursor - 1)}>
                  <ChevronLeft size={22} />
                </button>
                <button
                  className="primary"
                  disabled={!last}
                  onClick={() => {
                    if (cursor === last) setPos(0)
                    selectSeat(null)
                    play(!playing)
                  }}
                >
                  {playing ? (
                    <Pause size={17} fill="currentColor" />
                  ) : (
                    <Play size={17} fill="currentColor" />
                  )}
                  {playing ? '暂停' : cursor === last ? '重播' : '播放'}
                </button>
                <button aria-label="下一步" disabled={cursor === last} onClick={() => jump(cursor + 1)}>
                  <ChevronRight size={22} />
                </button>
                <button
                  aria-label={'播放速度 ' + speed + ' 倍，点击切换'}
                  onClick={() => setSpeed(speed === 1 ? 2 : speed === 2 ? 0.5 : 1)}
                >
                  {speed}×
                </button>
              </div>
              <div className="rp-nav">
                {streetTitles.map((title, s) => {
                  const idx = frames.findIndex((f) => f.street === s)
                  return (
                    <button
                      key={title}
                      disabled={idx < 0}
                      aria-current={frame.street === s ? 'step' : undefined}
                      onClick={() => jump(idx)}
                    >
                      {title}
                    </button>
                  )
                })}
              </div>
              <PotView hand={hand} frame={frame} />
              <div className="rp-tools">
                <button
                  className="secondary"
                  disabled={!!equityIssue}
                  onClick={() => {
                    play(false)
                    onEquity(seed)
                  }}
                >
                  <Calculator size={17} />
                  本步 Equity
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    play(false)
                    onSolve(hand)
                  }}
                >
                  <FileDown size={17} />
                  赛后求解
                </button>
              </div>
              {equityIssue ? (
                <small className="neg">{equityIssue}</small>
              ) : (
                <small>
                  Equity 带入当前公共牌及 {seed.players.length} 名未弃牌玩家的已知底牌，未知可补范围。
                  {seed.contributions && '已按当前投入预填分池，请核对。'}
                  {!!seed.dead.length && '已知的 ' + seed.dead.length + ' 张弃牌将从牌堆移除。'}
                </small>
              )}
            </>
          )}
          {temporary && <small className="neg">存储不可用，标记仅在当前页面保留。</small>}
        </div>
      </section>
      {queue && prompt ? (
        <section className="card rp-log">
          <h3>此前行动</h3>
          <div className="rp-past">
            {frames.slice(0, cursor + 1).map((f, i) => (
              <div key={i}>
                <small>{streetTitles[f.street]}</small>
                <span>{caption(hand, f)}</span>
                <b>{chips(f.pot)}</b>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          {!!choices.length && (
            <section className="card rp-practice">
              <div className="between">
                <h3>决策盲练</h3>
                {markButton}
              </div>
              <div className="rp-practice-row">
                <select
                  value={target}
                  aria-label="盲练座位"
                  onChange={(e) => {
                    play(false)
                    setHero(Number(e.target.value))
                  }}
                >
                  {hand.rows.map(
                    (r, i) =>
                      decisions(frames, i).length > 0 && (
                        <option key={i} value={i}>
                          {[r.pos, playerName(hand, i)].filter(Boolean).join(' · ')}
                        </option>
                      ),
                  )}
                </select>
                <button className="secondary" onClick={() => promptAt(playerChoices)}>
                  练习 {playerChoices.length} 处
                </button>
              </div>
              {!!marked.length && (
                <button className="link" onClick={() => promptAt(marked)}>
                  重练所有标记 · {marked.length} 处
                </button>
              )}
              <small>
                从所选座位逐步重做决策，隐藏其他底牌、后续行动与笔记。点时间线中的行动可标记。
                {trial ? '试改时仅本页有效。' : '标记仅保存在本机，修改手牌后重置。'}
              </small>
            </section>
          )}
          <section className="card rp-log">
            <div className="between">
              <h3>行动时间线</h3>
              <button
                className="link"
                onClick={() => {
                  play(false)
                  edit(true)
                  scrollPageTop()
                }}
              >
                <PencilLine size={16} />
                {!onSave ? '试改示例' : hand.timeline?.actions.length ? '编辑行动' : '补录行动'}
              </button>
            </div>
            <p className="muted">
              牌桌数字为本街净投入，—
              表示未知。底池含当前下注。投入跟齐或其余玩家全下后，按已记金额试算主池、边池和待退额。
              {frames.some((f) => f.aggregate) && '缺少行动的街仅显示已记录合计，不推断弃牌。'}
            </p>
            <div className="rp-events" ref={list} aria-label="点击跳到对应步骤">
              {frames.map((f, i) => (
                <button
                  key={i}
                  ref={i === cursor ? active : null}
                  aria-current={i === cursor ? 'step' : undefined}
                  onClick={() => jump(i)}
                >
                  <span>{streetTitles[f.street]}</span>
                  <strong>
                    {setOfMarks.has(i) && <Bookmark size={14} aria-label="已标记" fill="currentColor" />}
                    {caption(hand, f)}
                  </strong>
                  <span>{chips(f.pot)}</span>
                </button>
              ))}
            </div>
            {hand.note && (
              <details>
                <summary>复盘笔记</summary>
                <p>{hand.note}</p>
              </details>
            )}
            {!onSave && (
              <div className="between">
                <small>示例修改仅在当前页面有效。</small>
                {trial && (
                  <button
                    className="link"
                    onClick={() => {
                      jump(0)
                      setTrial(null)
                      setMarks(readMarks(source))
                    }}
                  >
                    重置示例
                  </button>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

const unpaid = (kind: HandAction['kind']) => kind === 'check' || kind === 'fold'
const integerText = (v: string) => /^\d{0,14}$/.test(v)
function Editor({
  hand,
  rule,
  save,
  cancel,
  demo,
}: {
  hand: Hand
  rule: Rule
  save: (h: Hand) => void
  cancel: () => void
  demo: boolean
}) {
  const base = hand.timeline ?? { stacks: hand.rows.map(() => null), actions: [] }
  const [draft, update] = useState<Timeline>(base)
  const [approved, approve] = useState(false)
  const [failure, report] = useState('')
  const [open, expand] = useState<number | null>(null)
  const next = applyTimeline(hand, draft)
  const issue = validateTimeline(next, rule)
  const changed = JSON.stringify(draft) !== JSON.stringify(base)
  const diff = next.rows.flatMap((r, i) =>
    r.streets.flatMap((v, j) => {
      const old = hand.rows[i].streets[j]
      return old === v ? [] : [{ street: j, seat: i, old, value: v }]
    }),
  )
  const overwrites = diff.filter((d) => d.old !== null)
  const pair = blindsOf(rule)
  const { actions, stacks } = draft
  useEffect(() => {
    if (!changed) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    const check = (e: Event) => {
      if (!window.confirm('放弃尚未保存的行动修改？')) e.preventDefault()
    }
    window.addEventListener('pocket:discard-check', check)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('pocket:discard-check', check)
      window.removeEventListener('beforeunload', warn)
    }
  }, [changed])
  function patch(change: Partial<Timeline>) {
    approve(false)
    report('')
    update({ ...draft, ...change })
  }
  function change(index: number, change: Partial<HandAction>) {
    const a = { ...actions[index], ...change }
    if (unpaid(a.kind)) a.amount = 0
    if (change.kind !== undefined || change.seat !== undefined) {
      const prior = actions.slice(0, index).filter((v) => v.street === a.street)
      const paid = hand.rows.map((_, i) =>
        prior.filter((v) => v.seat === i).reduce((v, x) => v + delta(x), 0),
      )
      const stack = stacks[a.seat]
      const invested = next.rows[a.seat].streets
        .slice(0, a.street)
        .reduce<number>((sum, v) => sum + (v ?? 0), paid[a.seat])
      const left = Math.max(0, Math.min(stack ?? Infinity, rule.cap || Infinity) - invested)
      if (a.kind === 'call') a.amount = Math.min(left, Math.max(...paid) - paid[a.seat])
      if (a.kind === 'allin' && stack != null) a.amount = left
      if (a.kind === 'return')
        a.amount = Math.max(0, paid[a.seat] - Math.max(0, ...paid.filter((_, i) => i !== a.seat)))
    }
    patch({ actions: actions.map((v, i) => (i === index ? a : v)) })
  }
  function insert(street: number) {
    const seq = actions.filter((a) => a.street <= street)
    const prev = seq.at(-1)
    const seat = prev?.street === street ? (prev.seat + 1) % hand.rows.length : 0
    const sb = street === 0 && (!prev || (prev.kind === 'blind' && seq.length < 2))
    const fresh: HandAction = {
      seat,
      street,
      kind: sb ? 'blind' : 'check',
      amount: sb ? (pair?.[seq.length] ?? 0) : 0,
    }
    patch({ actions: [...seq, fresh, ...actions.slice(seq.length)] })
    expand(seq.length)
  }
  function moveEarlier(i: number) {
    const moved = [...actions]
    moved.splice(i - 1, 0, ...moved.splice(i, 1))
    patch({ actions: moved })
    expand(i - 1)
  }
  function submit() {
    if (issue || !changed || (overwrites.length && !approved)) return
    try {
      save(next)
    } catch {
      report('保存失败，请检查手牌及本地存储后重试。')
    }
  }
  return (
    <div className="rp stack">
      <section className="card stack">
        <div className="between">
          <h3>{demo ? '试改示例' : '编辑行动'}</h3>
          <button
            className="link"
            onClick={() => {
              if (!changed || window.confirm('放弃尚未保存的行动修改？')) cancel()
            }}
          >
            取消
          </button>
        </div>
        <p className="muted">
          {demo ? '示例修改不会保存到牌局。' : ''}每人起始筹码以分为单位，未知留空。
          {pair ? '盲注 ' + pair.join(' / ') + ' 分。' : ''}
          {rule.cap ? '每人每手 ' + chips(rule.cap) + ' 分封顶。' : ''}
        </p>
        <div className="rp-stacks">
          {hand.rows.map((r, i) => (
            <label key={i} className="field">
              <span>{[playerName(hand, i), r.pos].filter(Boolean).join(' · ')}</span>
              <input
                placeholder="未知"
                aria-label={playerName(hand, i) + ' 起始筹码'}
                inputMode="numeric"
                value={stacks[i] ?? ''}
                onChange={(e) => {
                  const s = e.currentTarget.value
                  if (integerText(s))
                    patch({ stacks: stacks.map((v, j) => (j === i ? (s === '' ? null : Number(s)) : v)) })
                }}
              />
            </label>
          ))}
        </div>
      </section>
      <section className="card rp-compose">
        <h3>逐步记录</h3>
        <p className="muted">
          填这一步实际增加的筹码。例如已下 5 分，想加到 30 分，填
          25。退回填正数。每街按顺序登记，可点击修改或上移。
        </p>
        {streetTitles.map((title, street) => {
          const entries = actions.map((a, i) => ({ a, i })).filter(({ a }) => a.street === street)
          return (
            <div key={title} className="rp-round">
              <div className="between">
                <b>{title}</b>
                <small>
                  已记 {chips(next.rows.reduce((sum, r) => sum + (r.streets[street] ?? 0), 0))} 分
                </small>
              </div>
              {entries.map(({ a, i }, j) => (
                <div key={i} className={'rp-item' + (open === i ? ' rp-open' : '')}>
                  <button
                    className="rp-toggle"
                    aria-expanded={open === i}
                    onClick={() => expand(open === i ? null : i)}
                  >
                    <small>{i + 1}</small>
                    <b>{playerName(hand, a.seat)}</b>
                    <span>{actionLabel(a)}</span>
                    <PencilLine size={15} />
                  </button>
                  {open === i && (
                    <>
                      <div className="rp-fields">
                        <label className="field">
                          玩家
                          <select
                            value={a.seat}
                            onChange={(e) => change(i, { seat: Number(e.currentTarget.value) })}
                          >
                            {hand.rows.map((r, k) => (
                              <option value={k} key={k}>
                                {[playerName(hand, k), r.pos].filter(Boolean).join(' · ')}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          行动
                          <select
                            value={a.kind}
                            onChange={(e) =>
                              change(i, { kind: e.currentTarget.value as HandAction['kind'] })
                            }
                          >
                            {Object.entries(actionTitles).map(([kind, name]) => (
                              <option key={kind} value={kind} disabled={kind === 'blind' && street !== 0}>
                                {name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          {a.kind === 'return' ? '退回' : '新增'}分
                          <input
                            inputMode="numeric"
                            placeholder="0"
                            disabled={unpaid(a.kind)}
                            value={a.amount || ''}
                            onChange={(e) => {
                              const s = e.currentTarget.value
                              if (integerText(s)) change(i, { amount: Number(s) })
                            }}
                          />
                        </label>
                      </div>
                      <div className="between">
                        <button className="link" disabled={!j} onClick={() => moveEarlier(i)}>
                          <ArrowUp size={15} />
                          上移
                        </button>
                        <button
                          className="link"
                          onClick={() => {
                            patch({ actions: actions.filter((_, k) => k !== i) })
                            expand(null)
                          }}
                        >
                          <Trash2 size={15} />
                          删除
                        </button>
                        <button className="link" onClick={() => expand(null)}>
                          <Check size={15} />
                          收起
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
              <button className="link" aria-label={title + '添加行动'} onClick={() => insert(street)}>
                <Plus size={16} />
                添加行动
              </button>
            </div>
          )
        })}
      </section>
      <section className="card stack">
        <h3>核对四街净投入</h3>
        <p className="muted">
          逐步记录会重算整条街，未录入玩家的该街合计变为未知。删除某街的全部行动会清空该街。原来仅有合计且未编辑的街保留原值。
        </p>
        <div className="rp-totals">
          <b>玩家</b>
          {streetTitles.map((s) => (
            <b key={s}>{s}</b>
          ))}
          {next.rows.map((r, i) => (
            <div key={i}>
              <strong>{playerName(hand, i)}</strong>
              {r.streets.map((v, j) => {
                const old = hand.rows[i].streets[j]
                return (
                  <span key={j} className={old !== v ? 'rp-new' : ''}>
                    {old !== v && old !== null && <del>{chips(old)}</del>}
                    {chips(v)}
                  </span>
                )
              })}
            </div>
          ))}
        </div>
        {issue ? (
          <p role="alert" className="neg">
            {issue}
          </p>
        ) : (
          overwrites.length > 0 && (
            <label className="rp-confirm">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => approve(e.currentTarget.checked)}
              />
              确认更新或清空已记录的 {overwrites.length} 项合计
            </label>
          )
        )}
        {failure && (
          <p role="alert" className="neg">
            {failure}
          </p>
        )}
        <button
          disabled={!changed || !!issue || (!!overwrites.length && !approved)}
          className="primary"
          onClick={submit}
        >
          <Check size={18} />
          {demo ? '应用到示例' : '保存并回放'}
        </button>
        <small>仅核对已记录的筹码及基本行动，座次顺序和漏记步骤需自行核对。</small>
      </section>
    </div>
  )
}
