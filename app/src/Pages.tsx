import { scrollPageTop } from './viewport'
import { author, version } from '../package.json'
import { AppearanceCard, type useAppearance } from './ThemePicker'
import { useEffect, useState, useRef } from 'react'
import {
  ChevronRight,
  ChevronDown,
  Plus,
  Users,
  SlidersHorizontal,
  NotebookPen,
  Pencil,
  Trash2,
  Undo2,
  Download,
  Upload,
  FileSpreadsheet,
  Smartphone,
  Database,
  ScrollText,
  Eye,
  EyeOff,
  Layers3,
} from 'lucide-react'
import { type Data, type Props, type Session, money, today } from './model'
import { result, stats } from './logic'
import { backupJSON, cappedBlindWarnings, csv, download, mergeData, readBackup } from './storage'
import { rateLabel, bbLabel, blindKey } from './stakes'
import { Quick } from './Quick'

export function sorted(d: Data) {
  return [...d.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)
}
const reuse = (s: Session) => ({ ...s.rule, players: s.players?.map((p) => p.name) ?? s.rule.players })
const label = (s: Session) => s.title || (s.rule.rate ? s.rule.name : s.players ? '整桌记账' : '个人速记')
function listTag(s: Session) {
  const info = s.players
    ? !s.closed
      ? '待核对'
      : !s.me
        ? '未选本人'
        : '整桌已结算'
    : s.rule.rate || s.rule.blinds || s.rule.cap !== null
      ? '个人速记'
      : '未记录规则'
  return [s.date, info, blindKey(s.rule), s.hands.length ? s.hands.length + ' 手牌' : '']
    .filter(Boolean)
    .join(' · ')
}
type RowSelection = { ids: ReadonlySet<string>; toggle: (id: string) => void }

function Rows({
  rows,
  p,
  hide = false,
  selection,
}: {
  rows: Session[]
  p: Props
  hide?: boolean
  selection?: RowSelection
}) {
  return (
    <div className="ledgerRows">
      {rows.map((s, index) => {
        const n = result(s)
        const detail = (
          <button key={s.id} onClick={() => p.open(s)}>
            <span className={'rIcon ' + (s.players ? 'tableIcon' : '')}>
              {s.players ? <Users size={20} /> : <NotebookPen size={19} />}
            </span>
            <span className="rName">
              <b>{label(s)}</b>
              <small>{listTag(s)}</small>
            </span>
            <strong className={n && n > 0 ? 'pos' : n && n < 0 ? 'neg' : ''}>
              {hide ? '••••' : n === null ? '查看' : money(n)}
            </strong>
            <ChevronRight size={16} />
          </button>
        )
        if (!selection) return detail
        return (
          <div className="historyRow" key={s.id}>
            <label className="historyCheck">
              <input
                type="checkbox"
                aria-label={`选择第 ${index + 1} 场，${s.date}，${label(s)}`}
                checked={selection.ids.has(s.id)}
                onChange={() => selection.toggle(s.id)}
              />
            </label>
            {detail}
          </div>
        )
      })}
    </div>
  )
}
function Empty({ children }: { children: string }) {
  return (
    <div className="empty">
      <div className="receipt">
        <span />
        <span />
        <span />
      </div>
      <span>{children}</span>
    </div>
  )
}
function HomeTrend({ values }: { values: number[] }) {
  // One step per recorded day, relative to zero at the start of this period.
  let lo = 0,
    hi = 0
  for (const n of values) {
    lo = Math.min(n, lo)
    hi = Math.max(n, hi)
  }
  const points = values.length ? [0, ...values] : [0, 0]
  const y = (v: number) => (lo === hi ? 30 : 54 - ((v - lo) * 48) / (hi - lo))
  const line = points
    .map(
      (v, i) =>
        (i === 0 ? 'M' : 'L') + (4 + (i * 120) / (points.length - 1)).toFixed(2) + ' ' + y(v).toFixed(2),
    )
    .join(' ')
  return (
    <svg
      className="homeTrend"
      role="img"
      aria-label={values.length ? '按记录日累计净盈亏走势' : '暂无盈亏数据'}
      viewBox="0 0 128 60"
    >
      <defs>
        <linearGradient id="summaryFill" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".19" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {values.length > 0 && <path d={line + ' V60 H4Z'} fill="url(#summaryFill)" />}
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={values.length ? undefined : '3 6'}
      />
      <circle cx="124" cy={y(points.at(-1)!)} r="3" fill="currentColor" />
    </svg>
  )
}

function BlindWarning({ data }: { data: Data }) {
  const count = cappedBlindWarnings(data)
  return count ? (
    <div role="alert" className="neg">
      {count} 项历史记录或模板的大盲超过每手 12,000 分上限。原值已保留，请修改盲注或核对封顶规则。
    </div>
  ) : null
}

export function Home(p: Props & { goHistory: () => void }) {
  const [privacy, priv] = useState(() => {
    try {
      return { hide: localStorage.getItem('pocket:v1:hide') === 'yes', blocked: false }
    } catch {
      return { hide: true, blocked: true }
    }
  })
  const { hide, blocked } = privacy
  const [all, toggle] = useState(false)
  const quick = useRef<HTMLDivElement>(null)
  const [editing, expand] = useState(() => {
    try {
      return !!localStorage.getItem('pocket:v1:quick:new')
    } catch {
      return false
    }
  })
  function enterQuick() {
    const visible = window.matchMedia?.('(max-width: 815px)')?.matches && editing
    expand(!visible)
    if (visible) return
    requestAnimationFrame(() => {
      const field = quick.current?.querySelector<HTMLInputElement>('.amount input:enabled')
      field?.focus({ preventScroll: true })
      quick.current?.scrollIntoView?.({
        block: 'nearest',
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'instant' : 'smooth',
      })
    })
  }
  const rows = sorted(p.data),
    m = today().slice(0, 7)
  const r = stats(all ? rows : rows.filter((s) => s.date.startsWith(m)))
  const active = rows.filter((s) => s.players && !s.closed),
    prev = rows.find((s) => s.rule.rate)
  const val = money(r.total)
  return (
    <div className="home" data-quick={editing}>
      <section className="summary" data-long={(!hide && val.length > 8) || undefined}>
        {!hide && val.length <= 10 && <HomeTrend values={r.days.map((day) => day.cumulative)} />}
        <div className="sumBtns">
          <button onClick={() => toggle(!all)}>
            {all ? '累计' : '本月'}净盈亏
            <ChevronDown size={14} />
          </button>
          <button
            aria-label={hide ? '显示金额' : '隐藏金额'}
            onClick={() => {
              try {
                localStorage.setItem('pocket:v1:hide', hide ? 'no' : 'yes')
                priv({ hide: !hide, blocked: false })
              } catch {
                priv({ hide: !hide, blocked: true })
              }
            }}
          >
            {hide ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <div
          className="sumMoney"
          style={{
            fontSize:
              val.length > 12 ? 'clamp(18px,4vw,28px)' : val.length > 8 ? 'clamp(24px,6vw,36px)' : undefined,
          }}
        >
          {hide ? '••••••' : val}
        </div>
        <div className="sumMeta" style={r.count >= 100 ? { fontSize: 12, gap: 4 } : undefined}>
          <span>
            共 <b>{r.count}</b> 场
          </span>
          <i />
          <span>
            <b>{r.wins}</b> 赢
          </span>
          <span>
            <b>{r.losses}</b> 输
          </span>
          <span>
            <b>{r.ties}</b> 平
          </span>
        </div>
      </section>
      <div className="homeActions">
        {blocked && (
          <div role="alert" className="neg">
            浏览器限制了本地存储，草稿和显示偏好可能无法保留。仍可保存账本并在设置中导出备份。
          </div>
        )}
        <BlindWarning data={p.data} />
        <button className="primary" onClick={enterQuick} aria-controls="quick-entry">
          <Plus size={19} />
          快速记账
        </button>
        <button className="secondary" onClick={() => p.start()}>
          新开一局
        </button>
      </div>
      <div className="homeForm" ref={quick} id="quick-entry">
        <Quick
          {...p}
          save={async (s, msg) => {
            const saved = await p.save(s, msg)
            if (saved) {
              expand(false)
              scrollPageTop()
            }
            return saved
          }}
        />
      </div>
      {(active.length > 0 || prev) && (
        <div className="newTable">
          {active.map((s) => (
            <button className="secondary full" key={s.id} onClick={() => p.open(s)}>
              继续记账 · {s.title || s.date} <ChevronRight size={17} />
            </button>
          ))}
          {prev && (
            <button className="repeat" onClick={() => p.start(reuse(prev))}>
              <Undo2 size={16} /> 沿用上次 · {prev.rule.name}
            </button>
          )}
        </div>
      )}
      <section className="latest">
        <div className="between">
          <h3>最近记录</h3>
          <button className="link" onClick={p.goHistory}>
            全部记录 <ChevronRight size={15} />
          </button>
        </div>
        {rows.length ? (
          <Rows p={p} rows={rows.slice(0, 3)} hide={hide} />
        ) : (
          <div className="card">
            <Empty>还没有记录，记下第一场输赢吧</Empty>
          </div>
        )}
      </section>
    </div>
  )
}

function HistoryList({ rows, p, clear }: { rows: Session[]; p: Props; clear?: () => void }) {
  const [ids, setIds] = useState<Set<string>>(() => new Set())
  const all = rows.length > 0 && ids.size === rows.length
  function toggle(id: string) {
    setIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  return (
    <>
      <div className={rows.length ? 'historyTools' : 'between'}>
        {rows.length > 0 && (
          <label className="historyCheck" title={clear ? '全选当前筛选结果' : '全选历史记录'}>
            <input
              type="checkbox"
              checked={all}
              ref={(box) => {
                if (box) box.indeterminate = ids.size > 0 && !all
              }}
              onChange={() => setIds(all ? new Set() : new Set(rows.map((s) => s.id)))}
            />
            全选
          </label>
        )}
        <span className="muted" aria-live="polite">
          {ids.size ? `已选 ${ids.size}/${rows.length} 场` : `共 ${rows.length} 场`}
        </span>
        {clear && (
          <button className="link" onClick={clear}>
            清空筛选
          </button>
        )}
        {rows.length > 0 && (
          <button className="historyDelete" disabled={!ids.size} onClick={() => p.remove(ids)}>
            <Trash2 size={16} />
            删除
          </button>
        )}
      </div>
      <Rows rows={rows} p={p} selection={{ ids, toggle }} />
    </>
  )
}

export function History(p: Props) {
  const [q, search] = useState(''),
    [rule, select] = useState(''),
    [day, date] = useState(''),
    [show, expand] = useState(false)
  const rows = sorted(p.data),
    rules = [...new Set(rows.map((s) => s.rule.name))]
  if (rule && !rules.includes(rule)) rules.push(rule)
  function clearFilters() {
    date('')
    select('')
    search('')
  }
  const filtered = rows.filter(
    (s) =>
      (!day || day === s.date) &&
      (!rule || s.rule.name === rule) &&
      [
        s.title,
        s.note,
        s.rule.name,
        s.date,
        blindKey(s.rule),
        s.rule.blinds,
        s.players?.map((a) => a.name).join(' '),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  )
  return (
    <section className="card log">
      <div className="row">
        <input
          type="search"
          placeholder="搜索局名、盲注、备注或玩家"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <button className="secondary" aria-expanded={show} onClick={() => expand(!show)}>
          <SlidersHorizontal size={17} />
          筛选
        </button>
      </div>
      {show && (
        <div className="infoGrid">
          <label className="field">
            牌局日期
            <input type="date" value={day} onChange={(e) => date(e.target.value)} />
          </label>
          <label className="field">
            模板
            <select value={rule} onChange={(e) => select(e.target.value)}>
              <option value="">全部模板</option>
              {rules.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {/* Drop the selection when filters or the committed ledger change, including import and undo. */}
      <HistoryList
        key={JSON.stringify([q, day, rule, p.ledgerVersion])}
        rows={filtered}
        p={p}
        clear={q || day || rule ? clearFilters : undefined}
      />
      {!filtered.length && <Empty>{rows.length ? '没有符合条件的牌局' : '还没有牌局记录'}</Empty>}
    </section>
  )
}
export function Detail(p: Props & { session: Session }) {
  const s = p.session,
    n = result(s)!
  return (
    <div className="stack">
      <div className="card stack">
        <div className="between">
          <h2>{label(s)}</h2>
          <button className="secondary" onClick={() => p.edit(s)}>
            <Pencil size={17} />
            修改
          </button>
        </div>
        <div className="muted">{s.date} · 个人速记</div>
        <strong className={'entryAmt ' + (n > 0 ? 'pos' : n < 0 ? 'neg' : '')}>{money(n)}</strong>
        <dl className="details">
          {Object.entries({
            牌局模板: s.rule.name,
            筹码比例: s.rule.rate ? rateLabel(s.rule) : null,
            每手上限: s.rule.cap === null ? null : s.rule.cap ? s.rule.cap + ' 分' : '无上限',
            筹码盈亏: s.chips === undefined ? null : s.chips + ' 分',
            大盲盈亏: s.chips !== undefined ? bbLabel(s.chips, s.rule) : null,
            盲注: s.rule.blinds || blindKey(s.rule),
            时长: s.minutes ? s.minutes + ' 分钟' : null,
            人数: s.count,
            备注: s.note,
          }).map(([k, v]) =>
            v ? (
              <div className="between" key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ) : null,
          )}
        </dl>
      </div>
      <div className="card actions">
        <button onClick={() => p.hands(s)}>
          <Layers3 />
          关键手牌（{s.hands.length}）<ChevronRight />
        </button>
        <button onClick={() => p.start(s.rule, s)}>
          <Users />
          补全整桌记录
          <ChevronRight />
        </button>
        <button onClick={() => p.start(reuse(s))}>
          <Plus />
          按此配置再开一局
          <ChevronRight />
        </button>
        <button className="neg" onClick={() => p.remove(s.id)}>
          <Trash2 />
          删除记录
        </button>
      </div>
    </div>
  )
}
export function Settings(
  p: Props & {
    appearance: ReturnType<typeof useAppearance>
    commit: (d: Data) => Promise<boolean>
    updates: () => void
  },
) {
  const [preview, set] = useState<Data>(),
    [overwrite, replace] = useState(false)
  const merged = preview && mergeData(p.data, preview, overwrite)
  const backup = () => download('Pocket-' + today() + '.json', backupJSON(p.data), 'application/json')
  const [cached, ready] = useState(!!navigator.serviceWorker?.controller)
  useEffect(() => {
    if (!cached) navigator.serviceWorker?.ready.then(() => ready(true))
  }, [cached])
  return (
    <div className="stack">
      <AppearanceCard {...p.appearance} />
      <button className="card updatesLink" onClick={p.updates} aria-label="更新日志">
        <ScrollText size={20} />
        更新日志
        <small>v{version}</small>
        <ChevronRight size={18} />
      </button>
      <div className="card stack">
        <h3 className="row">
          <Database size={20} />
          我的数据 <small>Pocket {version}</small>
        </h3>
        <div className="muted">
          共 {p.data.sessions.length} 场记录，{p.data.templates.length}{' '}
          个自定义模板。数据仅保存在当前设备的浏览器内。换机、添加到主屏幕或清理网站数据前，请先导出备份。备份含账本、模板和手牌复盘，不含草稿、复盘标记、学习进度和本机策略。策略可在多街实验室逐份导出。
        </div>
        <div className="actions">
          <button onClick={backup}>
            <Download />
            导出完整备份 · JSON
          </button>
          <button
            onClick={() => download('Pocket-' + today() + '.csv', csv(p.data), 'text/csv;charset=utf-8')}
          >
            <FileSpreadsheet />
            导出个人盈亏 · CSV
          </button>
          <label>
            <Upload />从 JSON 备份恢复
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                set(undefined)
                replace(false)
                try {
                  set(readBackup(await f.text()))
                } catch {
                  p.notify('文件损坏或格式不兼容，原账本未改变')
                }
              }}
            />
          </label>
        </div>
        {merged && preview && (
          <div className="stack importPreview">
            <BlindWarning data={preview} />
            <b>
              备份含 {preview.sessions.length} 场记录、{preview.templates.length} 个模板和{' '}
              {preview.studies?.length ?? 0} 手独立复盘
            </b>
            <span>
              新增 {merged.added} 项，冲突 {merged.conflicts} 项，相同内容将跳过。
            </span>
            {!!merged.conflicts && (
              <select
                aria-label="冲突处理"
                value={overwrite ? '1' : '0'}
                onChange={(e) => replace(e.target.value === '1')}
              >
                <option value="0">冲突时保留本机记录</option>
                <option value="1">冲突时采用备份记录</option>
              </select>
            )}
            <div className="row">
              <button className="secondary" onClick={() => set(undefined)}>
                取消
              </button>
              <button
                className="primary"
                onClick={async () => {
                  if (await p.commit(merged.data)) set(undefined)
                }}
              >
                确认导入
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="card stack">
        <h3 className="row">
          <Smartphone size={20} />
          添加到手机主屏幕
        </h3>
        <div>iPhone 用 Safari 打开链接，点“分享”，选择“添加到主屏幕”。</div>
        <div>Android 用 Chrome 打开链接，从菜单选择“安装应用”或“添加到主屏幕”。</div>
        <small>
          {cached ? '离线缓存已就绪' : '请保持联网，等待离线缓存就绪。内置浏览器可能不支持安装。'}
        </small>
      </div>
      <footer className="authorCredit muted">
        <span>
          作者　{author.name}{' '}
          <a href={author.url} target="_blank" rel="noopener noreferrer">@TaxLee</a>
        </span>
        <a href={'mailto:' + author.email}>{author.email}</a>
      </footer>
    </div>
  )
}
