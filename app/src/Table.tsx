import { scrollPageTop } from './viewport'
import { CardPicker } from './CardUI'
import { parseCards } from './cards'
import { validateTimeline } from './replay'
import { useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  Copy,
  Layers,
  PencilLine,
  Plus,
  RefreshCcw,
  Save,
  Spade,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { money, presets, today, uid } from './model'
import type { Hand, Player, Props, Rule, Session } from './model'
import { balance, checkHand, invested, net, result, validChips } from './logic'
import { StakesFields } from './StakesFields'
import {
  autoRule,
  bbLabel,
  blindsOf,
  convert,
  makeStakes,
  rateKey,
  rateLabel,
  resolveStakes,
  type StakesDraft,
} from './stakes'
import { dateOK } from './storage'
import './table.css'

const fmt = (v: number) => v.toLocaleString('zh-CN')
const signed = (v: number) => (v > 0 ? '+' : '') + fmt(v)
const tone = (v: number) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '')
const when = (at: number) =>
  new Date(at).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
const capLabel = (r: Rule) => (r.cap === null ? '上限未记录' : r.cap ? '12000 分封顶' : '无上限')
const automatic = (r: Rule) =>
  r.id === 'unknown' || r.id.startsWith('stake-') || presets.some((o) => o.id === r.id)
const unsignedBB = (chips: number, r: Rule) => bbLabel(chips, r).replace(/^\+/, '')
function blindLabel(r: Rule) {
  const pair = blindsOf(r)
  if (pair) return '盲注 ' + pair.join(' / ') + ' 分'
  return r.blinds ? '盲注 ' + r.blinds : ''
}
function handTotal(n: number, r: Rule, known: boolean) {
  const bb = known && unsignedBB(n, r)
  return '已记录 ' + fmt(n) + ' 分' + (bb ? ' · ' + bb : '')
}
const cashFits = (p: Player, rule: Rule) =>
  Number.isSafeInteger(convert(invested(p), rule)) &&
  (p.out === null || Number.isSafeInteger(convert(p.out, rule)))
function amountHint(chips: number, rule: Rule) {
  const cash = convert(chips, rule)
  if (!Number.isSafeInteger(cash)) return '折算金额过大'
  const prefix = chips % (rule.lot ?? 1) ? '约 ' : ''
  return [prefix + money(cash, false), unsignedBB(chips, rule)].filter(Boolean).join(' · ')
}
const integer = (v: string) => /^\d+$/.test(v) && validChips(Number(v))
const sameName = (a: string, b: string) => a.trim() === b.trim()
const player = (name: string): Player => ({ id: uid(), name, buys: [], out: null })
const top = () => scrollPageTop()

// Keep unfinished forms across tab changes without saving incomplete values to the ledger.
function useDraft<T>(suffix: string, initial: () => T) {
  const key = 'pocket:v1:' + suffix
  const [value, set] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      if (raw) return JSON.parse(raw) as T
    } catch {
      /* return a clean form */
    }
    return initial()
  })
  const [warning, failed] = useState(false)
  function put(next: T) {
    set(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      failed(false)
    } catch {
      failed(true)
    }
  }
  function clear(next?: T) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* storage unavailable */
    }
    failed(false)
    set(next === undefined ? initial() : next)
  }
  return {
    value,
    put,
    clear,
    warning: warning ? (
      <div role="alert" className="tl-alert">
        设备存储不可用，未提交的输入无法在刷新后保留。
      </div>
    ) : null,
  }
}

type SetupProps = Props & { rule?: Rule; existing?: Session }
type DetailProps = Props & { session: Session }
type Config = {
  rule: Rule
  stakes?: StakesDraft
  cap?: Rule['cap']
  date: string
  title: string
  note: string
  minutes: string
  buy: string
  add: string
  players: string[]
  raw: string
  me: string
  template: string
  store: boolean
  details: boolean
}
const defaults = (rule: Rule) => ({
  rule,
  cap: rule.cap,
  stakes: makeStakes(rule),
  buy: String(rule.buy ?? ''),
  add: String(rule.add ?? ''),
  players: [...(rule.players ?? [])],
  raw: '',
  me: '',
  template: automatic(rule) ? '' : rule.name,
})

export function Setup(p: SetupProps) {
  const scope =
    'setup:' +
    (p.existing?.id ??
      (p.rule
        ? JSON.stringify([
            p.rule.id,
            p.rule.rate,
            p.rule.cap,
            p.rule.players,
            p.rule.used,
            ...(p.rule.lot || p.rule.bb ? [p.rule.lot, p.rule.sb, p.rule.bb] : []),
          ])
        : 'new'))
  return <SetupForm key={scope} {...p} scope={scope} />
}

function SetupForm({
  existing: s,
  rule: source,
  data,
  save,
  open,
  setTemplates,
  notify,
  scope,
}: SetupProps & { scope: string }) {
  const edit = !!s?.players
  const draft = useDraft<Config>(scope, () => ({
    ...defaults(source ?? s?.rule ?? presets[0]),
    date: s?.date ?? today(),
    title: s?.title ?? '',
    note: s?.note ?? '',
    minutes: String(s?.minutes ?? ''),
    store: false,
    details: edit,
  }))
  const v = draft.value
  // Older drafts have only a rule snapshot, including the original text for the blinds.
  const base = edit ? s!.rule : v.rule
  const stakes = v.stakes ?? makeStakes(base)
  const { rule: r, error: stakeError } = resolveStakes(stakes, {
    ...base,
    cap: edit || v.cap === undefined ? base.cap : v.cap,
  })
  const patch = (next: Partial<Config>) => {
    draft.put({ ...v, ...next })
    setError('')
  }
  const templates = [...data.templates].sort((a, b) => (b.used ?? 0) - (a.used ?? 0))
  const active = templates.find((o) => o.id === r.id)
  // A session override cannot use a template name that might describe a different price or cap.
  // Keep the original id in the form so explicitly updating that template still works.
  const custom = rateKey(base) !== rateKey(r) || base.cap !== r.cap
  const configured = !stakeError && r.rate && (custom || automatic(r)) ? autoRule(r) : r
  const saved = useRef(false)
  const [error, setError] = useState('')
  const fail = (text: string) => {
    setError(text)
    notify(text)
  }
  const findNames = () => {
    const names = [
      ...v.players,
      ...v.raw
        .split(/[,，、\n]+/)
        .map((z) => z.trim())
        .filter(Boolean),
    ]
    if (names.some((n) => n.length > 24)) {
      fail('玩家名称请控制在 24 个字内')
      return
    }
    if (new Set(names).size !== names.length) {
      fail('玩家重名，请用不同称呼区分')
      return
    }
    return names
  }
  function addNames() {
    const names = findNames()
    if (names) {
      patch({ players: names, raw: '' })
      setError('')
    }
  }
  function snapshot(): Rule | undefined {
    if (stakeError) {
      fail(stakeError)
      return
    }
    if (r.rate === null || r.cap === null) {
      fail('请先选择筹码比例和单手规则')
      return
    }
    if ([v.buy, v.add].some((x) => x && (!integer(x) || Number(x) === 0))) {
      fail('常用金额请填正整数筹码分，或留空')
      return
    }
    if ([v.buy, v.add].some((x) => x && !Number.isSafeInteger(convert(Number(x), r)))) {
      fail('常用金额按本局比例折算后过大')
      return
    }
    const names = findNames()
    if (!names) return
    return {
      ...configured,
      players: [...names],
      buy: v.buy ? Number(v.buy) : undefined,
      add: v.add ? Number(v.add) : undefined,
      used: Date.now(),
    }
  }
  function storeTemplate(overwrite: boolean) {
    const current = snapshot()
    if (!current) return
    const name = v.template.trim()
    if (!name) return fail('请先输入模板名称')
    const id = overwrite && active ? active.id : uid()
    if ([...presets, ...templates].some((o) => o.id !== id && sameName(name, o.name)))
      return fail('已有同名模板，请换一个名称')
    if (overwrite && !confirm('更新「' + active?.name + '」的配置和常用名单？已开牌局不受影响。')) return
    const savedRule = { ...current, id, name }
    setTemplates([savedRule, ...templates.filter((o) => o.id !== id)])
    patch({ ...defaults(savedRule), me: v.me, store: false })
    setError('')
    notify(overwrite ? '已更新模板' : '已保存模板')
  }
  function dropTemplate() {
    if (!active || !confirm('删除模板「' + active.name + '」？已开牌局和历史记录会保留。')) return
    setTemplates(templates.filter((o) => o.id !== active.id))
    patch({ template: '', store: false, rule: { ...r, id: 'unknown', name: '未记录' } })
    setError('')
    notify('已删除模板，本页配置仍可使用')
  }
  function launch() {
    if (saved.current) return
    if (!dateOK(v.date) || v.date > today()) return fail('请选择今天或更早的日期')
    if (v.minutes && (!integer(v.minutes) || Number(v.minutes) < 1 || Number(v.minutes) > 999999))
      return fail('时长请填正整数分钟，或留空')
    const meta = {
      date: v.date,
      title: v.title.trim(),
      note: v.note.trim(),
      minutes: v.minutes ? Number(v.minutes) : undefined,
    }
    let next: Session
    if (edit && s) {
      if (stakeError || !r.rate) return fail(stakeError || '请选择本局筹码比例')
      if (s.players!.some((p) => !cashFits(p, r))) return fail('按新比例换算后金额过大，请核对比例')
      next = { ...s, ...meta, rule: configured }
      if (rateKey(s.rule) !== rateKey(r)) {
        // A personal entry retained during table reconciliation keeps its prior cash value.
        if (s.chips !== undefined) {
          next.quick = s.quick ?? convert(s.chips, s.rule)
          next.chips = undefined
        }
        const before = result(s),
          after = result(next)
        const change =
          s.closed && s.me && before !== null && after !== null
            ? '我的净盈亏将从 ' + money(before) + ' 改为 ' + money(after) + '。'
            : ''
        if (
          !confirm(
            '将本局比例从 ' +
              rateLabel(s.rule) +
              ' 改为 ' +
              rateLabel(r) +
              '？' +
              '玩家流水不变，按新比例重算全桌金额。' +
              change +
              (next.quick !== undefined ? '原个人速记保留人民币金额。' : '') +
              '其他牌局和模板不受影响。',
          )
        )
          return
      }
    } else {
      const cfg = snapshot()
      if (!cfg) return
      if (s?.hands.some((h) => h.rows.some((row) => checkHand(row.streets, cfg.cap).error)))
        return fail('已有手牌的投入超过本规则上限，请先核对手牌或改选规则')
      const names = cfg.players ?? [],
        players = names.map(player)
      const quick = s ? (result(s) ?? undefined) : undefined
      next = {
        id: s?.id ?? uid(),
        created: s?.created ?? Date.now(),
        ...meta,
        rule: cfg,
        players,
        me: players.find((o) => o.name === v.me)?.id,
        hands: s?.hands ?? [],
        count: players.length,
        closed: false,
        quick,
        chips: s && rateKey(s.rule) === rateKey(cfg) ? s.chips : undefined,
      }
    }
    const actionIssue = next.hands.map((h) => validateTimeline(h, next.rule)).find(Boolean)
    if (actionIssue) return fail('本局已有行动与新规则不符。' + actionIssue)
    saved.current = true
    try {
      save(next, edit ? '已更新牌局' : s ? '已补充为整桌记录' : '已开局')
    } catch {
      saved.current = false
      return fail('牌局未保存，请核对输入和金额范围')
    }
    draft.clear()
    open(next)
  }
  return (
    <div className="tl stack">
      {draft.warning}
      {s && !edit && (
        <div className="tl-info">
          个人速记 {money(result(s) ?? 0)} 将保留到整桌核平。请选择本场实际规则，并将自己标为“我”。
        </div>
      )}
      <section className="card tl-group">
        <label className="between tl-date">
          牌局日期
          <input
            type="date"
            max={today()}
            value={v.date}
            onChange={(e) => patch({ date: e.target.value })}
          />
        </label>
        {!edit && (
          <label className="field">
            选择模板
            <select
              aria-label="选择模板"
              value=""
              onChange={(e) => {
                const picked = [...templates, ...presets].find((o) => o.id === e.target.value)
                if (!picked) return
                const initial = defaults(picked)
                patch({
                  ...initial,
                  ...(initial.players.length ? {} : { players: v.players, me: v.me, raw: v.raw }),
                })
                setError('')
              }}
            >
              <option disabled value="">
                {configured.id === 'unknown' || (stakeError && automatic(r))
                  ? '请选择规则'
                  : configured.name}
              </option>
              {!!templates.length && (
                <optgroup label="我的模板 · 最近使用">
                  {templates.map((o) => (
                    <option value={o.id} key={o.id}>
                      {[o.name, rateLabel(o), blindLabel(o), capLabel(o)].filter(Boolean).join(' · ')}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="预设模板">
                {presets.map((o) => (
                  <option value={o.id} key={o.id}>
                    {o.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        )}
        <StakesFields cap={r.cap} value={stakes} onChange={(stakes) => patch({ stakes })} />
        {edit ? (
          <div className="tl-hint">只修改本局，原模板不变。修改比例会按原筹码重新换算。</div>
        ) : (
          <div>
            <div className="tl-caption">每人每手</div>
            <div className="tl-toggle">
              {([0, 12000] as const).map((cap) => (
                <button key={cap} aria-pressed={r.cap === cap} onClick={() => patch({ cap })}>
                  {cap ? '12000 分封顶' : '无上限'}
                </button>
              ))}
            </div>
            {r.cap === 12000 && (
              <p className="tl-hint">
                四街共用 12000 分{!stakeError && r.bb ? '（' + unsignedBB(12000, r) + '）' : ''}
                ，可以在一条街用完。买入和补码不受限制。
              </p>
            )}
          </div>
        )}
      </section>
      {!edit && (
        <>
          <section className="card tl-group">
            <div className="between">
              <h3>
                <Users size={18} />
                玩家名单 <span className="muted">{v.players.length}</span>
              </h3>
              {!!v.players.length && (
                <button className="tl-text" onClick={() => patch({ players: [], me: '' })}>
                  清空名单
                </button>
              )}
            </div>
            {v.players.length > 0 && (
              <div className="tl-roster">
                {v.players.map((n) => (
                  <span key={n} className={v.me === n ? 'tl-me' : ''}>
                    <button onClick={() => patch({ me: v.me === n ? '' : n })} aria-pressed={v.me === n}>
                      {n}
                      {v.me === n ? ' · 我' : ''}
                    </button>
                    <button
                      aria-label={'移除' + n}
                      onClick={() =>
                        patch({
                          players: v.players.filter((o) => o !== n),
                          me: v.me === n ? '' : v.me,
                        })
                      }
                    >
                      <X size={15} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="tl-line">
              <input
                value={v.raw}
                aria-label="添加玩家"
                placeholder="输入名字，多个用逗号分隔"
                onChange={(e) => patch({ raw: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    addNames()
                  }
                }}
              />
              <button className="secondary" onClick={addNames}>
                <Plus size={17} />
                添加
              </button>
            </div>
            <div className="tl-hint">
              {v.players.length
                ? '点名字标记“我”。名单可调整，新局不带入旧账。'
                : '可以先开局，稍后再添加玩家。'}
            </div>
          </section>
          <section className="card tl-group tl-fold">
            <button
              className="tl-expand"
              aria-expanded={v.store}
              onClick={() => patch({ store: !v.store })}
            >
              <h3>
                <Layers size={18} />
                常用金额与模板管理
              </h3>
              <ChevronDown size={18} />
            </button>
            {v.store && (
              <>
                <div className="tl-pair">
                  <label className="field">
                    常用买入
                    <input
                      inputMode="numeric"
                      value={v.buy}
                      placeholder="筹码分"
                      onChange={(e) => patch({ buy: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    常用补码
                    <input
                      inputMode="numeric"
                      value={v.add}
                      placeholder="筹码分"
                      onChange={(e) => patch({ add: e.target.value })}
                    />
                  </label>
                </div>
                <div className="tl-hint">
                  常用金额只作为快捷选项，不会自动记账。保存模板会包含上方规则与名单。
                </div>
                <label className="field">
                  模板名称
                  <input
                    value={v.template}
                    placeholder="例如 周五朋友局"
                    maxLength={36}
                    onChange={(e) => patch({ template: e.target.value })}
                  />
                </label>
                <div className="tl-actions">
                  {active && (
                    <button className="secondary" onClick={() => storeTemplate(true)}>
                      更新模板
                    </button>
                  )}
                  <button className="secondary" onClick={() => storeTemplate(false)}>
                    <Copy size={16} />
                    {active ? '另存为' : '保存为模板'}
                  </button>
                  {active && (
                    <button className="tl-text tl-delete" onClick={dropTemplate}>
                      删除模板
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </>
      )}
      <section className="card tl-group tl-fold">
        <button
          className="tl-expand"
          aria-expanded={v.details}
          onClick={() => patch({ details: !v.details })}
        >
          <h3>
            <PencilLine size={18} />
            局名、时长与备注
          </h3>
          <ChevronDown size={18} />
        </button>
        {v.details && (
          <>
            <label className="field">
              局名
              <input
                value={v.title}
                maxLength={60}
                placeholder="选填"
                onChange={(e) => patch({ title: e.target.value })}
              />
            </label>
            <label className="field">
              时长（分钟）
              <input
                inputMode="numeric"
                placeholder="选填"
                value={v.minutes}
                onChange={(e) => patch({ minutes: e.target.value })}
              />
            </label>
            <label className="field">
              备注
              <textarea
                value={v.note}
                rows={3}
                placeholder="选填"
                onChange={(e) => patch({ note: e.target.value })}
              />
            </label>
          </>
        )}
      </section>
      {error && (
        <div role="alert" className="tl-alert">
          {error}
        </div>
      )}
      <button className="primary tl-main" onClick={launch}>
        {edit ? '保存修改' : s ? '补全为整桌记录' : '确认开局'}
        <ChevronRight size={18} />
      </button>
      <button
        className="tl-text"
        onClick={() => {
          if (confirm('清空本页尚未提交的输入？')) {
            draft.clear()
            setError('')
            top()
          }
        }}
      >
        重置本页
      </button>
    </div>
  )
}

type Tx = {
  pid: string
  name: string
  me: boolean
  kind: 'buy' | 'out'
  amount: string
  buyId?: string
}
type TableDraft = { settle: boolean; outs: Record<string, string>; tx?: Tx }
const emptyTable = (): TableDraft => ({ settle: false, outs: {} })
const ledgerTotals = (players: Player[]) => ({
  buy: players.reduce((sum, p) => sum + invested(p), 0),
  out: players.reduce((sum, p) => sum + (p.out ?? 0), 0),
})

export function Table(p: DetailProps) {
  return <TableView {...p} key={p.session.id} />
}

function TableView({ session: s, save, remove, start, hands, notify, data }: DetailProps) {
  const draft = useDraft<TableDraft>('table:' + s.id, emptyTable)
  const { settle, tx, outs } = draft.value,
    players = s.players ?? []
  const [error, setError] = useState('')
  const fail = (e: string) => {
    notify(e)
    setError(e)
  }
  const lock = useRef(false)
  const pid = tx?.pid,
    selected = players.find((p) => p.id === pid)
  const total = ledgerTotals(players)
  const settlement = s.closed || settle
  const me = players.find((p) => p.id === s.me)
  const myResult = result(s)
  const raw = (p: Player) => (!s.closed && Object.hasOwn(outs, p.id) ? outs[p.id] : String(p.out ?? ''))
  const invalid = players.find((p) => raw(p) !== '' && !integer(raw(p)))
  const updated = players.map((p) => {
    const value = raw(p)
    const out = value !== '' && integer(value) ? Number(value) : null
    return p.out === out ? p : { ...p, out, outAt: out === null ? undefined : Date.now() }
  })
  const preview = { ...s, players: updated }
  const validTotal = validChips(ledgerTotals(updated).out)
  const status = balance(validTotal ? preview : s)
  const overflow = updated.find((p) => !cashFits(p, s.rule))
  const personal =
    !invalid && validTotal && !overflow && status.ok
      ? result({ ...preview, closed: true, quick: undefined, chips: undefined })
      : null
  const missingBuy = updated.filter((p) => !p.buys.length)
  const mismatch = s.quick !== undefined && personal !== null && s.quick !== personal
  const invalidMsg = invalid
    ? invalid.name + '的离桌筹码须为非负整数分'
    : !validTotal
      ? '离桌筹码合计过大'
      : overflow
        ? overflow.name + '的折算金额过大，请检查筹码和比例'
        : ''
  const ready = !invalidMsg && status.ok && (s.quick === undefined || !!me)
  const lot = s.rule.lot ?? 1
  const rounded = lot > 1 && updated.some((p) => (net(p) ?? 0) % lot !== 0)
  // The chip balance is authoritative. Only add up rounded amounts for the visible discrepancy.
  const roundingDiff =
    rounded && status.ok && !invalidMsg
      ? Number(updated.reduce((sum, p) => sum + BigInt(convert(net(p)!, s.rule)), 0n))
      : 0
  const switchView = (state = emptyTable()) => {
    draft.clear(state)
    setError('')
    top()
  }
  const enter = (p?: Player) => {
    lock.current = false
    draft.put({
      ...emptyTable(),
      tx: {
        pid: p?.id ?? '',
        name: p?.name ?? '',
        me: !!p && p.id === s.me,
        kind: p?.out != null ? 'out' : 'buy',
        amount: String(p?.out ?? ''),
      },
    })
    setError('')
    top()
  }
  const patchTx = (part: Partial<Tx>) => {
    if (tx) draft.put({ ...draft.value, tx: { ...tx, ...part } })
    setError('')
  }
  function commit(next: Session, message: string) {
    if (lock.current) return
    lock.current = true
    try {
      save(next, message)
    } catch {
      lock.current = false
      return fail('账目未保存，请核对输入和金额范围')
    }
    switchView()
    setTimeout(() => {
      lock.current = false
    }, 350)
  }
  function savePlayer(p: Player, mark: boolean, message: string) {
    const list = selected ? players.map((o) => (o.id === p.id ? p : o)) : [...players, p]
    try {
      const sum = ledgerTotals(list)
      if (!validChips(sum.buy) || !validChips(sum.out)) return fail('全桌筹码合计过大，请检查输入')
      if (!cashFits(p, s.rule)) return fail('折算金额过大，请检查筹码和比例')
    } catch {
      return fail('累计买入过大，请检查输入')
    }
    const mine = mark ? p.id : s.me === p.id ? undefined : s.me
    if (mark && me && me.id !== p.id && !confirm('将“我”从 ' + me.name + ' 改为 ' + p.name + '？')) return
    commit({ ...s, players: list, count: list.length, me: mine }, message)
  }
  function post() {
    if (!tx || s.closed) return
    if (tx.pid && !selected) return fail('该玩家已移除，请返回重新选择')
    const name = tx.name.trim()
    if (!name) return fail('请填写玩家名称')
    if (players.some((o) => o.id !== pid && sameName(o.name, name)))
      return fail('已有同名玩家，请换一个称呼')
    const p = selected ? { ...selected, name } : player(name)
    if (tx.amount === '') {
      if (tx.buyId || tx.kind === 'out') return fail('请填写本笔筹码分，或选择撤销原记录')
      if (selected && name === selected.name && (s.me === pid) === tx.me)
        return fail('请先输入买入或补码筹码分')
      return savePlayer(p, tx.me, selected ? '已更新玩家资料' : '已加入玩家')
    }
    if (!integer(tx.amount)) return fail('请输入有效的非负整数筹码分')
    const chips = Number(tx.amount)
    if (tx.kind === 'out') {
      if (!p.buys.length) return fail('请先登记首次买入')
      return savePlayer({ ...p, out: chips, outAt: Date.now() }, tx.me, '已保存离桌筹码')
    }
    if (!tx.buyId && p.out !== null) return fail('玩家已离桌，请先撤销离桌再补码')
    if (tx.buyId && !p.buys.some((b) => b.id === tx.buyId)) return fail('本笔已被撤销，请重新选择')
    p.buys = tx.buyId
      ? p.buys.map((b) => (b.id === tx.buyId ? { ...b, chips } : b))
      : [...p.buys, { id: uid(), at: Date.now(), chips }]
    savePlayer(p, tx.me, tx.buyId ? '已更正流水' : p.buys.length === 1 ? '已登记买入' : '已登记补码')
  }
  function cancelLine(p: Player, buyId?: string) {
    if (
      !confirm(buyId ? '撤销这笔买入或补码？将按剩余流水重新计算。' : '撤销离桌记录，让玩家回到在桌状态？')
    )
      return
    const next = buyId
      ? { ...p, buys: p.buys.filter((o) => o.id !== buyId) }
      : { ...p, out: null, outAt: undefined }
    savePlayer(next, s.me === p.id, '已撤销该笔')
  }
  function removePlayer(p: Player) {
    if (!confirm('移除 ' + p.name + ' 和此人的所有账目？')) return
    const list = players.filter((o) => o.id !== p.id)
    commit({ ...s, players: list, count: list.length, me: s.me === p.id ? undefined : s.me }, '已移除玩家')
  }
  function checkDuplicate(next: Session) {
    const amount = result(next)
    return (
      amount === null ||
      !data.sessions.some((o) => o.id !== s.id && o.date === next.date && result(o) === amount) ||
      confirm('同一天已有个人结果为 ' + money(amount) + ' 的记录。确认是不同场次？')
    )
  }
  function settleNow(close: boolean) {
    if (invalidMsg) return fail(invalidMsg)
    if (close && !ready) return
    if (
      close &&
      mismatch &&
      !confirm(
        '原速记 ' + money(s.quick!) + '，整桌核算 ' + money(personal!) + '。确认采用整桌结果更新个人统计？',
      )
    )
      return
    const next = { ...preview, closed: close }
    if (close && !checkDuplicate(next)) return
    commit(next, close ? '已核平并结束本场' : '已保存待核对账目')
  }
  function mark(p: Player) {
    const id = s.me === p.id ? undefined : p.id
    const next = { ...s, me: id }
    if (s.closed) {
      const amount = result(next)
      if (
        !confirm(
          '确认修改“我”的标记？' +
            (amount === null ? '本场将不再计入个人统计。' : '本场个人结果将为 ' + money(amount) + '。'),
        )
      )
        return
      if (!checkDuplicate(next)) return
    } else if (id && me && !confirm('将“我”从 ' + me.name + ' 改为 ' + p.name + '？')) return
    try {
      save(next, id ? '已标记为我' : '已取消标记')
    } catch {
      return fail('标记失败，请核对个人累计金额范围')
    }
  }
  const meButton = (p: Player) => (
    <button
      className="tl-text"
      onClick={() => mark(p)}
      aria-pressed={p.id === s.me}
      aria-label={p.name + (p.id === s.me ? '取消标记我' : '设为我')}
    >
      {p.id === s.me ? (
        <>
          <Check size={15} />我
        </>
      ) : (
        '设为我'
      )}
    </button>
  )
  if (tx && !s.closed) {
    const first = !selected?.buys.length
    const isOut = tx.kind === 'out'
    const canLeave = selected && !first
    const quick = first ? s.rule.buy : s.rule.add
    const choices = [...new Set([quick, 1000, 5000, 10000].filter((n): n is number => !!n))]
    const savedOut = selected?.out != null
    const caption = isOut ? '离桌筹码' : tx.buyId ? '更正流水' : first ? '首次买入' : '补码'
    return (
      <div className="tl stack">
        <button className="tl-text tl-left" onClick={() => switchView()}>
          <ArrowLeft size={17} />
          返回玩家列表
        </button>
        {draft.warning}
        <section className="card tl-group">
          <div className="between">
            <h3>{selected ? selected.name : '加入玩家'}</h3>
            {selected && <span className="muted">累计买入 {fmt(invested(selected))} 分</span>}
          </div>
          <div className="tl-line">
            <input
              aria-label="玩家名称"
              value={tx.name}
              maxLength={24}
              placeholder="玩家名称"
              onChange={(e) => patchTx({ name: e.target.value })}
            />
            <label className="tl-check">
              <input type="checkbox" checked={tx.me} onChange={(e) => patchTx({ me: e.target.checked })} />
              是我
            </label>
          </div>
          {canLeave && !savedOut && !tx.buyId && (
            <div className="tl-toggle">
              <button aria-pressed={!isOut} onClick={() => !isOut || patchTx({ kind: 'buy', amount: '' })}>
                补码
              </button>
              <button aria-pressed={isOut} onClick={() => isOut || patchTx({ kind: 'out', amount: '' })}>
                离桌
              </button>
            </div>
          )}
          <label className="field">
            {caption}（筹码分）
            <input
              className="tl-amount"
              inputMode="numeric"
              value={tx.amount}
              placeholder={selected || isOut ? '输入筹码分' : '可稍后登记'}
              onChange={(e) => patchTx({ amount: e.target.value })}
            />
            {integer(tx.amount) && (
              <small aria-live="polite">{amountHint(Number(tx.amount), s.rule)}</small>
            )}
          </label>
          {!isOut && !tx.buyId && (
            <div className="tl-choices">
              {choices.map((n) => (
                <button
                  key={n}
                  className="secondary"
                  aria-pressed={tx.amount === String(n)}
                  onClick={() => patchTx({ amount: String(n) })}
                >
                  {fmt(n)}
                </button>
              ))}
            </div>
          )}
          {isOut && savedOut && (
            <div className="tl-hint">该玩家已离桌。如需继续补码，请先撤销离桌记录。</div>
          )}
          {error && (
            <div className="tl-alert" role="alert">
              {error}
            </div>
          )}
          <button className="primary tl-main" onClick={post}>
            {!tx.amount && !tx.buyId && !isOut
              ? selected
                ? '保存玩家资料'
                : '确认加入'
              : '确认' + caption}
          </button>
          {tx.buyId && (
            <button className="tl-text" onClick={() => enter(selected)}>
              取消更正
            </button>
          )}
        </section>
        {selected && (
          <section className="card">
            <h3>
              <Clock3 size={18} />
              流水明细
            </h3>
            {!selected.buys.length && <p className="tl-hint">还没有买入记录</p>}
            {selected.buys.map((b, i) => (
              <div key={b.id} className="tl-ledger">
                <div>
                  <b>
                    {i ? '补码' : '买入'} {fmt(b.chips)} 分
                  </b>
                  <small>{when(b.at)}</small>
                </div>
                <button
                  className="tl-text"
                  onClick={() => {
                    patchTx({ kind: 'buy', amount: String(b.chips), buyId: b.id })
                    top()
                  }}
                >
                  更正
                </button>
                <button className="tl-text tl-delete" onClick={() => cancelLine(selected, b.id)}>
                  撤销
                </button>
              </div>
            ))}
            {savedOut && (
              <div className="tl-ledger">
                <div>
                  <b>离桌 {fmt(selected.out!)} 分</b>
                  <small>{selected.outAt ? when(selected.outAt) : ''}</small>
                </div>
                <button
                  className="tl-text"
                  onClick={() => {
                    patchTx({ kind: 'out', amount: String(selected.out), buyId: undefined })
                    top()
                  }}
                >
                  更正
                </button>
                <button className="tl-text tl-delete" onClick={() => cancelLine(selected)}>
                  撤销
                </button>
              </div>
            )}
            <button className="tl-text tl-delete" onClick={() => removePlayer(selected)}>
              <Trash2 size={16} />
              移除玩家
            </button>
          </section>
        )}
      </div>
    )
  }
  return (
    <div className="tl stack">
      {draft.warning}
      <section className="card tl-summary">
        <div className="between">
          <h3>{s.title || s.date + ' 牌局'}</h3>
          <button className="tl-text" aria-label="编辑牌局信息" onClick={() => start(s.rule, s)}>
            <PencilLine size={17} />
            编辑
          </button>
        </div>
        <div className="tl-meta">
          {[
            s.title ? s.date : '',
            rateLabel(s.rule),
            capLabel(s.rule),
            blindLabel(s.rule),
            s.minutes ? s.minutes + ' 分钟' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
        <div className="tl-kpis">
          <div>
            <small>全桌累计买入</small>
            <strong>
              {fmt(total.buy)} <span>分</span>
            </strong>
          </div>
          <div>
            <small>参与人数</small>
            <strong>
              {players.length} <span>人</span>
            </strong>
          </div>
        </div>
        {s.note && <p className="tl-note">{s.note}</p>}
        {myResult !== null && (
          <div className="between tl-total">
            <span>{s.closed ? '我的净盈亏' : '暂按个人速记统计'}</span>
            <b className={tone(myResult)}>{money(myResult)}</b>
          </div>
        )}
      </section>
      {!s.closed && (
        <div className="tl-toggle">
          <button
            aria-pressed={!settlement}
            onClick={() => {
              if (!settlement) return
              if (Object.keys(outs).length) settleNow(false)
              else switchView()
            }}
          >
            玩家账目
          </button>
          <button
            aria-pressed={!!settlement}
            onClick={() => {
              draft.put({ ...draft.value, settle: true })
              setError('')
            }}
          >
            结算核对
          </button>
        </div>
      )}
      {!settlement ? (
        <section className="card">
          <div className="between">
            <h3>
              <Users size={18} />
              玩家账目
            </h3>
            <button className="tl-text" onClick={() => enter()}>
              <UserPlus size={17} />
              加入玩家
            </button>
          </div>
          {players.length === 0 && <div className="tl-empty">添加玩家后，点名字登记买入、补码或离桌。</div>}
          {players.map((p) => (
            <div key={p.id} className="tl-player">
              <button className="tl-name" onClick={() => enter(p)}>
                <b>{p.name}</b>
                <small>
                  {p.buys.length ? '累计 ' + fmt(invested(p)) + ' 分' : '待买入'}
                  {p.out !== null ? ' · 已离桌 ' + fmt(p.out) + ' 分' : ''}
                </small>
              </button>
              {meButton(p)}
              <button className="secondary" onClick={() => enter(p)}>
                {p.out !== null ? '明细' : p.buys.length ? '补码' : '买入'}
              </button>
            </div>
          ))}
          {!!players.length && (
            <button
              className="primary tl-main tl-mt"
              onClick={() => {
                draft.put({ ...draft.value, settle: true })
                top()
              }}
            >
              全桌结算
              <ChevronRight size={17} />
            </button>
          )}
        </section>
      ) : (
        <>
          <section className="card tl-reconcile">
            <h3>
              <CircleCheck size={18} />
              {s.closed ? '已核平' : '全桌结算'}
            </h3>
            {!players.length && <p className="tl-hint">请先在玩家账目中添加玩家。</p>}
            {updated.map((p, i) => {
              const n = net(p)
              const cash = n === null ? null : convert(n, s.rule)
              return (
                <div className="tl-settle" key={p.id}>
                  <div className="between">
                    <b>{p.name}</b>
                    {meButton(p)}
                  </div>
                  <div className="tl-pair">
                    <div>
                      <small>累计买入（分）</small>
                      <strong>{p.buys.length ? fmt(invested(p)) : '未填写'}</strong>
                    </div>
                    {s.closed ? (
                      <div>
                        <small>离桌筹码（分）</small>
                        <strong>{fmt(p.out!)}</strong>
                      </div>
                    ) : (
                      <label className="field">
                        离桌筹码（分）
                        <input
                          aria-label={p.name + '离桌筹码'}
                          placeholder="待填写"
                          inputMode="numeric"
                          value={raw(players[i])}
                          onChange={(e) => {
                            draft.put({ ...draft.value, outs: { ...outs, [p.id]: e.target.value } })
                            setError('')
                          }}
                        />
                      </label>
                    )}
                  </div>
                  {n !== null && cash !== null ? (
                    <div className={'between tl-net ' + tone(n)}>
                      <span>{[signed(n) + ' 分', bbLabel(n, s.rule)].filter(Boolean).join(' · ')}</span>
                      <b>{Number.isSafeInteger(cash) ? money(cash) : '超出范围'}</b>
                    </div>
                  ) : (
                    <div className="tl-hint">待核对</div>
                  )}
                  {s.closed && (
                    <details>
                      <summary>查看流水</summary>
                      {p.buys.map((b, j) => (
                        <div className="between tl-meta" key={b.id}>
                          <span>
                            {j ? '补码' : '买入'} {fmt(b.chips)} 分
                          </span>
                          {when(b.at)}
                        </div>
                      ))}
                      <div className="between tl-meta">
                        <span>离桌 {fmt(p.out!)} 分</span>
                        {p.outAt ? when(p.outAt) : ''}
                      </div>
                    </details>
                  )}
                </div>
              )
            })}
            {!!players.length && (
              <div className={status.ok && !invalidMsg ? 'tl-info' : 'tl-alert'} aria-live="polite">
                {invalidMsg ||
                  (status.missing.length
                    ? '资料未齐 · ' + status.missing.join('、')
                    : status.diff
                      ? '全桌' + (status.diff > 0 ? '多出 ' : '少了 ') + fmt(Math.abs(status.diff)) + ' 分'
                      : '账目相符 · 差额 0 分')}
                {!!missingBuy.length && (
                  <div>请在玩家账目补填买入 · {missingBuy.map((p) => p.name).join('、')}</div>
                )}
              </div>
            )}
            {rounded && !invalidMsg && (
              <p className="tl-hint">
                逐人按净筹码折算，四舍五入至人民币分。
                {roundingDiff
                  ? '金额合计尾差 ' + money(roundingDiff) + '，按筹码核平，不分摊尾差。'
                  : '金额合计可能有尾差，按筹码核平。'}
              </p>
            )}
            {!me && (
              <p className="tl-hint">
                {s.quick !== undefined
                  ? '请先标记“我”，再核对速记金额。'
                  : '未标记“我”，本场不会计入个人统计。'}
              </p>
            )}
            {!s.closed && mismatch && !invalidMsg && (
              <p className="tl-alert">
                个人速记 {money(s.quick!)}，整桌核算 {money(personal!)}
                。核平时请确认是否采用整桌结果。
              </p>
            )}
            {!s.closed && !!Object.keys(outs).length && (
              <button
                className="tl-text"
                onClick={() => {
                  if (confirm('放弃本页未提交的离桌筹码修改？'))
                    switchView({ ...emptyTable(), settle: true })
                }}
              >
                撤销本页填写
              </button>
            )}
          </section>
          {!s.closed ? (
            <div className="tl-actions">
              <button className="secondary" onClick={() => settleNow(false)}>
                保存待核对
              </button>
              <button className="primary" disabled={!ready} onClick={() => settleNow(true)}>
                核平并结束
              </button>
            </div>
          ) : (
            <button
              className="secondary"
              onClick={() => {
                if (confirm('重新打开本场更正账目？再次核平前，个人统计会暂时移除此场或使用原速记值。'))
                  commit({ ...s, closed: false }, '已重新打开牌局')
              }}
            >
              更正账目
            </button>
          )}
        </>
      )}
      {error && (
        <div className="tl-alert" role="alert">
          {error}
        </div>
      )}
      <section className="card tl-links">
        <button className="tl-expand" onClick={() => hands(s)}>
          <span>
            <Spade size={18} />
            手牌复盘
          </span>
          <span className="muted">
            {s.hands.length} 手<ChevronRight size={17} />
          </span>
        </button>
        <button
          className="tl-expand"
          onClick={() => start({ ...s.rule, players: players.map((p) => p.name) })}
        >
          <span>
            <RefreshCcw size={17} />
            按此配置再开一局
          </span>
          <ChevronRight size={17} />
        </button>
      </section>
      <button className="tl-text tl-delete" onClick={() => remove(s.id)}>
        <Trash2 size={16} />
        删除本场记录
      </button>
    </div>
  )
}

const streetNames = ['翻牌前', '翻牌', '转牌', '河牌']
type HandRow = { name: string; pos: string; cards: string; street: string[]; last?: number }
type HandDraft = {
  small?: string
  big?: string
  capped?: boolean
  id: string
  board: string
  note: string
  rows: HandRow[]
}
const handRow = (name: string): HandRow => ({ name, pos: '', cards: '', street: ['', '', '', ''] })
const chips = (r: HandRow) => r.street.map((n) => (n === '' ? null : integer(n) ? Number(n) : NaN))
type ReviewProps = DetailProps & { independent?: boolean; replay?: (hand: Hand) => void }
export function Hands(p: ReviewProps) {
  return <HandReview {...p} key={p.session.id} />
}

function HandReview({ session: s, save, notify, independent, replay }: ReviewProps) {
  const names = s.players?.map((p) => p.name) ?? []
  const firstName = s.players?.find((p) => p.id === s.me)?.name ?? '我'
  const draft = useDraft<HandDraft | null>(independent ? 'study-draft' : 'hand:' + s.id, () => null)
  const hand = draft.value
  const cap = independent && hand ? (hand.capped ? 12000 : 0) : s.rule.cap
  const [error, setError] = useState('')
  const lock = useRef(false)
  const patch = (change: Partial<HandDraft>) => {
    if (hand) draft.put({ ...hand, ...change })
    setError('')
  }
  const patchRow = (i: number, change: Partial<HandRow>) => {
    if (hand) patch({ rows: hand.rows.map((r, j) => (i === j ? { ...r, ...change } : r)) })
  }
  const begin = (h?: Hand) => {
    lock.current = false
    setError('')
    draft.put(
      h
        ? {
            id: h.id,
            small: String(h.study?.sb ?? 5),
            big: String(h.study?.bb ?? 10),
            capped: !!h.study?.cap,
            board: h.board,
            note: h.note,
            rows: h.rows.map((r) => ({
              name: r.name,
              pos: r.pos,
              cards: r.cards,
              street: r.streets.map((n) => String(n ?? '')),
            })),
          }
        : {
            id: '',
            small: '5',
            big: '10',
            board: '',
            note: '',
            rows: independent ? [handRow(firstName), handRow('对手')] : [handRow(firstName)],
          },
    )
    top()
  }
  const stop = () => {
    draft.clear()
    setError('')
    top()
  }
  const checks = hand?.rows.map((row) => checkHand(chips(row), cap, row.last)) ?? []
  function persistHand(play = false) {
    if (!hand || lock.current) return
    const rows = hand.rows.map((r, i) => ({
      name: r.name.trim() || '玩家 ' + (i + 1),
      pos: r.pos.trim(),
      cards: r.cards.trim(),
      streets: chips(r),
    }))
    if (new Set(rows.map((r) => r.name)).size !== rows.length)
      return setError('同一玩家每手只能填写一次，请合并或区分名称')
    const issue = checks.find((c) => c.error)
    if (issue) {
      setError(issue.error)
      notify(issue.error)
      return
    }
    if (
      !(play && rows.length >= 2) &&
      !hand.board.trim() &&
      !hand.note.trim() &&
      rows.every((r) => !r.pos && !r.cards && r.streets.every((n) => n === null))
    )
      return setError('至少记录一个已知投入、牌面、位置或备注')
    if (hand.id && !s.hands.some((h) => h.id === hand.id)) return setError('原手牌已移除，请重新记录')
    const entry: Hand = { id: hand.id || uid(), board: hand.board.trim(), note: hand.note.trim(), rows }
    const prev = s.hands.find((h) => h.id === hand.id)
    const cards = [entry.board, ...rows.map((r) => r.cards)].map((v) => parseCards(v) ?? [])
    const changedCards =
      !prev ||
      prev.board !== entry.board ||
      JSON.stringify(rows.map((r) => r.cards)) !== JSON.stringify(prev.rows.map((r) => r.cards))
    if (
      changedCards &&
      (cards[0].length > 5 ||
        cards.slice(1).some((c) => c.length > 2) ||
        new Set(cards.flat()).size !== cards.flat().length)
    )
      return setError('请检查重复或多余的牌。公共牌最多 5 张，每人最多 2 张。')
    if (independent) {
      const sb = Number(hand.small),
        bb = Number(hand.big)
      if (hand.capped && bb > 12000) return setError('大盲不能超过单手 12000 分上限。')
      if (!sb || !bb || !validChips(sb) || !validChips(bb) || sb > bb)
        return setError('请用正整数填写大小盲，小盲不能超过大盲。')
      entry.study = { sb, bb, cap: hand.capped ? 12000 : 0 }
    }
    if (prev?.timeline) {
      const changed =
        rows.length !== prev.rows.length ||
        rows.some(
          (r, i) =>
            r.name !== prev.rows[i].name ||
            JSON.stringify(r.streets) !== JSON.stringify(prev.rows[i].streets),
        )
      if (changed) {
        if (!confirm('玩家或各街投入已修改。保存将清除本手的逐步行动和起始筹码，是否继续？')) return
      } else {
        entry.timeline = prev.timeline
        const error = validateTimeline(entry, { ...s.rule, ...entry.study })
        if (error) return setError(error)
      }
    }
    lock.current = true
    try {
      save(
        {
          ...s,
          hands: hand.id ? s.hands.map((h) => (h.id === hand.id ? entry : h)) : [...s.hands, entry],
        },
        '已保存复盘',
      )
    } catch {
      lock.current = false
      return setError('手牌未保存，请核对输入')
    }
    stop()
    if (play) replay?.(entry)
  }
  return (
    <div className="tl stack">
      {draft.warning}
      <section className="card tl-group">
        <div className="between">
          <h3>
            <Spade size={18} />
            {hand ? (hand.id ? '修改手牌' : '记录一手') : independent ? '独立手牌' : '关键手牌'}
          </h3>
          <b className="tl-label">{independent ? '不计入账本' : capLabel(s.rule)}</b>
        </div>
        {independent && hand && (
          <>
            <div className="tl-pair">
              <label className="field">
                小盲（分）
                <input
                  inputMode="numeric"
                  value={hand.small ?? ''}
                  onChange={(e) => patch({ small: e.target.value })}
                />
              </label>
              <label className="field">
                大盲（分）
                <input
                  inputMode="numeric"
                  value={hand.big ?? ''}
                  onChange={(e) => patch({ big: e.target.value })}
                />
              </label>
            </div>
            <select
              aria-label="单手上限"
              value={hand.capped ? 1 : 0}
              onChange={(e) => patch({ capped: e.target.value === '1' })}
            >
              <option value="0">无上限</option>
              <option value="1">每人每手 12000 分封顶</option>
            </select>
          </>
        )}
        {!independent && blindLabel(s.rule) && (
          <div className="tl-meta">
            {blindLabel(s.rule)}
            {cap && blindsOf(s.rule) ? ' · 每手上限 ' + unsignedBB(cap, s.rule) : ''}
          </div>
        )}
        {hand ? (
          <>
            <p className="tl-meta">
              {cap
                ? '每人每手四街共用 12000 分，下一手重置。'
                : cap === 0
                  ? '本局没有单手投入上限。'
                  : '本局未记录上限，仅汇总已填投入。'}
              空白表示记不清，填 0 表示没有投入。
            </p>
            <details>
              <summary>如何填每街投入</summary>
              <p className="tl-meta">
                每街填实际净投入总分。盲注、前注算在翻牌前。未跟注退回的筹码从本街扣除，底池派彩不扣除。修改会覆盖原数值。复盘不会改变盈亏。
              </p>
            </details>
            <label className="field">
              公共牌
              <input
                value={hand.board}
                onChange={(e) => patch({ board: e.target.value })}
                placeholder="选填，如 As 7h 2d Ks 9c"
              />
            </label>
            <CardPicker
              label="公共牌"
              value={hand.board}
              max={5}
              blocked={hand.rows.flatMap((r) => parseCards(r.cards) ?? [])}
              onChange={(board) => patch({ board })}
            />
            <p className="tl-meta">要逐步录入行动，可暂时留空各街投入，点击下方「保存并回放」。</p>
          </>
        ) : (
          <>
            <p className="tl-meta">共记录 {s.hands.length} 手。复盘不改变账目，只核验已填投入。</p>
            <button className="primary tl-main" onClick={() => begin()}>
              <Plus size={18} />
              记录一手
            </button>
          </>
        )}
      </section>
      {hand ? (
        <>
          <datalist id="tl-players">
            {names.map((n) => (
              <option value={n} key={n} />
            ))}
          </datalist>
          <datalist id="tl-positions">
            {['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map((n) => (
              <option value={n} key={n} />
            ))}
          </datalist>
          {hand.rows.map((row, i) => {
            const check = checks[i]
            return (
              <section key={i} className="card tl-group">
                <div className="tl-line">
                  <input
                    list="tl-players"
                    aria-label={'玩家 ' + (i + 1) + ' 名称'}
                    value={row.name}
                    onChange={(e) => patchRow(i, { name: e.target.value })}
                    placeholder={'玩家 ' + (i + 1)}
                  />
                  {hand.rows.length > 1 && (
                    <button
                      aria-label={'移除玩家 ' + (i + 1)}
                      className="tl-text tl-delete"
                      onClick={() => {
                        if (confirm('从本手移除这名玩家及其投入？'))
                          patch({ rows: hand.rows.filter((_, j) => i !== j) })
                      }}
                    >
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
                <div className="tl-pair">
                  <label className="field">
                    位置
                    <input
                      list="tl-positions"
                      value={row.pos}
                      onChange={(e) => patchRow(i, { pos: e.target.value })}
                      placeholder="选填，如 BTN"
                    />
                  </label>
                  <label className="field">
                    底牌
                    <input
                      value={row.cards}
                      onChange={(e) => patchRow(i, { cards: e.target.value })}
                      placeholder="选填，如 Ah Kd"
                    />
                  </label>
                </div>
                <CardPicker
                  label={(row.name || '玩家 ' + (i + 1)) + ' · 底牌'}
                  value={row.cards}
                  max={2}
                  blocked={[
                    ...(parseCards(hand.board) ?? []),
                    ...hand.rows.flatMap((r, j) => (i === j ? [] : (parseCards(r.cards) ?? []))),
                  ]}
                  onChange={(cards) => patchRow(i, { cards })}
                />
                <div className="tl-pair">
                  {streetNames.map((street, j) => (
                    <label className="field" key={street}>
                      {street}（分）
                      <input
                        inputMode="numeric"
                        placeholder="未知"
                        value={row.street[j]}
                        onChange={(e) =>
                          patchRow(i, {
                            last: j,
                            street: row.street.map((v, k) => (j === k ? e.target.value : v)),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                <div className={check.error ? 'tl-alert' : 'tl-info'} aria-live="polite">
                  <div className="between">
                    <b>
                      {handTotal(
                        check.sum,
                        independent ? { ...s.rule, sb: Number(hand.small), bb: Number(hand.big) } : s.rule,
                        row.street.some(Boolean),
                      )}
                    </b>
                    {check.remaining !== null && !check.error && (
                      <span>剩余 {fmt(check.remaining)} 分</span>
                    )}
                  </div>
                  {check.error || (!check.complete ? '记录不完整，仅核验已知投入' : '')}
                </div>
              </section>
            )
          })}
          <button
            className="secondary"
            onClick={() =>
              patch({
                rows: [
                  ...hand.rows,
                  handRow(names.find((n) => !hand.rows.some((r) => sameName(r.name, n))) ?? ''),
                ],
              })
            }
          >
            <UserPlus size={17} />
            增加玩家
          </button>
          <label className="card field">
            复盘备注
            <textarea
              value={hand.note}
              placeholder="选填，记录行动顺序或想法"
              rows={3}
              onChange={(e) => patch({ note: e.target.value })}
            />
          </label>
          {error && (
            <div className="tl-alert" role="alert">
              {error}
            </div>
          )}
          {replay && hand.rows.length <= 10 && (
            <button className="primary tl-main" onClick={() => persistHand(true)}>
              保存并回放
            </button>
          )}
          <button className="secondary tl-main" onClick={() => persistHand()}>
            <Save size={17} />
            保存手牌
          </button>
          <button
            className="tl-text"
            onClick={() => {
              if (confirm('放弃本次未保存的手牌修改？')) stop()
            }}
          >
            取消录入
          </button>
        </>
      ) : (
        s.hands
          .map((h, i) => (
            <section key={h.id} className="card tl-hand">
              <div className="between">
                <h3>第 {i + 1} 手</h3>
                <div className="row">
                  <button className="tl-text" onClick={() => begin(h)}>
                    编辑
                  </button>
                  <button
                    className="tl-text tl-delete"
                    aria-label={'删除第 ' + (i + 1) + ' 手'}
                    onClick={() => {
                      if (confirm('删除这手复盘？'))
                        save({ ...s, hands: s.hands.filter((o) => o.id !== h.id) }, '已删除手牌')
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
              {h.study && (
                <small>
                  盲注 {h.study.sb} / {h.study.bb} · {capLabel({ ...s.rule, ...h.study })}
                </small>
              )}
              {replay && h.rows.length > 0 && h.rows.length <= 10 && (
                <button className="secondary" onClick={() => replay(h)}>
                  回放与行动编辑 <ChevronRight size={17} />
                </button>
              )}
              {h.board && <div className="tl-info">公共牌　{h.board}</div>}
              {h.rows.map((r, j) => {
                const check = checkHand(r.streets, h.study?.cap ?? cap)
                return (
                  <div key={j} className="tl-saved-hand">
                    <div className="between">
                      <b>{[r.name, r.pos, r.cards].filter(Boolean).join(' · ')}</b>
                      <span>
                        {handTotal(
                          check.sum,
                          { ...s.rule, ...h.study },
                          r.streets.some((v) => v !== null),
                        )}
                      </span>
                    </div>
                    <div className="tl-streets">
                      {r.streets.map((v, k) => (
                        <div key={k}>
                          <small>{streetNames[k]}</small>
                          {v === null ? '未知' : fmt(v)}
                        </div>
                      ))}
                    </div>
                    {!check.complete && <div className="tl-hint">记录不完整</div>}
                  </div>
                )
              })}
              {h.note && <div className="tl-note">{h.note}</div>}
            </section>
          ))
          .reverse()
      )}
    </div>
  )
}
