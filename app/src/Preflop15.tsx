import { useMemo, useState } from 'react'
import { ArrowRight, Download, Maximize2, Minimize2, RotateCcw } from 'lucide-react'
import { CardPicker } from './CardUI'
import { parseCards, signs } from './cards'
import { download } from './storage'
import {
  conditioned,
  depths,
  distributions,
  groups,
  hands,
  openingActions,
  parseScenario,
  pathWeights,
  positions,
  scenarioKey,
  type Scenario,
} from './preflop15.ts'
import './preflop15.css'
import { games } from './evPractice'
const examples = games.filter((g) => g.scenario && g.mode !== 'full' && g.id !== 'D200')

const percent = (v: number, d = 2) =>
  v > 0 && v < 0.005 / 100 ? '<0.01%' : Number((100 * v).toFixed(d)) + '%'
const num = (v: number, d = 2) => v.toLocaleString('zh-CN', { maximumFractionDigits: d })
const cards = (h: string) =>
  h[0] + signs[h[1] as keyof typeof signs] + ' ' + h[2] + signs[h[3] as keyof typeof signs]
const seats = ['opener', 'defender'] as const
const names: Record<string, string> = {
  UTG: '枪口',
  HJ: '劫位',
  CO: '关煞',
  BTN: '庄位',
  SB: '小盲',
  BB: '大盲',
}
function initialState(input?: string) {
  try {
    return parseScenario(input)
  } catch {
    return parseScenario()
  }
}
function exportRange(s: Scenario, m: ReturnType<typeof distributions>) {
  const head = [
    '位置',
    '翻后顺序',
    '牌类',
    '底牌组合',
    '公牌冲突',
    '开池概率',
    '面对开池跟注概率',
    '3bet 概率',
    '面对 3bet 跟注概率',
    '4bet 概率',
    '本人路径权重',
    '相容对手权重和',
    '归一化手牌概率',
  ]
  const rows = [head.join(',')]
  const a = openingActions(s)
  for (const side of ['ip', 'oop'] as const) {
    const which = side === 'ip' ? m.ranges.ipSeat : m.ranges.oopSeat
    const op = which === s.opener
    groups.forEach((list, i) => {
      const [open, flat, three, call, four] = a[i].map((x) => x / 100)
      for (const h of list) {
        const dead = s.board.includes(h.slice(0, 2)) || s.board.includes(h.slice(2))
        rows.push(
          [
            which,
            side.toUpperCase(),
            hands[i],
            h,
            +dead,
            op ? open : '',
            op ? '' : flat,
            op ? '' : three,
            op && open ? call : '',
            op && open ? four : '',
            m.ranges[side][h] || 0,
            m[side].other[h] || 0,
            m[side].probabilities[h] || 0,
          ].join(','),
        )
      }
    })
  }
  download(
    'Pocket-' + scenarioKey(s).replaceAll(':', '-') + '.csv',
    '\uFEFF' + rows.join('\r\n'),
    'text/csv;charset=utf-8',
  )
}

export function Preflop15({ initial, go }: { initial?: string; go: (n: number, q?: string) => void }) {
  const [s, change] = useState(() => initialState(initial))
  const [seat, setSeat] = useState<(typeof seats)[number]>('opener')
  const [zoom, enlarge] = useState(false)
  const [focus, setFocus] = useState('A5s')
  const [picked, pick] = useState('')
  const [mode, view] = useState<'path' | 'first' | 'reply'>('path')
  const m = useMemo(() => distributions(s), [s])
  const example = examples.find(
    (g) =>
      g.scenario === scenarioKey(s) ||
      (g.board.slice().sort().join() === s.board.slice().sort().join() &&
        g.scenario === scenarioKey({ ...s, board: g.board })),
  )
  const geo = m.ranges,
    opener = seat === 'opener',
    srp = s.line === 'srp'
  const which = geo.openerIP === opener ? 'ip' : 'oop',
    foe = which === 'ip' ? 'oop' : 'ip'
  const otherSeat = s[opener ? 'defender' : 'opener']
  const me = m[which],
    other = m[foe]
  const index = hands.indexOf(focus)
  const raw = openingActions(s)
  const selected = raw[index]
  const p = pathWeights(s, selected)[seat]
  const detail = groups[index]
  const lock = me.probabilities[picked] ? picked : (detail.find((h) => me.probabilities[h]) ?? '')
  const opp = lock ? conditioned(m.ranges[foe], lock) : null
  const top = opp
    ? hands
        .map((h, i) => ({ h, before: other.classes[i], now: opp.classes[i] }))
        .sort((a, b) => b.now - a.now)
        .slice(0, 5)
    : []
  const update = (patch: Partial<Scenario>) => {
    pick('')
    change({ ...s, ...patch })
  }
  const pickSeat = (next: typeof seat) => {
    setSeat(next)
    pick('')
    view('path')
  }
  const tabs = [
    ['path', '路径权重'],
    ['first', opener ? '首开' : '面对首开'],
    ...(opener && !srp ? [['reply', '面对 3bet']] : []),
  ]
  const screen = mode === 'reply' && (srp || !opener) ? 'path' : mode
  const river = opener ? (srp ? '开池' : '开池后跟 3bet') : srp ? '跟注开池' : '3bet'
  const legend =
    screen === 'path'
      ? [river, '其余路径']
      : screen === 'reply'
        ? ['4bet', '跟注', '弃牌']
        : opener
          ? ['开池', '弃牌']
          : ['3bet', '跟注', '弃牌']
  const actions = (r: number[]) => {
    const [open, flat, three, call, four] = r
    const path = pathWeights(s, r)[seat] * 100
    return screen === 'path'
      ? [path, 0, 100 - path]
      : screen === 'reply'
        ? [four, call, 100 - four - call]
        : opener
          ? [open, 0, 100 - open]
          : [three, flat, 100 - three - flat]
  }
  const [raise, call, fold] = actions(selected)
  const offPath = screen === 'reply' && !selected[0]
  const legal = detail.filter((h) => !s.board.includes(h.slice(0, 2)) && !s.board.includes(h.slice(2))).length
  const start = raw.reduce((sum, r, i) => sum + (r[0] * groups[i].length) / 100, 0)
  const freq = opener
    ? srp || !selected[0]
      ? selected[0] + '%'
      : selected[0] + '% × ' + selected[3] + '%'
    : selected[srp ? 1 : 2] + '%'
  const defaulted = useMemo(() => {
    try {
      parseScenario(initial)
      return false
    } catch {
      return true
    }
  }, [initial])
  const byPosition = positions.slice(0, -1).map((opener) => {
    const rows = openingActions({ ...s, opener, defender: 'BB' })
    const pct = rows.reduce((sum, r, i) => sum + (r[0] * groups[i].length) / 1326, 0)
    return { opener, pct, rate: rows[index][0] }
  })
  return (
    <div className="stack pf15">
      <section className="pf-banner">
        <div className="between">
          <span>6 人桌　/　双人看翻牌</span>
          <span>教学先验</span>
        </div>
        <h2>
          {s.opener} <span>对</span> {s.defender} <small>{srp ? '单加注池' : '3bet 池'}</small>
        </h2>
        <div className="pf-route">
          <b>
            {s.opener} 开至 {geo.open}
          </b>
          <ArrowRight size={14} />
          <b>
            {s.defender} {srp ? '跟注' : '加至 ' + geo.three}
          </b>
          {!srp && (
            <>
              <ArrowRight size={14} />
              <b>{s.opener} 跟注</b>
            </>
          )}
        </div>
        <div className="pf-numbers">
          <div>
            <strong>{geo.pot}</strong> BB <small>翻牌底池</small>
          </div>
          <div>
            <strong>{geo.stack}</strong> BB <small>每人后手</small>
          </div>
          <div>
            <strong>{num(geo.spr)}</strong>
            <small>后手 / 底池</small>
          </div>
        </div>
      </section>
      <section className="card stack pf-controls">
        {defaulted && <small>传入的情景无效，已从默认设置开始。</small>}
        <label className="field">
          载入题库中的位置与牌面
          <select
            className="pf-presets"
            value={example?.scenario || ''}
            onChange={(e) => {
              if (e.target.value) {
                update(parseScenario(e.target.value))
                pickSeat('opener')
              }
            }}
          >
            <option value="" disabled>
              自选范围与公共牌
            </option>
            {examples.map((g) => (
              <option key={g.id} value={g.scenario}>
                {g.title} · {g.board.map((c) => c[0] + signs[c[1] as keyof typeof signs]).join(' ')}
              </option>
            ))}
          </select>
        </label>
        {example && (
          <button
            className="link"
            onClick={() => go(17, example.mode === 'depth' ? example.id : example.scenario)}
          >
            练习此牌面 ·{' '}
            {example.mode === 'depth'
              ? '完整位置范围，三街下注'
              : example.mode === 'closed'
                ? '完整范围，仅翻牌下注'
                : '各取 5 组，三街下注'}{' '}
          </button>
        )}
        {example?.id === 'U40' && (
          <button className="primary" onClick={() => go(17, 'F40')}>
            练习此牌面 · 完整位置范围，三街下注
          </button>
        )}
        <div className="pf-select">
          <label className="field">
            开池者
            <select
              value={s.opener}
              onChange={(e) => {
                const opener = e.target.value
                update({
                  opener,
                  defender: positions.indexOf(opener) < positions.indexOf(s.defender) ? s.defender : 'BB',
                })
              }}
            >
              {positions.slice(0, -1).map((k) => (
                <option key={k} value={k}>
                  {k} · {names[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            应对者
            <select value={s.defender} onChange={(e) => update({ defender: e.target.value })}>
              {positions.slice(positions.indexOf(s.opener) + 1).map((k) => (
                <option key={k} value={k}>
                  {k} · {names[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="pf-toggle" role="group" aria-label="翻前有效筹码">
          {depths.map((n) => (
            <button key={n} aria-pressed={n === s.depth} onClick={() => update({ depth: n })}>
              {n} BB
            </button>
          ))}
        </div>
        <div className="pf-toggle" role="group" aria-label="翻前行动路径">
          <button
            aria-pressed={srp}
            onClick={() => {
              update({ line: 'srp' })
              view('path')
            }}
          >
            开池 · 跟注
          </button>
          <button
            aria-pressed={!srp}
            onClick={() => {
              update({ line: '3bet' })
              view('path')
            }}
          >
            3bet · 跟注
          </button>
        </div>
        <div className="row pf-board">
          <CardPicker
            label="已知公共牌"
            value={s.board.join('')}
            max={5}
            blocked={[]}
            onChange={(v) => update({ board: parseCards(v) || [] })}
          />
          {s.board.length > 0 && (
            <button className="link" onClick={() => update({ board: [] })} aria-label="清空公共牌">
              <RotateCcw size={17} />
            </button>
          )}
        </div>
        <small>
          {geo.oopSeat} 翻后先行动，{geo.ipSeat} 后行动。
          {geo.idle > 0 ? '底池含弃牌盲位的 ' + geo.idle + ' BB。' : '两名盲位都入池。'}
          无前注和抽水。已知牌只影响可用组合，不回改翻前频率。
        </small>
      </section>
      <section className="card stack pf-body">
        <div className="between">
          <h3>双方到达范围</h3>
          <button className="link" onClick={() => enlarge(!zoom)}>
            {zoom ? <Minimize2 size={16} /> : <Maximize2 size={16} />} {zoom ? '适应屏幕' : '放大'}
          </button>
        </div>
        <div className="pf-seats">
          {seats.map((k) => {
            const ip = (k === 'opener') === geo.openerIP
            const v = ip ? m.ip : m.oop
            return (
              <button key={k} onClick={() => pickSeat(k)} aria-pressed={k === seat}>
                <b>
                  {s[k]} · {ip ? 'IP' : 'OOP'}
                </b>
                <span>{v.combos} 个组合</span>
                <small>等效 {num(v.sum)} 组</small>
              </button>
            )
          })}
        </div>
        <div className="pf-toggle" role="group" aria-label="矩阵展示方式">
          {tabs.map(([k, label]) => (
            <button key={k} aria-pressed={screen === k} onClick={() => view(k as typeof mode)}>
              {label}
            </button>
          ))}
        </div>
        <div className={'pf-pan' + (zoom ? ' pf-zoom' : '')}>
          <div className="pf-map">
            {hands.map((h, i) => {
              const [a, b] = actions(raw[i])
              const blocked = groups[i].every(
                (t) => s.board.includes(t.slice(0, 2)) || s.board.includes(t.slice(2)),
              )
              const na = (screen === 'reply' && !raw[i][0]) || blocked
              const note = blocked
                ? '公共牌已排除'
                : na
                  ? '未开池'
                  : legend[0] +
                    ' ' +
                    percent(a / 100) +
                    (legend.length === 3 ? ' 跟注 ' + percent(b / 100) : '')
              return (
                <button
                  key={h}
                  className={na ? 'pf-dead' : ''}
                  aria-label={h + ' ' + note}
                  title={h + ' · ' + note}
                  aria-pressed={h === focus}
                  style={
                    na
                      ? {}
                      : {
                          background:
                            'linear-gradient(90deg,var(--pf-raise) 0% ' +
                            a +
                            '%,var(--pf-call) ' +
                            a +
                            '% ' +
                            (a + b) +
                            '%,var(--pf-fold) ' +
                            (a + b) +
                            '% 100%)',
                        }
                  }
                  onClick={() => {
                    setFocus(h)
                    pick('')
                  }}
                >
                  {h}
                </button>
              )
            })}
          </div>
        </div>
        <div className="pf-legend">
          {legend.map((x, i) => (
            <span key={x} className={i === 0 ? 'pf-teal' : i === 1 && legend.length === 3 ? 'pf-ochre' : ''}>
              {x}
            </span>
          ))}
          <small>{zoom ? '横向滑动' : '点选手牌'}</small>
        </div>
        <div className="pf-picked" aria-live="polite">
          <div className="between">
            <h3>
              {s[seat]} · {focus}
            </h3>
            <span>
              可用 {legal} / {detail.length}
            </span>
          </div>
          {offPath ? (
            <p>这类牌的开池率为零，无法进入面对 3bet 的决策。</p>
          ) : (
            <div className="pf-freq">
              {legend.map((x, i) => (
                <span key={x}>
                  {x} <b>{percent((i === 0 ? raise : i === 1 && legend.length === 3 ? call : fold) / 100)}</b>
                </span>
              ))}
            </div>
          )}
          <p>
            本人路径权重为 {freq}
            {opener && !srp && selected[0] > 0 && ' = ' + percent(p)}。剔除冲突后，这类底牌在到达范围中占{' '}
            <b>{percent(me.classes[index], 3)}</b>。
          </p>
        </div>
        <div className="pf-holes">
          {detail.map((h) => {
            const dead = s.board.includes(h.slice(0, 2)) || s.board.includes(h.slice(2))
            return (
              <button
                key={h}
                onClick={() => pick(h)}
                aria-pressed={lock === h}
                disabled={!me.probabilities[h]}
              >
                <b>{cards(h)}</b>
                <small>
                  {dead ? '公共牌冲突' : !p ? '路径权重为零' : percent(me.probabilities[h] || 0, 4)}
                </small>
              </button>
            )
          })}
        </div>
        {opp && (
          <section className="pf-conditioned">
            <b>
              已知 {cards(lock)}，再看 {otherSeat}
            </b>
            <p>选择上方具体花色，比较对手各牌类的占比。双方不能持有相同的牌。</p>
            <table>
              <thead>
                <tr>
                  <th>对手前五类</th>
                  <th>未看底牌</th>
                  <th>看后</th>
                </tr>
              </thead>
              <tbody>
                {top.map((t) => (
                  <tr key={t.h}>
                    <td>{t.h}</td>
                    <td>{percent(t.before)}</td>
                    <td>{percent(t.now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small>
              该手在本方路径上的权重为 {num(p, 4)}，可配对的对方权重之和为 {num(opp.sum, 4)}
              。相乘后除以所有合法配对的总权重 {num(m.Z, 4)}，得到本手占比{' '}
              {percent(me.probabilities[lock], 4)}。
            </small>
          </section>
        )}
      </section>
      <section className="card stack pf-note">
        <h3>怎样读这组范围</h3>
        <details className="pf-comparison">
          <summary>比较 {focus} 在五个位置的首开率</summary>
          <p>假设前面都弃牌。选择位置即可切换为该位置对 BB 的单加注池。</p>
          <div className="pf-rfi">
            <span>位置</span>
            <span>全部牌的首开率</span>
            <span>{focus}</span>
          </div>
          {byPosition.map(({ opener, pct, rate }) => (
            <button
              key={opener}
              className="pf-rfi"
              aria-label={'比较 ' + opener + ' 对 BB'}
              aria-pressed={s.opener === opener}
              onClick={() => {
                update({ opener, defender: 'BB', line: 'srp' })
                pickSeat('opener')
                view('first')
                document.querySelector('.pf15 .pf-body')?.scrollIntoView?.({ block: 'start' })
              }}
            >
              <b>{opener}</b>
              <span>
                <i>
                  <i style={{ width: pct + '%' }} />
                </i>
                {pct.toFixed(1)}%
              </span>
              <b>{rate}%</b>
            </button>
          ))}
          <small>BB 前面若全部弃牌，牌局已经结束，因此没有首次开池决策。</small>
        </details>
        <p>
          {s.depth} BB 时，{s.opener} 的首开率按全部 1,326 组底牌计算，约为 {percent(start / 1326)}。
          {srp
            ? '跟注方取面对开池的跟注率。'
            : '开池者的到达权重等于首开率乘面对 3bet 的跟注率。对方只取 3bet 率。'}
        </p>
        <p>
          处理已知牌和双方阻断后，当前路径共 {num(m.pairs)}{' '}
          个合法配对。等效组合数是各具体底牌的本人路径权重之和。矩阵按每手的行动概率着色，具体组合下方的比例另计对手阻断并归一化。
        </p>
        <small>
          这里使用 Pocket
          设计的六人桌教学频率。各格为位置和深度的假设，未用求解器验证翻前均衡。假定其余玩家弃牌，不估算其底牌的条件分布。若前面无人入池，SB
          只考虑加注或弃牌。只有题库中明确列出的牌面、范围和行动树经过翻后交叉校验。
        </small>
        <button className="secondary" onClick={() => exportRange(s, m)}>
          <Download size={17} />
          导出双方组合和权重 CSV
        </button>
        {!example && <small>此设置没有对应的双引擎验证题。可从上方载入已有算例，或进入全部题库。</small>}
        <button
          className="link"
          onClick={() => go(17, example?.mode === 'depth' ? example.id : example?.scenario)}
        >
          前往 EV 实战题库
        </button>
      </section>
    </div>
  )
}
