import { useEffect, useRef, useState } from 'react'
import { Calculator, ChevronDown, Dices, Eraser, Minus, UserPlus, X } from 'lucide-react'
import { CardPicker, PlayingCard } from './CardUI'
import { parseCards } from './cards'
import { matrix, seats } from './lessons'
import { splitPots, potName, type Contributions, type PotResult } from './sidePots'
import { equitySteps, parseRange, rangeCombos, type EquitySeat, type EquityResult } from './equity'

type Seed = {
  contributions?: Contributions
  board: string
  dead?: string[]
  players: { name: string; cards: string }[]
}
type Player = {
  invested?: string
  name: string
  mode: 'cards' | 'range' | 'random'
  cards: string
  range: string
}
type Draft = { split?: boolean; folded?: string[]; board: string; dead?: string[]; players: Player[] }
const colors = [
  '#2859ed',
  '#009573',
  '#e67b26',
  '#9254d5',
  '#db4872',
  '#188eb7',
  '#9d771d',
  '#5e7191',
  '#579133',
  '#a24b3c',
]
const modes = [
  ['cards', '手牌'],
  ['range', '范围'],
  ['random', '随机'],
] as const
function player(name: string, cards = '', mode: Player['mode'] = 'cards', range = ''): Player {
  return { name, mode, cards, range }
}
function initial(seed?: Seed): Draft {
  if (!seed) return { board: 'Ts Js Ad', players: [player('我', 'Qs Ks'), player('对手 1', 'Ah Ac')] }
  const players = seed.players.map(({ name, cards }, i) =>
    player(name || '玩家 ' + (i + 1), cards, cards.trim() ? 'cards' : 'random'),
  )
  while (players.length < 2) players.push(player('玩家 ' + (players.length + 1), '', 'random'))
  const known = seed.contributions
  if (known && known.live.length === players.length) {
    players.forEach((p, i) => {
      p.invested = String(known.live[i])
    })
    return { board: seed.board, players, dead: seed.dead, split: true, folded: known.folded.map(String) }
  }
  return { board: seed.board, players, dead: seed.dead }
}
function newOpponent(players: Player[]) {
  let index = 1
  while (players.some((p) => p.name === '对手 ' + index)) index++
  return player('对手 ' + index, '', 'random')
}
const pct = (fraction: number) => (fraction * 100).toFixed(2) + '%'
const known = (p: Player) => (p.mode === 'cards' ? (parseCards(p.cards) ?? []) : [])
function asSeat(p: Player): EquitySeat {
  if (p.mode === 'range') return { range: p.range }
  if (p.mode === 'random') return { random: true }
  const cards = parseCards(p.cards)
  if (cards?.length !== 2) throw Error('请为「' + p.name + '」选两张不同的底牌，或改用范围、随机模式。')
  return { cards }
}
function rangeInfo(input: string, blocked: string[]) {
  try {
    const weights = parseRange(input)
    const combos = rangeCombos(input)
    const count = combos.filter(({ cards }) => !cards.some((card) => blocked.includes(card))).length
    return { weights, text: count + ' / ' + combos.length + ' 组可用', error: !count }
  } catch (e) {
    return {
      weights: new Map<string, number>(),
      text: input.trim() ? (e as Error).message : '可输入范围、套用示例或点选矩阵。',
      error: !!input.trim(),
    }
  }
}

function RangeEditor({
  name,
  value,
  onChange,
  blocked,
}: {
  name: string
  value: string
  onChange: (s: string) => void
  blocked: string[]
}) {
  const [weight, pick] = useState(100)
  const [zoom, resize] = useState(false)
  const [expanded, expand] = useState(false)
  const { weights, text, error } = rangeInfo(value, blocked)
  const invalid = error && !weights.size
  function toggle(hand: string) {
    if (invalid) return
    const next = new Map(weights)
    if (next.get(hand) === weight) next.delete(hand)
    else next.set(hand, weight)
    onChange(Array.from(next, ([h, w]) => (w === 100 ? h : h + ':' + w)).join(' '))
  }
  return (
    <div className="eq-editor">
      <textarea
        aria-label={name + ' 手牌范围'}
        value={value}
        placeholder="QQ+, AJs+, AKo:50"
        maxLength={4000}
        rows={2}
        spellCheck={false}
        autoCapitalize="off"
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="between eq-tools">
        <select
          aria-label={name + ' 范围示例'}
          value=""
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value)
          }}
        >
          <option value="" disabled>
            套用示例
          </option>
          <option value="QQ+, AJs+, AKo:50">强牌与混合权重</option>
          <option value="22-99, A2s-A5s, T9s-65s">小对子与同花牌</option>
          {seats.map((s) => (
            <option key={s.id} value={s.range}>
              {s.id} 开池 · 六人桌教学
            </option>
          ))}
          <option value={matrix.map((cell) => cell.hand).join(' ')}>全部 169 类</option>
        </select>
        <small className={error ? 'neg' : ''} role="status">
          {text}
        </small>
      </div>
      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>
          编辑 169 格范围矩阵
          <ChevronDown size={17} />
        </summary>
        <div className="between">
          <label className="row">
            权重
            <select value={weight} aria-label={name + ' 矩阵权重'} onChange={(e) => pick(+e.target.value)}>
              {[100, 75, 50, 25].map((w) => (
                <option key={w} value={w}>
                  {w}%
                </option>
              ))}
            </select>
          </label>
          <button className="link" onClick={() => resize(!zoom)}>
            {zoom ? '缩小' : '放大'}
          </button>
          <button className="link" onClick={() => onChange('')}>
            清空范围
          </button>
        </div>
        {expanded && (
          <div className="eq-scroll">
            <div className={'eq-matrix' + (zoom ? ' eq-zoom' : '')}>
              {matrix.map(({ hand, kind }) => {
                const w = weights.get(hand) ?? 0
                return (
                  <button
                    key={hand}
                    disabled={invalid}
                    className={
                      w ? 'eq-active' : kind === '口袋对子' ? 'eq-pair' : kind === '同花' ? 'eq-suited' : ''
                    }
                    aria-label={hand + ' ' + w + '%'}
                    title={hand + ' ' + w + '%'}
                    aria-pressed={!!w}
                    style={
                      w
                        ? { background: 'linear-gradient(to right,#2859ed ' + w + '%,#5e79b4 ' + w + '%)' }
                        : undefined
                    }
                    onClick={() => toggle(hand)}
                  >
                    {hand}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <p className="muted">
          {invalid
            ? '请先修正范围文本或清空范围。'
            : '点选牌类设定权重，同一权重再点取消。上三角为同花，下三角为非同花。'}
        </p>
      </details>
      <details>
        <summary>
          范围怎么写？
          <ChevronDown size={17} />
        </summary>
        <p className="muted">
          AA 是一对 A，AKs 是同花，AKo 是非同花，AK 包括两种。QQ+ 包含 QQ、KK、AA，AJs+ 包含
          AJs、AQs、AKs。区间可以写成 77-JJ、A2s-A5s、T9s-76s。
        </p>
        <p className="muted">
          逗号或空格分隔。AKo:50 表示每个 AKo 组合的相对权重为 50%，省略权重时按 100%
          计算，重复牌类取最后一次设置。可用数只扣除公共牌和已知底牌，计算时再排除各范围间的冲突。
        </p>
      </details>
    </div>
  )
}
function PlayerName({ index, name }: { index: number; name: string }) {
  return (
    <span className="eq-name">
      <i style={{ background: colors[index] }} />
      {name}
    </span>
  )
}
const amount = (x: number) =>
  (Math.abs(x) < 0.005 ? 0 : x).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
function potDraft(draft: Draft) {
  const { players, folded = [] } = draft
  if (!draft.split) return {}
  try {
    const read = (v?: string) => {
      if (!v || !/^\d+$/.test(v)) throw Error('请逐人填写累计投入。若有人已弃牌，其投入单独填写。')
      return Number(v)
    }
    const contributions = { live: players.map((p) => read(p.invested)), folded: folded.map(read) }
    return { contributions, summary: splitPots(contributions) }
  } catch (e) {
    return { issue: (e as Error).message }
  }
}
function PotResults({ result, players }: { result: PotResult; players: Player[] }) {
  return (
    <div className="eq-payout stack">
      <div className="between">
        <h3>期望回收</h3>
        <small>已投 {amount(result.total)} 分</small>
      </div>
      <div className="eq-net">
        <span>玩家</span>
        <span>投入</span>
        <span>回收</span>
        <span>净额</span>
        {players.map((p, i) => (
          <div key={i}>
            <PlayerName name={p.name} index={i} />
            <span>{amount(Number(p.invested))}</span>
            <b>{amount(result.expected[i])}</b>
            <b className={result.net[i] >= 0 ? 'pos' : 'neg'}>
              {result.net[i] >= 0.005 ? '+' : ''}
              {amount(result.net[i])}
            </b>
          </div>
        ))}
        {!!result.foldedChips && (
          <div>
            <span>已弃牌</span>
            <span>{amount(result.foldedChips)}</span>
            <b>0</b>
            <b className="neg">−{amount(result.foldedChips)}</b>
          </div>
        )}
      </div>
      {result.refunds.map(
        (n, i) =>
          n > 0 && (
            <p className="eq-refund" key={i}>
              退回 {players[i].name} {amount(n)} 分，已计入回收。
            </p>
          ),
      )}
      {result.pots.map((pot, i) => (
        <div className="eq-pot" key={i}>
          <div className="between">
            <b>
              {potName(i)} · {amount(pot.amount)} 分
            </b>
            <small>权益 / 期望分得</small>
          </div>
          <div className="eq-bar" aria-hidden>
            {pot.eligible.map((j) => (
              <i key={j} style={{ width: pot.equity[j] * 100 + '%', background: colors[j] }} />
            ))}
          </div>
          {pot.eligible.map((j) => (
            <div key={j} className="eq-pot-line">
              <PlayerName name={players[j].name} index={j} />
              <span>{pct(pot.equity[j])}</span>
              <strong>{amount(pot.amount * pot.equity[j])} 分</strong>
            </div>
          ))}
        </div>
      ))}
      <p className="muted">
        假设此后无人再投入或弃牌。每池按有资格者的牌力单独分配，同牌力均分，保留小数。净额为期望回收减累计投入，不含抽水或整数零头规则。此处结果不写入账本。
      </p>
    </div>
  )
}
function Results({ result, players }: { result: EquityResult; players: Player[] }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panel.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  return (
    <div ref={panel} className="card stack eq-results" role="status">
      <div className="between">
        <h3>{result.settlement ? '分池结果' : '摊牌权益'}</h3>
        <small>
          {result.exact ? '精确枚举' : '随机模拟'} · {result.trials.toLocaleString('en-US')}
          {result.exact ? ' 种发牌' : ' 次'}
        </small>
      </div>
      {result.settlement && (
        <>
          <PotResults result={result.settlement} players={players} />
          <h3>主池摊牌权益</h3>
        </>
      )}
      <div className="eq-bar" aria-hidden>
        {result.shares.map(({ equity }, i) => (
          <i key={i} style={{ width: equity * 100 + '%', background: colors[i] }} />
        ))}
      </div>
      <div>
        <div className="eq-line">
          <span>玩家</span>
          <span>独赢</span>
          <span>平局</span>
          <span>权益</span>
        </div>
        {players.map((p, i) => {
          const { equity, tie, win } = result.shares[i]
          return (
            <div className="eq-line" key={i}>
              <div>
                <PlayerName name={p.name} index={i} />
                {p.mode === 'cards' ? (
                  <div className="eq-hand">
                    {known(p).map((card) => (
                      <PlayingCard key={card} card={card} />
                    ))}
                  </div>
                ) : (
                  <small>{p.mode === 'random' ? '随机' : '范围'}</small>
                )}
              </div>
              <span>{pct(win)}</span>
              <span>{pct(tie)}</span>
              <strong>{pct(equity)}</strong>
            </div>
          )
        })}
      </div>
      <p className="muted">
        平局率指参与平分的概率。权益包含独赢概率，以及平局时按获胜人数均分的份额。
        {result.settlement ? '此表只列主池。' : '默认同池，开启分池可另计边池、弃牌者投入与退回。'}
      </p>
      {!result.exact && (
        <p className="muted">
          模拟结果会波动。单人权益估计的标准误最多约为 {(50 / Math.sqrt(result.trials)).toFixed(2)}{' '}
          个百分点。
        </p>
      )}
    </div>
  )
}

export function Equity({ seed }: { seed?: Seed }) {
  const [draft, update] = useState(() => initial(seed))
  const { board, players, dead = [], folded = [] } = draft
  const pot = potDraft(draft)
  const [samples, setSamples] = useState(40000)
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<EquityResult | null>(null)
  const [error, setError] = useState('')
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const fixed = [...dead, ...players.flatMap(known)]
  const community = parseCards(board) ?? []
  function stop() {
    window.clearTimeout(timer.current)
    setProgress(null)
    setError('')
    setResult(null)
  }
  function edit(next: Draft) {
    stop()
    update(next)
  }
  function change(i: number, patch: Partial<Player>) {
    edit({ ...draft, players: players.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  }
  function run() {
    stop()
    try {
      const parsed = parseCards(board)
      if (!parsed) throw Error('请检查公共牌的格式和重复牌。')
      if (pot.issue) throw Error(pot.issue)
      const actions = equitySteps({
        board: parsed,
        players: players.map(asSeat),
        samples,
        dead,
        contributions: pot.contributions,
      })
      setProgress(0)
      function advance() {
        try {
          const start = performance.now()
          let fraction
          do {
            const next = actions.next()
            if (next.done) {
              setProgress(null)
              setResult(next.value)
              return
            }
            fraction = next.value
          } while (performance.now() - start < 10)
          setProgress(fraction)
          timer.current = window.setTimeout(advance, 0)
        } catch (e) {
          setProgress(null)
          setError((e as Error).message)
        }
      }
      timer.current = window.setTimeout(advance, 0)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <div className="stack eq">
      <section className="card stack eq-board">
        <div className="between eq-head">
          <div className="row">
            <button className="secondary" onClick={() => edit(initial())}>
              单挑示例
            </button>
            <button
              className="secondary"
              onClick={() =>
                edit({
                  board: 'Qh 8s 6s',
                  players: [
                    player('我', 'As Qs'),
                    player('对手 1', '', 'range', 'QQ+, AJs+, AKo:50'),
                    player('对手 2', '', 'random'),
                  ],
                })
              }
            >
              三人范围
            </button>
            <button
              className="secondary"
              onClick={() =>
                edit(
                  initial({
                    board: '2c 5d 8h 9s Jc',
                    players: [
                      { name: '我', cards: 'As Ac' },
                      { name: '对手 1', cards: 'Kh Kc' },
                      { name: '对手 2', cards: 'Qs Qd' },
                    ],
                    contributions: { live: [60, 150, 200], folded: [30] },
                  }),
                )
              }
            >
              边池示例
            </button>
            {seed && (
              <button className="link" onClick={() => edit(initial(seed))}>
                还原复盘
              </button>
            )}
          </div>
          <button
            className="link"
            onClick={() => edit({ board: '', players: [player('我'), player('对手 1')] })}
          >
            <Eraser size={16} />
            清空
          </button>
        </div>
        <CardPicker
          label="公共牌"
          max={5}
          value={board}
          blocked={fixed}
          onChange={(value) => edit({ ...draft, board: value })}
        />
        <small>翻牌前留空，翻牌、转牌、河牌分别选 3、4、5 张。</small>
        <details className="eq-dead" open={!!dead.length}>
          <summary>
            排除已知弃牌{dead.length ? ' · ' + dead.length + ' 张' : ''}
            <ChevronDown size={17} />
          </summary>
          {!!dead.length && (
            <div className="eq-chips">
              {dead.map((card, index) => (
                <button
                  key={index}
                  aria-label={'移除弃牌 ' + card}
                  onClick={() => edit({ ...draft, dead: dead.filter((_, i) => i !== index) })}
                >
                  <PlayingCard card={card} />
                  <X size={14} />
                </button>
              ))}
            </div>
          )}
          {dead.length < 16 && (
            <CardPicker
              label="新增弃牌"
              max={Math.min(16 - dead.length, 2)}
              value=""
              blocked={[...fixed, ...community]}
              onChange={(value) => edit({ ...draft, dead: [...dead, ...(parseCards(value) ?? [])] })}
            />
          )}
          <small>只排除已知且已弃掉的牌，未知弃牌留空。点选已添加的牌可移除。</small>
        </details>
      </section>
      <section className="card eq-list">
        <div className="between eq-title">
          <h3>参与玩家</h3>
          <small>{players.length} / 10 人</small>
        </div>
        {players.map((p, i) => (
          <div className="eq-player" key={i + '-' + p.name}>
            <div className="between">
              <PlayerName name={p.name} index={i} />
              <div className="row eq-switch">
                <div className="row" role="group" aria-label={p.name + ' 底牌模式'}>
                  {modes.map(([mode, label]) => (
                    <button key={mode} aria-pressed={p.mode === mode} onClick={() => change(i, { mode })}>
                      {label}
                    </button>
                  ))}
                </div>
                {players.length > 2 && (
                  <button
                    className="eq-remove"
                    aria-label={'移除' + p.name}
                    onClick={() => edit({ ...draft, players: players.filter((_, j) => i !== j) })}
                  >
                    <Minus size={16} />
                  </button>
                )}
              </div>
            </div>
            {p.mode === 'cards' ? (
              <CardPicker
                label={p.name + ' 底牌'}
                max={2}
                value={p.cards}
                blocked={[...dead, ...community, ...players.filter((_, j) => i !== j).flatMap(known)]}
                onChange={(value) => change(i, { cards: value })}
              />
            ) : p.mode === 'random' ? (
              <small className="row">
                <Dices size={17} />
                从剩余牌中等概率抽取两张
              </small>
            ) : (
              <RangeEditor
                name={p.name}
                value={p.range}
                blocked={[...community, ...fixed]}
                onChange={(range) => change(i, { range })}
              />
            )}
          </div>
        ))}
        {players.length + (draft.split ? folded.length : 0) < 10 && (
          <button
            className="secondary eq-add"
            onClick={() => edit({ ...draft, players: [...players, newOpponent(players)] })}
          >
            <UserPlus size={18} />
            添加玩家
          </button>
        )}
      </section>
      <section className="card stack eq-pots">
        <div className="between">
          <h3>主池与边池</h3>
          <button
            className="eq-pot-switch"
            role="switch"
            aria-checked={!!draft.split}
            aria-label="按投入分池"
            onClick={() => edit({ ...draft, split: !draft.split })}
          >
            {draft.split ? '已开启' : '按投入分池'}
            <i />
          </button>
        </div>
        {draft.split ? (
          <>
            <small>
              填每人整手累计投入，单位为筹码分。已退回的部分先扣除。未退回且无人跟注的超额会自动退回。
            </small>
            <div className="eq-costs">
              {players.map((p, i) => (
                <label key={i}>
                  <PlayerName name={p.name} index={i} />
                  <input
                    inputMode="numeric"
                    aria-label={p.name + ' 累计投入'}
                    placeholder="累计投入"
                    maxLength={14}
                    value={p.invested ?? ''}
                    onChange={(e) => {
                      if (/^\d*$/.test(e.target.value)) change(i, { invested: e.target.value })
                    }}
                  />
                </label>
              ))}
              {folded.map((n, i) => (
                <div key={'f' + i}>
                  <label htmlFor={'eq-fold-' + i}>弃牌者 {i + 1}</label>
                  <input
                    id={'eq-fold-' + i}
                    inputMode="numeric"
                    aria-label={'弃牌者 ' + (i + 1) + ' 累计投入'}
                    placeholder="累计投入"
                    maxLength={14}
                    value={n}
                    onChange={(e) => {
                      if (/^\d*$/.test(e.target.value))
                        edit({ ...draft, folded: folded.map((v, j) => (j === i ? e.target.value : v)) })
                    }}
                  />
                  <button
                    className="link"
                    aria-label={'移除弃牌者 ' + (i + 1)}
                    onClick={() => edit({ ...draft, folded: folded.filter((_, j) => i !== j) })}
                  >
                    <X size={18} />
                  </button>
                </div>
              ))}
            </div>
            {players.length + folded.length < 10 && (
              <button className="link" onClick={() => edit({ ...draft, folded: [...folded, ''] })}>
                <UserPlus size={17} />
                添加弃牌者投入
              </button>
            )}
            <small>弃牌者只贡献筹码。已知其底牌时，在公共牌下方单独排除。</small>
            {pot.summary ? (
              <div className="eq-pot-summary">
                <b>投入合计 {amount(pot.summary.total)} 分</b>
                {pot.summary.pots.map((p, i) => (
                  <div key={i}>
                    <span>
                      {potName(i)} · {p.eligible.length} 人
                    </span>
                    <b>{amount(p.amount)} 分</b>
                  </div>
                ))}
                {pot.summary.refunds.map(
                  (n, i) =>
                    n > 0 && (
                      <div key={'r' + i}>
                        <span>退回 {players[i].name}</span>
                        <b>{amount(n)} 分</b>
                      </div>
                    ),
                )}
              </div>
            ) : (
              <small>{pot.issue}</small>
            )}
          </>
        ) : (
          <small>默认所有玩家争夺同一底池。若有人短码全下，可按累计投入计算各池权益与期望回收。</small>
        )}
      </section>
      <div className="card stack eq-run">
        <div className="between">
          <label className="row">
            模拟次数
            <select
              value={samples}
              onChange={(e) => {
                stop()
                setSamples(+e.target.value)
              }}
            >
              <option value={10000}>1 万</option>
              <option value={40000}>4 万</option>
              <option value={200000}>20 万</option>
            </select>
          </label>
          {progress === null ? (
            <button className="primary" onClick={run}>
              <Calculator size={18} />
              计算 Equity
            </button>
          ) : (
            <button className="secondary" onClick={stop}>
              停止计算 {Math.floor(progress * 100)}%
            </button>
          )}
        </div>
        {progress !== null && <progress aria-label="计算进度" value={progress} max="1" />}
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        <small>估计发牌组合不超过 25 万时自动精确枚举，更多时按所选次数模拟。所有计算都在本机完成。</small>
      </div>
      {result && <Results result={result} players={players} />}
    </div>
  )
}
