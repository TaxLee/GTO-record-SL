import { validateTimeline } from './replay'
import { useState, useRef, type FormEvent } from 'react'
import {
  CalendarDays,
  Check,
  ChevronDown,
  Coins,
  Minus,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { blank, presets, today, money, uid, type Session, type Rule, type Props } from './model'
import { result, checkHand, validChips } from './logic'
import { dateOK } from './storage'
import { StakesFields } from './StakesFields'
import {
  autoRule,
  bbLabel,
  convert,
  makeStakes,
  parseYuan,
  rateKey,
  rateLabel,
  resolveStakes,
} from './stakes'
function initial(s?: Session) {
  const n = s ? result(s)! : 0
  return {
    date: s?.date || today(),
    value:
      s && (n !== 0 || !!s.chips)
        ? s.chips !== undefined
          ? String(Math.abs(s.chips))
          : String(Math.abs(n))
              .padStart(3, '0')
              .replace(/(\d{2})$/, '.$1')
              .replace(/\.00$/, '')
        : '',
    sign: s ? Math.sign(s.chips ?? n) : 1,
    chips: s?.chips !== undefined,
    rule: s?.rule || blank,
    cap: s?.rule.cap ?? null,
    title: s?.title || '',
    count: s?.count ? String(s.count) : '',
    minutes: s?.minutes ? String(s.minutes) : '',
    note: s?.note || '',
    more: !!s,
    stakes: makeStakes(s?.rule ?? blank),
    configure: !!s,
  }
}
type Draft = ReturnType<typeof initial>
function amount(d: Draft, active: Rule) {
  if (!d.sign) return 0
  const v = d.value.trim()
  if (d.chips) return /^\d+$/.test(v) && validChips(+v) ? convert(d.sign * Number(v), active) : NaN
  return d.sign * parseYuan(v)
}
function loadDraft(key: string, session?: Session): Draft {
  try {
    const prev = JSON.parse(localStorage.getItem(key) || 'null')
    if (prev?.rule)
      return {
        ...initial(session),
        ...prev,
        cap: prev.cap === undefined ? prev.rule.cap : prev.cap,
        stakes: prev.stakes ?? makeStakes({ ...prev.rule, blinds: prev.blinds ?? prev.rule.blinds }),
      }
  } catch {}
  return initial(session)
}
export function Quick(p: Props & { session?: Session }) {
  const { session: s } = p,
    key = 'pocket:v1:quick:' + (s?.id || 'new')
  const [d, set] = useState<Draft>(() => loadDraft(key, s))
  const [err, error] = useState('')
  const last = useRef(0)
  function change(fields: Partial<Draft>) {
    const next = { ...d, ...fields }
    set(next)
    error('')
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      error('当前浏览器无法自动保存草稿')
    }
  }
  const { rule: current, error: stakeError } = resolveStakes(d.stakes, { ...d.rule, cap: d.cap })
  const named =
    !presets.some((t) => t.id === d.rule.id) && d.rule.id !== 'unknown' && !d.rule.id.startsWith('stake-')
  const active =
    named && rateKey(current) === rateKey(d.rule) && current.cap === d.rule.cap
      ? current
      : autoRule(current)
  const cents = amount(d, active)
  const valid = Number.isSafeInteger(cents) && (!d.sign || !!cents || (d.chips && +d.value > 0))
  const rules = p.data.templates.slice().sort((a, b) => (b.used || 0) - (a.used || 0))
  const presetMatch = presets.some((t) => t.id === active.id)
  const choice = (r: Rule, keepBlinds = false) => {
    const stakes = makeStakes(r)
    if (keepBlinds) {
      const { small, big, legacy } = d.stakes
      Object.assign(stakes, { small, big, legacy })
    }
    change({ rule: r, stakes, cap: r.cap })
  }
  const hasStakes = !!(active.rate || active.blinds || d.stakes.custom || stakeError || active.cap !== null)
  const bb = d.chips && valid ? bbLabel(d.sign * Number(d.value), active) : ''
  const recent = p.data.sessions
    .filter((s) => s.rule.rate)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)[0]?.rule
  const signText = cents === 0 ? '持平' : d.sign === 1 ? '净赢' : d.sign === -1 ? '净亏' : '持平'
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!dateOK(d.date) || d.date > today()) return error('请选择今天或更早的日期')
    if (stakeError || (d.chips && !active.rate)) {
      if (!d.configure) change({ configure: true })
      return error(stakeError || '按筹码分录入时，请设置筹码比例或选择模板')
    }
    if (!valid && d.chips && active.rate && /^\d+$/.test(d.value) && +d.value > 0)
      return error('筹码或换算金额过大，请核对数值和比例')
    if (!valid) return error(d.chips ? '请输入有效的正整数筹码分' : '请输入正数金额，最多两位小数')
    if (d.count && (!/^\d+$/.test(d.count) || +d.count < 1 || +d.count > 999))
      return error('人数请填写 1 至 999 的整数')
    if (d.minutes && (!/^\d+$/.test(d.minutes) || +d.minutes <= 0 || +d.minutes > 999999))
      return error('时长请填写有效的整数分钟数')
    if (s?.hands.some((h) => h.rows.some((row) => checkHand(row.streets, active.cap).error)))
      return error('已有手牌超出所选上限，请先检查手牌')
    const actionIssue = s?.hands.map((h) => validateTimeline(h, active)).find(Boolean)
    if (actionIssue) return error('本局已有行动与新规则不符。' + actionIssue)
    if (
      d.sign &&
      d.chips &&
      cents === 0 &&
      !confirm('本场筹码换算后不足半分人民币，个人统计将按持平计入。确认保留筹码记录吗？')
    )
      return
    if (Date.now() - last.current < 550) return
    if (
      !s &&
      p.data.sessions.some((a) => a.date === d.date && result(a) === cents) &&
      !confirm('这天已有一笔相同金额的记录。确认为另一场并保存吗？')
    )
      return
    const row: Session = {
      id: s?.id || uid(),
      created: s?.created || Date.now(),
      date: d.date,
      title: d.title.trim(),
      note: d.note.trim(),
      count: Number(d.count) || undefined,
      minutes: Number(d.minutes) || undefined,
      quick: cents,
      chips: d.chips ? Number(d.value) * d.sign : undefined,
      hands: s?.hands || [],
      rule: active,
    }
    last.current = Date.now()
    try {
      p.save(row, s ? '已修改记录' : '已保存 · ' + signText + ' ' + money(Math.abs(cents), false))
    } catch {
      return error('记录未保存，请检查数值或本地存储')
    }
    try {
      localStorage.removeItem(key)
    } catch {}
    if (s) p.back()
    else set({ ...initial(), date: d.date })
  }
  return (
    <form className="card quick" onSubmit={submit} noValidate>
      <div className="between q-head">
        <h2>{s ? '修改记录' : '快速记账'}</h2>
        <label className="dateBtn">
          <CalendarDays size={16} />
          {d.date === today() ? '今天' : d.date || '日期'}
          <ChevronDown size={15} />
          <input
            aria-label="牌局日期"
            type="date"
            max={today()}
            value={d.date}
            onChange={(e) => change({ date: e.target.value })}
          />
        </label>
      </div>
      <div className="signs">
        {[1, -1, 0].map((sign, i) => {
          const Icon = [TrendingUp, TrendingDown, Minus][i]
          return (
            <button
              type="button"
              key={i}
              aria-pressed={d.sign === sign}
              onClick={() => change({ sign, value: sign === 0 ? '' : d.value })}
            >
              <Icon size={19} />
              {['赢了', '输了', '持平'][i]}
            </button>
          )
        })}
      </div>
      <div className="amount">
        {d.chips ? <Coins size={25} /> : <span>¥</span>}
        <input
          aria-label={d.chips ? '筹码分' : '输赢金额'}
          inputMode={d.chips ? 'numeric' : 'decimal'}
          autoComplete="off"
          maxLength={18}
          disabled={!d.sign}
          value={d.sign ? d.value : '0'}
          onChange={(e) => change({ value: e.target.value })}
          placeholder={d.chips ? '0' : '0.00'}
        />
        <div>
          {['元', '筹码'].map((unit, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={d.chips === !!i}
              onClick={() => change({ chips: !!i, configure: d.configure || (!!i && !active.rate) })}
            >
              {unit}
            </button>
          ))}
        </div>
      </div>
      {(valid || d.chips) && (
        <div className="q-hint">
          {d.chips && !active.rate
            ? '请选择筹码比例或牌局模板'
            : valid
              ? '本场' + signText + ' ' + money(Math.abs(cents), false) + (bb ? ' · ' + bb : '')
              : '按筹码分计入，保存时换算为人民币'}
        </div>
      )}
      <div className="between ruleTitle">
        <span>
          牌局模板 <small>选填</small>
        </span>
        {hasStakes ? (
          <button type="button" onClick={() => choice(blank)}>
            清除选择
          </button>
        ) : recent ? (
          <button type="button" onClick={() => choice(recent)}>
            沿用上次
          </button>
        ) : null}
      </div>
      <div className="choices">
        {presets.map((r) => (
          <button
            type="button"
            key={r.id}
            aria-pressed={active.id === r.id}
            onClick={() => choice(active.id === r.id ? blank : r, true)}
          >
            <span className={'coin c' + r.rate} />
            {r.name}
            {active.id === r.id && <Check className="q-check" size={15} />}
          </button>
        ))}
      </div>
      {(rules.length > 0 || (named && active.id === d.rule.id)) && (
        <select
          aria-label="自定义模板"
          value={named && active.id === d.rule.id ? active.id : ''}
          onChange={(e) => choice(rules.find((r) => r.id === e.target.value) || blank)}
        >
          <option value="">自定义模板</option>
          {named && active.id === d.rule.id && !rules.some((x) => x.id === active.id) && (
            <option value={active.id}>{active.name}</option>
          )}
          {rules.map((rule) => (
            <option key={rule.id} value={rule.id}>
              {rule.name}
            </option>
          ))}
        </select>
      )}
      <div className="q-tools">
        <button
          className="more"
          type="button"
          aria-expanded={d.configure}
          onClick={() => change({ configure: !d.configure })}
        >
          筹码比例与盲注 <ChevronDown size={16} />
        </button>
        <button
          className="more"
          type="button"
          aria-expanded={d.more}
          onClick={() => change({ more: !d.more })}
        >
          更多信息 <ChevronDown size={16} />
        </button>
      </div>
      {d.configure ? (
        <div className="q-rules">
          <StakesFields cap={d.cap} value={d.stakes} onChange={(stakes) => change({ stakes })} />
          <div className="st-head">每人每手上限</div>
          <div className="st-picks" role="group" aria-label="每人每手上限">
            {([null, 0, 12000] as const).map((cap, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={cap === active.cap}
                onClick={() => change({ cap })}
              >
                {['未记录', '无上限', '12000 分'][i]}
              </button>
            ))}
          </div>
        </div>
      ) : (
        (stakeError || active.blinds || (!presetMatch && (active.rate || active.cap !== null))) && (
          <div className="q-summary">
            {stakeError ||
              [
                active.rate && rateLabel(active),
                active.blinds && '盲注 ' + active.blinds,
                active.cap !== null && !presetMatch && (active.cap ? '12000 分封顶' : '无上限'),
              ]
                .filter(Boolean)
                .join(' · ')}
          </div>
        )
      )}
      {d.more && (
        <div className="infoGrid">
          <label className="field">
            时长（分钟）
            <input
              inputMode="numeric"
              value={d.minutes}
              onChange={(e) => change({ minutes: e.target.value })}
              placeholder="如 120"
            />
          </label>
          <label className="field">
            参与人数
            <input
              inputMode="numeric"
              value={d.count}
              onChange={(e) => change({ count: e.target.value })}
              placeholder="如 6"
            />
          </label>
          <label className="field full">
            局名
            <input value={d.title} onChange={(e) => change({ title: e.target.value })} placeholder="选填" />
          </label>
          <label className="field full">
            备注
            <textarea rows={2} value={d.note} onChange={(e) => change({ note: e.target.value })} />
          </label>
        </div>
      )}
      {err && err !== stakeError && (
        <p role="alert" className="neg">
          {err}
        </p>
      )}
      <button type="submit" className="primary q-save">
        {s ? <Check size={20} /> : <Plus size={21} />} {s ? '保存修改' : '保存记录'}
      </button>
    </form>
  )
}
