import { useEffect, useRef, useState } from 'react'
import {
  Download,
  Upload,
  GitBranch,
  RotateCcw,
  ChevronLeft,
  Eye,
  SlidersHorizontal,
  Check,
  Play,
} from 'lucide-react'
import { type Tree, type Job, exampleJob, trace, outline, actionName, holes, unpack } from './tree'
import { PlayingCard, CardPicker } from './CardUI'
import { parseCards } from './cards'
import { readCombos } from './solver'
import { download } from './storage'
import { type Hand, type Rule } from './model'
import Worker14 from './treeWorker?worker'
import prior from './turnCheck.json'
import test from './turnCheck14.json'
import { study } from './treeCFR'
import { reviewNode } from './treeReview'
import { TreeDiagnostics, ActionFeedback, chips } from './TreeDiagnostics'
import { keep, saved, loadSaved, forget, pack, type Saved } from './treeShelf'
import './studio.css'
const pct = (x: number) => (x > 0 && x < 0.0005 ? '<0.05%' : (100 * x).toFixed(1) + '%')
const theme = ['#087e72', '#3169ec', '#8553c4', '#bb4b50']
const tint = (a: string, i: number) => theme[a === 'f' ? 3 : i]
const Cards = ({ cards }: { cards: string[] }) => (
  <span className="pc-group">
    {cards.map((c) => (
      <PlayingCard card={c} key={c} />
    ))}
  </span>
)
const initial = (q: Job) => ({
  pot: String(q.pot),
  stack: String(q.stack),
  board: q.board.join(' '),
  ip: q.ip.join(', '),
  oop: q.oop.join(', '),
  bets: q.bets.join(', '),
  raises: q.raises.join(', '),
  steps: String(q.steps),
})
type Form = ReturnType<typeof initial>
function make(form: Form): Job {
  const sizes = (s: string) =>
    s
      .split(/[,，\s]+/)
      .filter(Boolean)
      .map(Number)
  const q: Job = {
    format: 'pocket.tree.request.1',
    pot: +form.pot,
    stack: +form.stack,
    board: parseCards(form.board) ?? [],
    ip: readCombos(form.ip),
    oop: readCombos(form.oop),
    bets: sizes(form.bets),
    raises: sizes(form.raises),
    steps: +form.steps,
  }
  outline(q)
  return q
}
function loadHand(hand: Hand, rule: Rule | undefined, street: number): Form {
  const board = (parseCards(hand.board) ?? []).slice(0, 2 + street)
  const fields = {
    ...initial(exampleJob(false)),
    board: board.join(' '),
    ip: '',
    oop: '',
    stack: '',
    pot: '',
    steps: street === 1 ? '60' : '500',
  }
  if (hand.rows.length !== 2) return fields
  const early = hand.timeline?.actions.some((a) => a.street < street && ['allin', 'fold'].includes(a.kind))
  if (early) return fields
  const first = hand.timeline?.actions.find((a) => a.street === street)
  const oop = first?.seat ?? hand.rows.findIndex((r) => r.pos.trim().toUpperCase() === 'BB')
  const paid = hand.rows.map((r) =>
    r.streets.slice(0, street).reduce<number>((sum, x) => (x === null ? NaN : sum + x), 0),
  )
  if (oop >= 0) {
    fields.oop = hand.rows[oop].cards
    fields.ip = hand.rows[1 - oop].cards
  }
  if (paid[0] === paid[1] && paid[0] > 0) {
    fields.pot = String(paid[0] + paid[1])
    const left = Math.min(
      ...paid.map((v, i) => Math.min(hand.timeline?.stacks[i] ?? NaN, rule?.cap || Infinity) - v),
    )
    if (left > 0) fields.stack = String(left)
  }
  return fields
}
function Explorer({ tree, source }: { tree: Tree; source: string }) {
  const [path, set] = useState<string[]>([]),
    [guess, quiz] = useState<'frequency' | 'action' | null>(null),
    [pick, choose] = useState(0),
    [action, focus] = useState(0),
    [estimate, slider] = useState(50),
    [seen, reveal] = useState(false)
  const { board, pot, left, hands, m, history, player, mix, cards, end, reach, pairCount } = trace(tree, path)
  const q = tree.request,
    hand = hands[pick] ?? hands[0],
    hide = guess !== null && !seen,
    review = hand && reviewNode(tree, path, hand, pot)
  const stage = ['翻牌', '转牌', '河牌'][board.length - 3]
  const move = (next: string[]) => {
    set(next)
    reveal(false)
    choose(0)
    focus(0)
    slider(50)
  }
  const reset = () => move([])
  const active = !!hand && reach > 0
  const actions = m?.actions ?? []
  const price = m ? Math.max(...m.paid) - m.paid[m.seat] : 0
  const change = (i: number) => {
    choose(i)
    reveal(false)
    slider(50)
  }
  function mode(next: typeof guess) {
    quiz(guess === next ? null : next)
    reveal(false)
    slider(50)
    focus(0)
  }
  return (
    <section className="card stack explorer">
      <div className="between">
        <b>{source}</b>
        <button className="link" onClick={reset}>
          <RotateCcw size={15} />
          回起点
        </button>
      </div>
      <div className="studio-felt">
        <div className="between">
          <b>
            {stage} · {end ? '结束' : cards.length ? '待发牌' : (player ? '前位 OOP' : '后位 IP') + ' 行动'}
          </b>
          <span>底池 {pot}</span>
        </div>
        <Cards cards={board} />
        <div className="between">
          <span>有效余量 {left}</span>
          <span>{price && !end ? '需跟 ' + price : pairCount + ' 种合法配对'}</span>
        </div>
      </div>
      {!!path.length && (
        <div className="tree-trail">
          <button className="link" onClick={() => move(path.slice(0, -1))}>
            <ChevronLeft size={15} />
            上一步
          </button>
          {history.map((s, i) => (
            <button key={i} onClick={() => move(path.slice(0, i + 1))}>
              {s.length === 2 ? <PlayingCard card={s} /> : s}
            </button>
          ))}
        </div>
      )}
      {end ? (
        <div className="sl-info">{end}。可回到任一步，比较另一条行动线。</div>
      ) : cards.length ? (
        <div className="stack">
          <b>选择{board.length === 3 ? '转牌' : '河牌'}</b>
          <small>显示至少与一组底牌配对相容的牌。每组固定底牌各有 {48 - board.length} 张可发。</small>
          <div className="tree-deck">
            {cards.map((c) => (
              <button key={c} onClick={() => move([...path, c])}>
                <PlayingCard card={c} />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="between">
            <h3>组合策略</h3>
            <div className="lab-quiz-tools">
              <button
                className="secondary"
                aria-pressed={guess === 'frequency'}
                onClick={() => mode('frequency')}
              >
                <Eye size={16} />
                {guess === 'frequency' ? '退出练习' : '先猜频率'}
              </button>
              <button className="secondary" aria-pressed={guess === 'action'} onClick={() => mode('action')}>
                {guess === 'action' ? '退出盲练' : '行动盲练'}
              </button>
            </div>
          </div>
          <div className="tree-hands">
            {hands.map((entry, i) => (
              <button key={entry.h} onClick={() => change(i)} aria-pressed={i === pick}>
                <Cards cards={holes(entry.h)} />
                <span>{active ? '权重 ' + pct(entry.weight) : '不可达'}</span>
              </button>
            ))}
          </div>
          {review && <TreeDiagnostics review={review} actions={actions} pot={pot} hide={hide} />}
          {!active ? (
            <p className="sl-info">此路径在当前策略下未到达。可以探索分支，此处没有可解释的条件频率。</p>
          ) : hand.weight === 0 ? (
            <p className="sl-info">这组底牌几乎不经过该路径，换一组底牌查看。</p>
          ) : (
            <>
              {guess === 'action' &&
                review &&
                (seen ? (
                  <ActionFeedback review={review} actions={actions} choice={action} />
                ) : (
                  <div className="lab-choice">
                    <b>持这组底牌，你会怎样行动？</b>
                    <div>
                      {actions.map((a, i) => (
                        <button
                          key={a}
                          className="secondary"
                          onClick={() => {
                            focus(i)
                            reveal(true)
                          }}
                        >
                          {actionName(a)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              {guess === 'frequency' && (
                <div className="sl-info stack">
                  <label className="field">
                    估计当前组合采取该行动的频率
                    <select
                      value={action}
                      onChange={(e) => {
                        focus(+e.target.value)
                        reveal(false)
                      }}
                    >
                      {actions.map((a, i) => (
                        <option value={i} key={a}>
                          {actionName(a)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="between">
                    <input
                      type="range"
                      aria-label="预估频率"
                      min="0"
                      max="100"
                      value={estimate}
                      disabled={seen}
                      onChange={(e) => slider(+e.target.value)}
                    />
                    <b>{estimate}%</b>
                  </div>
                  {seen ? (
                    <p role="status">
                      与参考频率相差 {Math.abs(estimate - hand.freq[action] * 100).toFixed(1)}{' '}
                      个百分点。频率差不能直接换算成 EV 损失。
                    </p>
                  ) : (
                    <button className="primary" onClick={() => reveal(true)}>
                      <Check size={16} />
                      对照策略
                    </button>
                  )}
                </div>
              )}
              {!hide && (
                <div className="studio-spectrum">
                  {hand.freq.map((p, i) => (
                    <span key={i} style={{ width: 100 * p + '%', background: tint(actions[i], i) }} />
                  ))}
                </div>
              )}
            </>
          )}
          <div className="tree-actions">
            <div>
              <span>推演</span>
              <span>频率</span>
              <span>范围</span>
              <span>EV</span>
              <span>损失</span>
            </div>
            {actions.map((a, i) => (
              <button key={a} onClick={() => move([...path, a])}>
                <span>
                  <i style={{ background: tint(a, i) }} />
                  {actionName(a)}
                </span>
                <b>{hide || !active || hand.weight === 0 ? '—' : pct(hand.freq[i])}</b>
                <span>{hide || !active ? '—' : pct(mix[i])}</span>
                <span>{hide || !hand.ev ? '—' : chips(hand.ev[i])}</span>
                <span>{hide || !review?.losses ? '—' : chips(review.losses[i])}</span>
              </button>
            ))}
          </div>
          <small>
            点行动行可继续推演。频率指所选组合，范围列为全范围的加权频率。加注金额含补跟。EV
            按该行动后双方沿用各自策略计算，扣除从此刻起投入的筹码，弃牌为零。损失等于最高行动 EV 减去该行动
            EV。
            {price > 0 ? '若跟注后直接摊牌，保本权益为 ' + pct(price / (pot + price)) + '。' : ''}
          </small>
        </>
      )}
      <details>
        <summary>模型与误差</summary>
        <p>
          起始底池 {q.pot}，每人后手 {q.stack}。前位 {q.oop.join('、')}，后位 {q.ip.join('、')}
          。各合法配对起始等权，无抽水。每街最多一次下注及三次加注，可过牌加注，超出后手截到全下。
        </p>
        <p>
          下注为底池的 {q.bets.map((x) => +x.toFixed(2) + '%').join(' / ')}。
          {q.raises.length
            ? '加注先补齐，再加补齐后底池的 ' + q.raises.map((x) => x + '%').join(' / ') + '。'
            : '不开放加注。'}
          金额取整，重合尺度合并。
        </p>
      </details>
      <div className="studio-gap">
        <span>{q.steps.toLocaleString()} 轮 · NashConv / 底池</span>
        <b>{tree.reportedGap.toFixed(4)}%</b>
      </div>
      {tree.reportedGap > 0.1 && (
        <small className="neg">当前误差较大。建议增加迭代或减少尺度，再比较策略。</small>
      )}
    </section>
  )
}
function Evidence() {
  return (
    <details className="card studio-evidence">
      <summary>TexasSolver 与 OpenSpiel 怎样交叉校验？</summary>
      <p>
        两份预设来自 1.4 版 TexasSolver。转牌树固定四组合法底牌配对，每组枚举 44 张河牌。OpenSpiel 重建{' '}
        {test.nodes.toLocaleString()} 个节点、{test.infosets.toLocaleString()}{' '}
        个信息集，按真实牌堆重算各版策略的最佳回应收益，再独立训练 CFR+。
      </p>
      <table>
        <thead>
          <tr>
            <th>转牌起算</th>
            <th>迭代</th>
            <th>NashConv / 底池</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['TexasSolver 原版', 2001, test.upstream],
            ['TS 1.3 · DCFR', 2001, prior.adjusted],
            ['TS 1.4 · CFR+', 2001, test.adjusted],
            ['OpenSpiel', test.openSteps, test.open],
          ].map(([k, n, g]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{n}</td>
              <td>{(+g).toFixed(4)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        1.4
        保留双人发牌时扣除四张底牌的修正。每轮先按轮次和自身到达率累积策略，再更新遗憾并截断负值。上表用原始精度，手机展示用压缩频率复算，存在量化误差。
      </p>
      <p>
        翻牌例后手 150，每组枚举 45 × 44 条转河路径。完整树各跑 401 轮，1.3 版 TexasSolver 的后位 EV 为
        53.004253，NashConv 占初始底池 0.139627%。1.4 版为 53.008054 和 0.063828%。OpenSpiel 对应为 53.008088
        和 0.058988%。转牌例后手 300，重新指定等权范围。两例不可拼成同一局。
      </p>
      <p>
        数值越低，双方分别单独改变策略的合计收益越小。误差只适用于给定范围和行动树，无从保证任一局部节点或现实多人局的准确度。
      </p>
    </details>
  )
}
export function TreeLab({
  hand,
  rule,
  go,
  onPractice,
}: {
  onPractice?: () => void
  hand?: Hand
  rule?: Rule
  go: (n: number, q?: string) => void
}) {
  const [view, select] = useState(hand ? 2 : 0),
    [form, set] = useState<Form>(() =>
      hand ? loadHand(hand, rule, 1) : initial({ ...exampleJob(false), steps: 500 }),
    ),
    [error, warn] = useState(''),
    [tree, display] = useState<Tree>(),
    [source, label] = useState(''),
    [busy, status] = useState(''),
    [rev, refresh] = useState(0)
  const [records, shelf] = useState<Saved[]>([]),
    [feedback, inform] = useState('')
  function list() {
    saved()
      .then(shelf)
      .catch(() => inform('浏览器未开放策略存储。仍可导出 JSON。'))
  }
  useEffect(list, [])
  async function storeTree() {
    if (!tree) return
    try {
      const name =
        tree.request.board.join(' ') + ' · 底池 ' + tree.request.pot + ' · 后手 ' + tree.request.stack
      await keep({ name, source, job: tree.request, at: Date.now() }, tree)
      inform('已存到本机策略库。')
      list()
    } catch {
      inform('未能保存到本机，请导出策略文件。')
    }
  }
  async function restore(x: Saved) {
    stop()
    const id = serial.current
    try {
      const raw = await loadSaved(x)
      if (id !== serial.current) return
      update(initial(x.job))
      select(2)
      if (!raw) throw Error('找不到策略。')
      calculate(
        x.job,
        raw,
        x.source.replace(/( · 已存)+$/, '') + ' · 已存',
        '已载入。按保存的压缩频率重新计算，历史检查点不随文件保存。',
      )
    } catch {
      stop()
      warn('未能载入该记录，请重新计算。')
    }
  }
  const worker = useRef<Worker | null>(null),
    input = useRef<HTMLInputElement>(null),
    serial = useRef(0)
  function stop() {
    serial.current++
    worker.current?.terminate()
    worker.current = null
    status('')
  }
  function calculate(job: Job, raw: unknown, caption: string, note = '') {
    const id = serial.current
    const done = (result: Tree) => {
      if (id !== serial.current) return
      stop()
      display(result)
      label(caption)
      inform(note)
    }
    status(raw ? '正在重算行动 EV 与全局误差…' : '正在构建行动树…')
    if (typeof Worker === 'undefined') {
      if (!raw) throw Error('此浏览器不支持后台求解，请更换支持 Web Worker 的浏览器。')
      done(study(job, unpack(raw, job)))
      return
    }
    const w = new Worker14()
    worker.current = w
    w.onmessage = ({ data }) => {
      if (id !== serial.current) return
      if (data.step) {
        status(data.step === job.steps ? '正在复核收益与误差…' : '迭代 ' + data.step + ' / ' + job.steps)
        return
      }
      if (data.error) {
        stop()
        warn(data.error)
      } else done(data.tree)
    }
    w.onerror = () => {
      if (id !== serial.current) return
      stop()
      warn('求解进程中断，请缩小行动树重试。')
    }
    w.postMessage({ job, raw })
  }
  function update(fields: Partial<Form>) {
    stop()
    inform('')
    display(undefined)
    set({ ...form, ...fields })
    warn('')
  }
  useEffect(() => {
    if (view === 2) return () => worker.current?.terminate()
    const id = ++serial.current
    status('正在读取策略…')
    fetch(view === 0 ? './flop.json' : './turn.json')
      .then((r) => r.json())
      .then((raw) => {
        if (serial.current !== id) return
        if (!raw) throw Error('策略文件为空。')
        calculate(exampleJob(view === 0), raw, 'TexasSolver 1.4 · CFR+')
      })
      .catch(() => {
        if (id === serial.current) {
          stop()
          warn('无法读取策略。请联网刷新一次，完成离线缓存。')
        }
      })
    return () => {
      if (id === serial.current) {
        serial.current++
        worker.current?.terminate()
      }
    }
  }, [view, rev])
  function change(i: number) {
    stop()
    inform('')
    display(undefined)
    warn('')
    select(i)
    refresh((r) => r + 1)
  }
  async function run(mode: 'file' | 'solve' | 'import', file?: File) {
    stop()
    warn('')
    inform('')
    const id = serial.current
    try {
      const job = make(form)
      if (mode === 'file') return download('job.json', JSON.stringify(job, null, 2), 'application/json')
      if (file && file.size > 24e6) throw Error('结果文件超过 24 MB。请减少尺度或组合。')
      display(undefined)
      status(file ? '复核策略…' : '正在构建行动树…')
      const raw = file ? JSON.parse(await file.text()) : undefined
      if (id !== serial.current) return
      if (file && !raw) throw Error('策略文件为空。')
      calculate(job, raw, file ? '外部策略 · 本机复核' : 'Pocket CFR+ · 本机')
    } catch (e) {
      stop()
      warn((e as Error).message)
    }
  }
  const write = (k: keyof Form, name: string, example?: string) => (
    <label className="field">
      {name}
      <input
        value={form[k]}
        placeholder={example}
        onChange={(e) => update({ [k]: e.target.value })}
        inputMode={['steps', 'pot', 'stack'].includes(k) ? 'numeric' : 'text'}
      />
    </label>
  )
  return (
    <div className="stack sl studio">
      <div className="sl-presets">
        {['翻牌起算', '转牌起算', '自定义'].map((x, i) => (
          <button key={i} className="secondary" aria-pressed={view === i} onClick={() => change(i)}>
            {x}
          </button>
        ))}
      </div>
      {onPractice && (
        <button className="lab-cross-link" onClick={onPractice}>
          <GitBranch size={18} />
          <span>
            <b>双引擎实战训练</b>
            <small>比较行动 EV，按收益损失练习</small>
          </span>
        </button>
      )}
      {!!records.length && (
        <details className="card">
          <summary>本机策略库 · {records.length} 份</summary>
          {records.map((x) => (
            <div key={x.at} className="between">
              <button className="link" onClick={() => restore(x)}>
                {x.name} · {new Date(x.at).toLocaleString('zh-CN')}
              </button>
              <button
                className="neg"
                onClick={async () => {
                  if (confirm('删除这份保存在本机的策略？')) {
                    try {
                      await forget(x)
                      list()
                    } catch {
                      warn('删除失败')
                    }
                  }
                }}
              >
                删除
              </button>
            </div>
          ))}
          <small>与账本分开存储，不随账本备份。换设备前可逐份载入并导出。</small>
        </details>
      )}
      {view === 2 && (
        <section className="card stack">
          <div className="row">
            <SlidersHorizontal size={18} />
            <h3>双人翻后 · 多尺度</h3>
          </div>
          {hand && (
            <div className="sl-info">
              从回放带入。请核对位置、起始底池与有效后手，补全双方可能的底牌。多人局请另设双人情景。
              <div className="sl-presets">
                {['翻牌', '转牌', '河牌'].map((s, i) => (
                  <button className="link" key={s} onClick={() => update(loadHand(hand, rule, i + 1))}>
                    带入{s}
                  </button>
                ))}
              </div>
            </div>
          )}
          <CardPicker
            label="起始公共牌"
            value={form.board}
            max={5}
            blocked={[]}
            onChange={(board) => update({ board })}
          />
          <div className="sl-chips">
            {write('pot', '起始底池')}
            {write('stack', '有效后手')}
            {write('steps', '迭代轮数')}
          </div>
          <div className="sl-io">
            {write('oop', '前位 OOP', 'KdQd, 8d8c')}
            {write('ip', '后位 IP', 'AsQs, JsTs')}
          </div>
          <div className="sl-io">
            {write('bets', '下注比例 %')}
            {write('raises', '加注比例 %', '留空关闭加注')}
          </div>
          <small>
            选 3–5 张公共牌。每人至少 1 组具体底牌，逗号分隔。翻牌、转牌、河牌起算上限依次为 8、16、48
            组。手机试算另受树规模和轮数限制。每街共用上述尺度，最多各两档。加注额按补跟后的底池计算，筹码不足时转全下。双人、零抽水。每人仅填一组时相当于双方明牌。
          </small>
          <button className="primary" disabled={!!busy} onClick={() => run('solve')}>
            <Play size={16} />
            本机求解多街 CFR+
          </button>
          <details>
            <summary>用电脑运行 TexasSolver</summary>
            <p>
              联网下载工具包并导出请求，按 solver/README.md
              运行独立求解器，再在同一组参数下导入结果。程序重建决策树，核对每条路径并重新计算行动 EV 与
              NashConv。导入和保存的策略只包含最终快照。
            </p>
            <a className="link" href="./Pocket-Solver-1.4.zip" download>
              下载适配器、补丁与复核脚本
            </a>
            <pre>python pocket_tree.py job.json tree.json --solver /path/to/console_solver</pre>
            <div className="sl-io">
              <button className="secondary" disabled={!!busy} onClick={() => run('file')}>
                <Download size={15} />
                导出请求
              </button>
              <button className="secondary" disabled={!!busy} onClick={() => input.current?.click()}>
                <Upload size={15} />
                导入策略
              </button>
            </div>
            <input
              hidden
              type="file"
              accept=".json"
              ref={input}
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void run('import', f)
              }}
            />
          </details>
        </section>
      )}
      {busy && (
        <div className="card between" role="status">
          {busy}
          {view === 2 && (
            <button className="link" onClick={stop}>
              停止
            </button>
          )}
        </div>
      )}
      {error && (
        <div role="alert" className="card neg">
          {error}
        </div>
      )}
      {tree && <Explorer key={view + '-' + serial.current} tree={tree} source={source} />}
      {tree && (
        <div className="sl-io">
          <button className="secondary" onClick={storeTree}>
            保存到本机
          </button>
          <button
            className="secondary"
            onClick={() => download('tree.json', JSON.stringify(pack(tree)), 'application/json')}
          >
            导出策略文件
          </button>
        </div>
      )}
      {feedback && <small role="status">{feedback}</small>}
      <Evidence />
      <button className="secondary" onClick={() => go(14, 'audit-1')}>
        练习 · 怎样判断求解结果是否可信？
      </button>
      <div className="sl-io">
        <button className="secondary" onClick={() => go(13)}>
          河牌基准
        </button>
        <button className="secondary" onClick={() => go(14)}>
          <GitBranch size={16} />
          进阶训练
        </button>
      </div>
    </div>
  )
}
