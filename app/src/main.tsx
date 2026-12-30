import { scrollPageTop } from './viewport'
import { lazy, Suspense, useState, useRef, useEffect, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ChevronLeft, Settings as Gear, X, Undo2 } from 'lucide-react'
import './style.css'
import { Updates } from './Updates'
import { Quick } from './Quick'
import { clearOwnDrafts, confirmDiscard, DraftPage } from './ledgerDraft'
import { Home, History, Detail, Settings } from './Pages'
import { Table, Setup, Hands } from './Table'
import { Learn, Stats } from './Insights'
import { Beginner } from './Beginner'
import './stakes.css'
import './river.css'
import './cards.css'
import './review.css'
import './replay.css'
import './equity.css'
import './trainer.css'
import './solver.css'
import './personal.css'
import { exampleHand, exampleRule } from './examples'
import { ReviewHub } from './ReviewHub'
import { Replay } from './Replay.tsx'
import { Equity } from './Equity.tsx'
import { SolverLab } from './SolverLab'
import { Academy } from './Academy'
import { Trainer } from './Trainer'
import { today, type Hand } from './model'
import { type Props, type Data, type Rule, type Session } from './model'
import { backupJSON, validate, loadDB, persist, download } from './storage'
import { useAppearance } from './ThemePicker'
import './skins.css'
import './jackpot.css'
function unavailable() {
  return { default: () => (
    <section className="card stack" role="alert">
      <h3>练习页面加载失败</h3>
      <p>可先返回记账。请保存正在编辑的内容，联网后关闭旧窗口，再重新打开。</p>
      <button className="secondary" onClick={() => location.reload()}>重新加载</button>
    </section>
  ) }
}
const Preflop15 = lazy(() => import('./Preflop15.tsx').then(m => ({ default: m.Preflop15 })).catch(unavailable))
const Decision = lazy(() => import('./Decision').then(m => ({ default: m.Decision })).catch(unavailable))
const Coach = lazy(() => import('./Coach').then(m => ({ default: m.Coach })).catch(unavailable))
const TreeLab = lazy(() => import('./TreeLab').then(m => ({ default: m.TreeLab })).catch(unavailable))

const tabs = ['记账', '历史', '复盘', '统计', '学习']
const pages = [0, 1, 9, 2, 3]
const titles = [
  '德扑账本',
  '历史记录',
  '个人统计',
  '学习中心',
  '数据与设置',
  '牌局详情',
  '修改记录',
  '整桌记账',
  '手牌复盘',
  '复盘中心',
  '手牌回放',
  'Equity 计算器',
  'GTO 专项训练',
  '求解器实验室',
  'GTO 进阶课',
  '私人教练',
  '多街实验室',
  'EV 实战训练',
  '翻前位置与范围',
  '更新日志',
  '零基础入门',
]
type Page = {
  reload?: number
  question?: string
  handId?: string
  sample?: boolean
  seed?: { dead?: string[]; board: string; players: { name: string; cards: string }[] }
  input?: Hand
  kind: number
  id?: string
  rule?: Rule
}
const pageKey = (pg: Page, i: number) => [i, pg.kind, pg.id, pg.reload].join('-')
function entryPath(): Page[] {
  if (location.hash === '#updates') return [{ kind: 0 }, { kind: 4 }, { kind: 19 }]
  if (location.hash === '#settings') return [{ kind: 0 }, { kind: 4 }]
  const to: Record<string, number> = {
    '#history': 1,
    '#review': 9,
    '#stats': 2,
    '#learn': 3,
    '#beginner': 20,
    '#solver': 13,
    '#academy': 14,
    '#coach': 15,
    '#tree': 16,
    '#ev': 17,
    '#full': 17,
    '#depth': 17,
    '#preflop': 18,
    '#equity': 11,
    '#training': 12,
  }
  const k = to[location.hash] ?? 0
  return k > 9
    ? [
        { kind: [12, 14, 15, 17, 18, 20].includes(k) ? 3 : 9 },
        {
          kind: k,
          question: location.hash === '#full' ? 'F40' : location.hash === '#depth' ? 'D100' : undefined,
        },
      ]
    : [{ kind: k }]
}
// Imports and undo retain the identity of unchanged records. Reopen editors
// whose source changed and let useDraft reconcile any unsaved local input.
function reloadEditors(path: Page[], before: Data, next: Data, undo: boolean) {
  const pages: Page[] = []
  for (const pg of path) {
    const session = pg.id ? next.sessions.find(s => s.id === pg.id) : undefined
    if (pg.id && !session) break
    if (pg.handId && !(session?.hands ?? next.studies)?.some(h => h.id === pg.handId)) {
      if (undo) break
      continue
    }
    if (pg.kind === 6 && session?.players) continue
    const changed = session
      ? session !== before.sessions.find(s => s.id === pg.id)
      : (pg.kind === 8 || (pg.kind === 10 && !pg.sample)) &&
        before.studies?.some((h, i) => h !== next.studies?.[i])
    pages.push(changed || (undo && pg.kind === 10)
      ? { ...pg, rule: session?.rule, reload: (pg.reload ?? 0) + 1 }
      : pg)
    if (undo && pg.kind === 10) break
  }
  return pages
}

function CoinBurst({ done }: { done: () => void }) {
  return (
    <div
      className="coinBurst"
      aria-hidden="true"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) done()
      }}
    >
      {Array.from({ length: 15 }, (_, i) => (
        <i
          key={i}
          style={{
            '--travel': (i - 7) * 0.06,
            '--peak': -48 - ((i * 79) % 126) + 'px',
            animationDelay: (i % 4) * 40 + 'ms',
          } as CSSProperties}
        />
      ))}
    </div>
  )
}

function App({ initial }: { initial: Awaited<ReturnType<typeof loadDB>> }) {
  const appearance = useAppearance()
  const [data, set] = useState(initial.data),
    current = useRef(initial),
    past = useRef<Data[]>([])
  const [path, route] = useState<Page[]>(() => entryPath())
  const [toast, say] = useState<{ msg: string; action: boolean } | null>(null),
    timer = useRef(0)
  const [failure, fail] = useState<Data>()
  const [saving, setSaving] = useState(false)
  const [burst, setBurst] = useState(0)
  useEffect(() => {
    if (appearance.selected !== 'jackpot') setBurst(0)
  }, [appearance.selected])
  const locked = useRef(false)
  const base = path[0].kind,
    page = path.at(-1)!
  const inSettings = page.kind === 4 || page.kind === 19

  function notify(msg: string, action = false) {
    clearTimeout(timer.current)
    say({ msg, action })
    timer.current = window.setTimeout(() => say(null), action ? 5000 : 3500)
  }
  async function commit(next: Data, msg: string, remember = true) {
    if (locked.current || current.current.data !== data) return false
    try {
      validate(next)
    } catch {
      notify('保存失败，请检查输入和金额范围')
      return false
    }
    locked.current = true
    setSaving(true)
    say(null)
    const snapshot = { version: current.current.version + 1, data: next }
    try {
      await persist(snapshot)
    } catch {
      // Keep the last committed data and every draft intact. Offer the proposed
      // change as an export and keep this window locked until it is reloaded.
      fail(next)
      setSaving(false)
      return false
    }
    if (remember) past.current = [...past.current.slice(-19), current.current.data]
    else past.current.pop()
    current.current = snapshot
    set(next)
    locked.current = false
    setSaving(false)
    if (msg) notify(msg, remember)
    return true
  }
  function canLeave(next: Page[], question?: string) {
    if (locked.current) return false
    const leaving = new Set(path.map(pageKey))
    next.map(pageKey).forEach(key => leaving.delete(key))
    return confirmDiscard(leaving, question)
  }
  function navigate(next: Page[]) {
    if (!canLeave(next)) return false
    route(next)
    scrollPageTop()
    return true
  }
  function tab(kind: number) {
    navigate([{ kind }])
  }
  function push(next: Page) {
    route((old) => [...old, next])
    scrollPageTop()
  }
  function back() {
    navigate(path.length > 1 ? path.slice(0, -1) : [{ kind: 0 }])
  }
  async function undo() {
    const prev = past.current.at(-1)
    if (!prev) return notify('暂无可撤销的操作')
    const pages = reloadEditors(path, data, prev, true)
    if (!canLeave(pages)) return
    if (!(await commit(prev, '已撤销', false))) return
    route(pages)
  }
  async function save(s: Session, msg?: string) {
    const d = current.current.data,
      exists = d.sessions.some((x) => x.id === s.id)
    const sessions = exists ? d.sessions.map((x) => (x.id === s.id ? s : x)) : [s, ...d.sessions]
    const templates = !exists
      ? d.templates.map((t) => (t.id === s.rule.id ? { ...t, used: Date.now() } : t))
      : d.templates
    const saved = await commit({ ...d, sessions, templates }, msg ?? '已保存')
    if (
      saved &&
      !exists &&
      appearance.selected === 'jackpot' &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ) {
      setBurst(n => n + 1)
    }
    return saved
  }
  async function importLedger(next: Data) {
    const pages = reloadEditors(path, data, next, false)
    if (!canLeave(pages)) return false
    if (!(await commit(next, '备份已合并'))) return false
    route(pages)
    return true
  }
  const p: Props = {
    data,
    ledgerVersion: current.current.version,
    save,
    undo,
    notify,
    back,
    async remove(target) {
      const single = typeof target === 'string'
      const ids = single ? new Set([target]) : target
      if (!ids.size || current.current.data !== data) return
      const sessions = data.sessions.filter((s) => !ids.has(s.id))
      if (data.sessions.length - sessions.length !== ids.size) return
      const next = [{ kind: 1 }]
      const question = single
        ? '删除这一场及其手牌记录？'
        : '确定删除选中的 ' + ids.size + ' 场牌局及其手牌记录？'
      if (!canLeave(next, question)) return
      const message = single ? '记录已删除' : '已删除 ' + ids.size + ' 场记录'
      if (!(await commit({ ...data, sessions }, message))) return
      ids.forEach(clearOwnDrafts)
      route(next)
      scrollPageTop()
    },
    setTemplates(t, msg) {
      return commit({ ...current.current.data, templates: t }, msg ?? '模板已更新')
    },
    open(s) {
      route((old) => {
        const i = old.findIndex((pg) => pg.kind === 5 && pg.id === s.id)
        if (i >= 0) return old.slice(0, i + 1)
        return [...(old.at(-1)?.kind === 7 ? old.slice(0, -1) : old), { kind: 5, id: s.id }]
      })
      scrollPageTop()
    },
    edit(s) {
      push({ kind: s.players ? 7 : 6, id: s.id, rule: s.rule })
    },
    start(rule, s) {
      push({ kind: 7, rule, id: s?.id })
    },
    hands(s) {
      push({ kind: 8, id: s.id })
    },
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!locked.current && e.key === 'Escape' && path.length > 1) back()
    }
    function deepLink(event: HashChangeEvent) {
      if (!navigate(entryPath()) && event.oldURL) history.replaceState(history.state, '', event.oldURL)
    }
    window.addEventListener('hashchange', deepLink)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', deepLink)
    }
  }, [path])
  function content(pg: Page): ReactNode {
    const go = (kind: number, question?: string) => push({ kind, question, sample: kind === 10 })
    const s = data.sessions.find((a) => a.id === pg.id)
    const independent: Session = {
      id: 'independent-library',
      date: today(),
      title: '独立复盘',
      note: '',
      created: 0,
      rule: { id: 'study', name: '独立复盘', cap: 0, rate: null },
      hands: data.studies ?? [],
    }
    const session = s ?? independent
    const write = (updated: Session, msg?: string) =>
      s
        ? save(updated, msg)
        : commit({ ...current.current.data, studies: updated.hands }, msg ?? '已保存独立复盘')
    const replay = (h: Hand, parent?: Session) => push({ kind: 10, id: parent?.id, handId: h.id })
    const deal = pg.sample ? exampleHand : session.hands.find((h) => h.id === pg.handId)
    const rule = pg.sample ? exampleRule : { ...session.rule, ...deal?.study }
    switch (pg.kind) {
      case 0:
        return <Home {...p} goHistory={() => tab(1)} />
      case 1:
        return <History {...p} />
      case 2:
        return <Stats {...p} />
      case 3:
        return <Learn {...p} go={go} train={() => push({ kind: 12 })} />
      case 4:
        return <Settings {...p} appearance={appearance} commit={importLedger} updates={() => go(19)} />
      case 19:
        return <Updates />
      case 20:
        return <Beginner back={back} />
      case 5:
        return s && (s.players ? <Table {...p} session={s} /> : <Detail {...p} session={s} />)
      case 6:
        return s && !s.players && <Quick {...p} session={s} />
      case 7:
        return <Setup {...p} rule={pg.rule} existing={s} />
      case 8:
        return <Hands {...p} session={session} independent={!s} save={write} replay={(h) => replay(h, s)} />
      case 9:
        return (
          <ReviewHub
            data={data}
            go={(kind) => push({ kind, sample: kind === 10 })}
            manage={(s) => push({ kind: 8, id: s?.id })}
            replay={replay}
          />
        )
      case 10:
        return (
          deal && (
            <Replay
              hand={deal}
              rule={rule}
              back={back}
              onSave={
                pg.sample
                  ? undefined
                  : (h) =>
                      write(
                        { ...session, hands: session.hands.map((x) => (x.id === h.id ? h : x)) },
                        '已保存行动记录',
                      )
              }
              onEquity={(seed) => push({ kind: 11, seed })}
              onSolve={(input) => push({ kind: 13, input, rule })}
            />
          )
        )
      case 11:
        return <Equity seed={pg.seed} />
      case 12:
        return <Trainer ev={() => go(17)} />
      case 13:
        return (
          <SolverLab
            hand={pg.input}
            rule={pg.rule}
            tree={() => push({ kind: 16, input: pg.input, rule: pg.rule })}
          />
        )
      case 14:
        return <Academy go={go} initialQuestion={pg.question} />
      case 15:
        return <Coach data={data} go={go} replay={replay} />
      case 17:
        return <Decision initial={pg.question} go={go} />
      case 18:
        return <Preflop15 initial={pg.question} go={go} />
      case 16:
        return <TreeLab onPractice={() => go(17)} go={go} hand={pg.input} rule={pg.rule} />
    }
  }
  return (
    <>
      <header className="mast" inert={saving || !!failure}>
        <div className="mastIn">
          <button className="brand" onClick={() => tab(0)}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 100 100"
              className="brandMark"
              aria-hidden="true"
            >
              <rect width="100" height="100" rx="24" fill="var(--blue)" />
              <path
                fill="var(--mark)"
                d="M50 14 Q35 29 25 40 C5 61 30 81 46 65 Q45 75 37 83 H63 Q55 75 54 65 C70 81 95 61 75 40 Q65 29 50 14"
              />
              <path
                fill="none"
                stroke="var(--blue)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M37 49l9 9 17-18"
              />
            </svg>
            Pocket
          </button>
          <nav aria-label="主导航">
            {tabs.map((t, i) => (
              <button
                key={t}
                aria-current={pages[i] === base && !inSettings ? 'page' : undefined}
                onClick={() => tab(pages[i])}
              >
                {t}
              </button>
            ))}
            <span
              className="activeLine"
              aria-hidden="true"
              style={{
                transform: 'translateX(' + 100 * Math.max(0, pages.indexOf(base)) + '%)',
                opacity: inSettings ? 0 : 1,
              }}
            />
          </nav>
          <button
            aria-label="数据与设置"
            title="主题外观与数据设置"
            aria-current={inSettings ? 'page' : undefined}
            className="settingsBtn"
            onClick={() => (inSettings ? back() : push({ kind: 4 }))}
          >
            <Gear size={22} />
          </button>
        </div>
      </header>
      {path.map((pg, i) => (
        <main
          className={pg.kind === 0 ? 'wide' : ''}
          key={pageKey(pg, i)}
          hidden={i !== path.length - 1}
          inert={saving || !!failure}
        >
          {pg.kind !== 0 && (
            <div className="pageTitle">
              {i > 0 && (
                <button onClick={back} aria-label="返回">
                  <ChevronLeft />
                </button>
              )}
              <h1>{pg.kind === 8 && !pg.id ? '独立复盘' : titles[pg.kind]}</h1>
            </div>
          )}
          <DraftPage.Provider value={pageKey(pg, i)}>
            <Suspense fallback={<p role="status" data-loading-page>正在加载练习…</p>}>
              {content(pg)}
            </Suspense>
          </DraftPage.Provider>
        </main>
      ))}
      {burst > 0 && appearance.selected === 'jackpot' && (
        <CoinBurst key={burst} done={() => setBurst(0)} />
      )}
      {saving && <div className="toast" role="status">正在保存…</div>}
      {!saving && !failure && toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.action && (
            <button onClick={undo}>
              <Undo2 size={16} />
              撤销
            </button>
          )}
          <button aria-label="关闭" onClick={() => say(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {failure && (
        <div className="fail">
          <div className="card stack">
            <h2>本次更改未能写入设备</h2>
            另一窗口可能修改了账本，或设备存储空间已满。请先导出当前内容，重新打开后核对并导入。
            <button
              className="primary"
              onClick={() => download('Pocket-recovery.json', backupJSON(failure), 'application/json')}
            >
              导出当前内容
            </button>
            <button className="secondary" onClick={() => location.reload()}>
              重新打开
            </button>
          </div>
        </div>
      )}
    </>
  )
}
const root = createRoot(document.getElementById('root')!)
loadDB()
  .then((initial) => {
    validate(initial.data)
    root.render(<App initial={initial} />)
  })
  .catch(() =>
    root.render(
      <main className="card stack">
        <h2>无法打开本地账本</h2>请允许此网站使用浏览器存储。若在应用内，请改用系统浏览器打开。
        <button className="primary" onClick={() => location.reload()}>
          重试
        </button>
      </main>,
    ),
  )
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js').catch(() => console.warn('离线缓存暂不可用'))
