import { useState } from 'react'
import {
  Activity,
  BookOpenCheck,
  GraduationCap,
  MessagesSquare,
  GitBranch,
  Calculator,
  ChevronRight,
  FlaskConical,
  FolderOpen,
  Play,
  Plus,
  Search,
  Target,
} from 'lucide-react'
import { PlayingCard } from './CardUI'
import { parseCards } from './cards'
import type { Data, Hand, Session } from './model'

type HubProps = {
  data: Data
  go: (id: number) => void
  manage: (s?: Session) => void
  replay: (h: Hand, s?: Session) => void
}
export function ReviewHub({ data, go, manage, replay }: HubProps) {
  const [query, search] = useState(''),
    [limit, show] = useState(6)
  const items: { h: Hand; s?: Session }[] = [
    ...(data.studies ?? []).map((h) => ({ h })).reverse(),
    ...data.sessions.flatMap((s) => s.hands.map((h) => ({ h, s })).reverse()),
  ]
  const list = items.filter(({ h, s }) =>
    [s?.title, s?.date, h.board, h.note, ...h.rows.flatMap((r) => [r.pos, r.name, r.cards])]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  return (
    <div className="stack hub">
      <section className="hub-demo">
        <div>
          <div className="hub-kicker">
            <span />
            示例牌局　·　5 / 10
          </div>
          <h2>顶对，河牌还要下注吗？</h2>
          <p>回看 13 步行动，逐街比较双方权益。</p>
          <button onClick={() => go(10)}>
            <Play fill="currentColor" size={15} />
            播放示例
          </button>
        </div>
        <div className="hub-art" aria-hidden="true">
          <PlayingCard card="As" />
          <PlayingCard card="Qs" />
        </div>
      </section>
      <button className="ev-promo" onClick={() => go(17)}>
        <Activity size={23} />
        <span>
          <b>EV 实战训练</b>
          <small>按收益损失判分 · TexasSolver 与 OpenSpiel 交叉验证</small>
        </span>
        <ChevronRight size={20} />
      </button>
      <div className="hub-tools">
        <button onClick={() => manage()}>
          <span>
            <Plus />
          </span>
          <strong>独立复盘</strong>
          <small>录入手牌与行动</small>
        </button>
        <button onClick={() => go(11)}>
          <span>
            <Calculator />
          </span>
          <strong>Equity 计算器</strong>
          <small>多人手牌与范围</small>
        </button>
        <button onClick={() => go(12)}>
          <span>
            <Target />
          </span>
          <strong>GTO 专项训练</strong>
          <small>分项练习与错题</small>
        </button>
        <button onClick={() => go(13)}>
          <span>
            <FlaskConical />
          </span>
          <strong>求解器实验室</strong>
          <small>河牌 · 双引擎对照</small>
        </button>
        <button onClick={() => go(16)}>
          <span>
            <GitBranch />
          </span>
          <strong>多街实验室</strong>
          <small>TexasSolver · 行动树</small>
        </button>
        <button onClick={() => go(15)}>
          <span>
            <MessagesSquare />
          </span>
          <strong>私人教练</strong>
          <small>根据错题安排复习</small>
        </button>
      </div>
      <button className="hub-practice" onClick={() => go(14)}>
        <GraduationCap size={20} /> GTO 进阶课 <span>16 个案例 · 48 道题</span>
      </button>
      <section className="card stack">
        <div className="between">
          <h3>
            我的手牌 <small>　{items.length} 手</small>
          </h3>
          <button className="link" onClick={() => manage()}>
            <FolderOpen size={17} />
            管理独立手牌
          </button>
        </div>
        {!!items.length && (
          <label className="hub-search">
            <Search size={18} />
            <input
              aria-label="搜索手牌"
              placeholder="搜索局名、玩家、牌面或备注"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                show(6)
              }}
            />
          </label>
        )}
        {!list.length && (
          <div className="hub-empty">
            <BookOpenCheck />
            <b>{items.length ? '未找到匹配的手牌' : '还没有复盘记录'}</b>
            {items.length ? (
              <button className="link" onClick={() => search('')}>
                清除筛选
              </button>
            ) : (
              <small>可单独记录一手，也可在「历史」中打开牌局添加手牌。复盘不会改变账目。</small>
            )}
          </div>
        )}
        {list.slice(0, limit).map(({ h, s }) => {
          const board = parseCards(h.board)
          return (
            <div className="hub-entry" key={JSON.stringify([s?.id, h.id])}>
              <button onClick={() => replay(h, s)}>
                <span>
                  <b>
                    {s ? s.title || s.date : '独立复盘'} · {h.rows.length} 人
                  </b>
                  <small>{h.rows.map((r) => [r.name, r.cards].join(' ')).join(' · ')}</small>
                  <small>
                    {h.timeline?.actions.length ? h.timeline.actions.length + ' 步行动' : '各街汇总'}
                    {h.note ? ' · ' + h.note : ''}
                  </small>
                </span>
                {!!board?.length && (
                  <span className="pc-group">
                    {board.slice(0, 5).map((c, i) => (
                      <PlayingCard key={i} card={c} />
                    ))}
                  </span>
                )}
                <ChevronRight size={17} />
              </button>
              <button className="link" onClick={() => manage(s)}>
                管理
              </button>
            </div>
          )
        })}
        {list.length > limit && (
          <button className="link" onClick={() => show(limit + 12)}>
            查看更多
          </button>
        )}
      </section>
    </div>
  )
}
