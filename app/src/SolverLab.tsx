import solverScript from '../solver/pocket_openspiel.py?raw'
import { useRef, useState } from 'react'
import { ArrowRightLeft, Download, FlaskConical, Upload } from 'lucide-react'
import { CardPicker, PlayingCard } from './CardUI'
import { parseCards } from './cards'
import type { Hand, Rule } from './model'
import { download } from './storage'
import reference from './openSpiel.json'
import stock from './texasSolver.json'
import plus from './texasCfrPlus.json'
import adjusted from './texasAdjusted.json'
import {
  fromHand,
  type Draft,
  deals,
  game,
  handoff,
  inspectResult,
  metrics,
  pocketCFR,
  readCombos,
  type SolveRequest,
  type SolveResult,
} from './solver'

const native = stock.map((f) => inspectResult(f, f.request as SolveRequest))
const historical = adjusted.map((f) => inspectResult(f, f.request as SolveRequest))
const fixtures = plus.map((f) => inspectResult(f, f.request as SolveRequest))
const checks = reference.map((f) => inspectResult(f, f.request as SolveRequest))
const pct = (f: number) => (100 * f).toFixed(2) + '%'
const val = (v: number) => v.toLocaleString('zh-CN', { maximumFractionDigits: 3 })
function fields(r: SolveRequest): Draft {
  return {
    board: r.board.join(' '),
    pot: String(r.pot),
    bet: String(r.bet),
    stack: String(r.effectiveStack),
    ip: r.ip.join(', '),
    oop: r.oop.join(', '),
  }
}
function request(d: Draft): SolveRequest {
  const req: SolveRequest = {
    format: 'pocket.solve.v1',
    game,
    board: parseCards(d.board) ?? [],
    pot: Number(d.pot),
    bet: Number(d.bet),
    effectiveStack: Number(d.stack),
    ip: readCombos(d.ip),
    oop: readCombos(d.oop),
  }
  deals(req)
  return req
}
function findReference(req: SolveRequest) {
  return checks.find((f) => {
    try {
      inspectResult(f, req)
      return true
    } catch {
      return false
    }
  })
}
function Report({ result, source }: { result: SolveResult; source: string }) {
  const q = result.request,
    m = metrics(q, result.ipBet, result.oopCall),
    ref = findReference(q)
  const gap = m.nashConv / q.pot
  const deviation = ref
    ? Math.max(
        ...ref.ipBet.map((p, i) => Math.abs(result.ipBet[i] - p)),
        ...ref.oopCall.map((p, i) => Math.abs(result.oopCall[i] - p)),
      )
    : null
  const line = (combo: string, i: number, bet: boolean) => {
    const p = bet ? result.ipBet[i] : result.oopCall[i],
      action = bet ? '下注' : '跟注',
      pass = bet ? '过牌' : '弃牌'
    const ev = bet ? m.ip[i].bet : m.oop[i].call,
      alt = bet ? m.ip[i].check : 0
    return (
      <div className="sl-row" key={combo}>
        <span className="pc-group">
          <PlayingCard card={combo.slice(0, 2)} />
          <PlayingCard card={combo.slice(2)} />
        </span>
        <div>
          <div className="between">
            <b>
              {action} {pct(p)}
            </b>
            <span>
              {pass} {pct(1 - p)}
            </span>
          </div>
          <div className="sl-bar">
            <div style={{ width: pct(p) }} />
          </div>
          <small>
            {ev === null
              ? '未遇下注，跟注频率无解释意义'
              : action + ' EV ' + val(ev) + '　·　' + pass + ' EV ' + val(alt)}
          </small>
        </div>
      </div>
    )
  }
  return (
    <section aria-live="polite" className="card stack sl-report">
      <div>
        <div className="between">
          <h3>策略与期望值</h3>
          <b className="sl-badge">{source}</b>
        </div>
        <small>
          {result.engine} · {result.iterations.toLocaleString()} 次迭代 · {m.count} 种合法配对
        </small>
      </div>
      <div>
        <h4>后位 IP · 面对过牌</h4>
        {q.ip.map((pair, i) => line(pair, i, true))}
      </div>
      <div>
        <h4>前位 OOP · 面对下注</h4>
        {q.oop.map((pair, i) => line(pair, i, false))}
      </div>
      <div className="sl-info">
        NashConv　<b>{(gap * 100).toFixed(5)}% 底池</b>
        {gap > 0.001 && <p className="neg">偏离均衡的收益仍较大，不宜据此判断混合频率。</p>}
        {deviation !== null && source === '本机复算' && (
          <p>与 OpenSpiel 的最大频率差为 {(100 * deviation).toFixed(5)} 个百分点。</p>
        )}
        {ref && (
          <details className="studio-evidence" open>
            <summary>同一行动树 · 6,000 轮</summary>
            <table>
              <thead>
                <tr>
                  <th>引擎</th>
                  <th>JT 下注</th>
                  <th>KQ 跟注</th>
                  <th>误差</th>
                </tr>
              </thead>
              <tbody>
                {[
                  native[checks.indexOf(ref)],
                  historical[checks.indexOf(ref)],
                  fixtures[checks.indexOf(ref)],
                  ref,
                ].map((f, i) => (
                  <tr key={i}>
                    <td>{['TS 原版', 'TS 1.3', 'TS 1.4', 'OpenSpiel 2.0.2'][i]}</td>
                    <td>{pct(f.ipBet[1])}</td>
                    <td>{pct(f.oopCall[0])}</td>
                    <td>{((100 * f.nashConv) / q.pot).toFixed(4)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small>
              误差为 NashConv 占底池比例。1.4 用 CFR+
              和自身到达率加权。此处仅对比单尺度河牌的终轮策略，未作多检查点判分。
            </small>
          </details>
        )}
        {ref && (
          <p>
            示例中 A♠Q♠ 摊牌获胜，J♠T♠ 摊牌落败。下注越大，抓诈所需的胜率越高。此处跟注的盈亏平衡胜率为{' '}
            {pct(q.bet / (q.pot + 2 * q.bet))}。
          </p>
        )}
        <details>
          <summary>如何读懂这些数值</summary>EV
          以筹码分计，从当前决策起计算，已经投进底池的筹码不再计入成本。过牌摊牌时，获胜取得底池，平局平分。NashConv
          是双方分别单独改用最佳回应能增加的期望收益之和。数值越小，策略越接近本模型的均衡。单一底牌对单一底牌相当于双方明牌，不能代表真实范围。
        </details>
      </div>
    </section>
  )
}
export function SolverLab({ hand, rule, tree }: { hand?: Hand; rule?: Rule; tree: () => void }) {
  const [d, set] = useState(() => (hand ? fromHand(hand, rule) : fields(fixtures[0].request)))
  const [result, show] = useState<SolveResult | undefined>(hand ? undefined : fixtures[0])
  const [source, label] = useState('TexasSolver 1.4')
  const [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [external, externalAction] = useState(false)
  const file = useRef<HTMLInputElement>(null),
    rev = useRef(0)
  function update(p: Partial<Draft>) {
    rev.current++
    set({ ...d, ...p })
    show(undefined)
    warn('')
    wait(false)
  }
  function preset(f: SolveResult) {
    update(fields(f.request))
    label('TexasSolver 1.4')
    show(f)
  }
  async function perform(action: 'local' | 'export' | 'import', input?: File) {
    const id = ++rev.current
    externalAction(action !== 'local')
    warn('')
    wait(true)
    try {
      const req = request(d)
      if (action === 'export')
        return download('request.json', JSON.stringify(req, null, 2), 'application/json')
      if (input && input.size > 100000) throw Error('结果文件过大。')
      const out = input ? JSON.parse(await input.text()) : await pocketCFR.solve(req)
      if (id !== rev.current) return
      show(inspectResult(out, req))
      label(input ? '外部导入' : '本机复算')
    } catch (e) {
      if (id === rev.current) warn(e instanceof SyntaxError ? '无法读取结果 JSON。' : (e as Error).message)
    } finally {
      if (id === rev.current) wait(false)
    }
  }
  return (
    <div className="stack sl">
      <button className="hub-practice" onClick={tree}>
        多街实验室<span>翻牌、转牌与多档加注</span>
      </button>
      <section className="card stack">
        <div className="row">
          <FlaskConical size={22} />
          <h3>双人河牌 · 单一下注尺度</h3>
        </div>
        <small>
          前位已过牌，后位可过牌摊牌或下注。前位只能跟注或弃牌。零抽水，不含加注、其他街及多人底池。仅供赛后研究。
        </small>
        {hand && (
          <div className="sl-info">
            <b>从回放带入</b>
            <br />
            {hand.rows.length === 2
              ? '请核对先后位置、河牌前底池和有效后手。已知底牌仅作起点，请补充可能的组合。'
              : '多人手牌仅带入公共牌。可导出整手，或手动另设双人假想情景。'}
            <div className="between">
              <button className="link" onClick={() => update(fromHand(hand, rule))}>
                还原回放输入
              </button>
              <button
                className="link"
                onClick={() =>
                  download('review.json', JSON.stringify(handoff(hand, rule), null, 2), 'application/json')
                }
              >
                导出匿名整手 <Download size={15} />
              </button>
            </div>
          </div>
        )}
        <div className="sl-presets">
          {fixtures.map((f, i) => (
            <button
              key={i}
              className="secondary"
              aria-pressed={result?.request === f.request}
              onClick={() => preset(f)}
            >
              {['半池', '满池', '1.5 倍池'][i]}示例
            </button>
          ))}
        </div>
        <CardPicker
          label="河牌牌面"
          value={d.board}
          max={5}
          blocked={[]}
          onChange={(board) => update({ board })}
        />
        <div className="sl-chips">
          {(['pot', 'stack', 'bet'] as const).map((k, i) => (
            <label className="field" key={k}>
              {['下注前底池', '有效后手', '下注额'][i]}
              <input
                inputMode="numeric"
                value={d[k]}
                placeholder="筹码分"
                onChange={(e) => update({ [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="sl-roles">
          <label className="field">
            后位 IP
            <input
              aria-label="后位范围"
              placeholder="AsQs, JsTs"
              value={d.ip}
              onChange={(e) => update({ ip: e.target.value })}
            />
          </label>
          <button className="link" aria-label="交换双方范围" onClick={() => update({ ip: d.oop, oop: d.ip })}>
            <ArrowRightLeft size={18} />
          </button>
          <label className="field">
            前位 OOP
            <input
              aria-label="前位范围"
              placeholder="KdQd"
              value={d.oop}
              onChange={(e) => update({ oop: e.target.value })}
            />
          </label>
        </div>
        <small>
          每人 1–48 组具体底牌，用逗号分隔。各合法配对等权，冲突配对自动剔除。所有金额单位均为筹码分。
        </small>
        <button className="primary" disabled={busy} onClick={() => perform('local')}>
          {busy ? '正在求解…' : '本机运行 CFR+'}
        </button>
        {error && !external && (
          <div role="alert" className="neg">
            {error}
          </div>
        )}
      </section>
      {result && <Report source={source} result={result} />}
      <section className="card stack">
        <h3>外部求解器接口</h3>
        <small>
          内置三组 TexasSolver 与 OpenSpiel 对照。自定义情景可在本机运行 Pocket
          CFR+，也可导出后用电脑复算。程序不会上传手牌。
        </small>
        <div className="sl-io">
          <button className="secondary" disabled={busy} onClick={() => perform('export')}>
            <Download size={16} />
            导出请求
          </button>
          <button className="secondary" disabled={busy} onClick={() => file.current?.click()}>
            <Upload size={16} />
            导入结果
          </button>
          <input
            hidden
            ref={file}
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void perform('import', f)
            }}
          />
        </div>
        {external && error && (
          <div role="alert" className="neg">
            {error}
          </div>
        )}
        {external && !error && source === '外部导入' && result && (
          <small role="status">外部结果已通过复核，详见上方策略与期望值。</small>
        )}
        <details>
          <summary>用 TexasSolver 计算并与 OpenSpiel 对照</summary>
          <p>下载工具包，按照 README.md 构建 1.4 或旧版。导出请求后在工具目录执行，再导入 result.json。</p>
          <a href="./Pocket-Solver-1.4.zip" download>
            下载适配器与复核工具
          </a>
          <pre>
            python pocket_texas.py request.json result.json --solver /path/to/console_solver --audit
            audit.json
          </pre>
        </details>
        <details>
          <summary>用 OpenSpiel 复算</summary>
          <p>
            将导出的 request.json 和下方脚本放在同一文件夹。在 Python 虚拟环境运行以下两条命令，然后选择
            result.json 导入。页面会核对输入、行动频率和 NashConv。
          </p>
          <button
            className="link"
            onClick={() => download('pocket_openspiel.py', solverScript, 'text/plain;charset=utf-8')}
          >
            下载 pocket_openspiel.py
          </button>
          <pre>
            python -m pip install open_spiel==2.0.2 treys==0.1.8{'\n'}python pocket_openspiel.py request.json
            result.json
          </pre>
          <p>
            pocket.solve.v1 仅接收上述双人河牌模型。匿名整手文件 pocket.review.v1
            保留座位、盲注、已知牌和各街行动，供后续适配使用，不能直接交给此脚本。
          </p>
        </details>
      </section>
    </div>
  )
}
