import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, X } from 'lucide-react'
import { parseCards, deck, signs } from './cards'

export function PlayingCard({ card }: { card: string }) {
  const symbol = signs[card?.[1] as keyof typeof signs]
  return symbol ? (
    <span className={'pc-card pc-' + card[1]} aria-label={card} role="img">
      <span>{card[0]}</span>
      <span>{symbol}</span>
    </span>
  ) : (
    <span className="pc-card pc-back" role="img" aria-label="未知牌" />
  )
}

type Selection = {
  label: string
  value: string
  max: number
  blocked: string[]
  onChange: (v: string) => void
}
export function CardPicker({ label, value, max, blocked, onChange }: Selection) {
  const [draft, set] = useState<string[] | null>(null)
  const opened = !!draft,
    picked = parseCards(value) ?? []
  const pane = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!opened) return
    const focus = document.activeElement as HTMLElement | null,
      body = document.body.style,
      old = body.overflow
    body.overflow = 'hidden'
    pane.current?.focus()
    const listen = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        set(null)
      }
      if (e.key === 'Tab') {
        const buttons = pane.current?.querySelectorAll<HTMLButtonElement>('button:enabled')
        if (!buttons?.length) return
        const first = buttons[0],
          last = buttons[buttons.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === pane.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', listen, true)
    return () => {
      body.overflow = old
      window.removeEventListener('keydown', listen, true)
      focus?.focus({ preventScroll: true })
    }
  }, [opened])
  const slots = (cards: string[]) =>
    Array.from({ length: max }, (_, i) =>
      cards[i] ? (
        <PlayingCard card={cards[i]} key={i} />
      ) : (
        <span key={i} className="pc-empty">
          +
        </span>
      ),
    )
  return (
    <>
      <button
        type="button"
        className="pc-trigger"
        aria-label={label + ' 选牌 ' + picked.join(' ')}
        onClick={() => set([...new Set(picked)].filter((c) => !blocked.includes(c)).slice(0, max))}
      >
        <span>{label}</span>
        <span className="pc-group">{slots(picked)}</span>
        <ChevronRight size={16} />
      </button>
      {draft &&
        createPortal(
          <div
            className="pc-shade"
            onClick={(e) => {
              if (e.target === e.currentTarget) set(null)
            }}
          >
            <div
              role="dialog"
              className="pc-panel"
              tabIndex={-1}
              ref={pane}
              aria-modal="true"
              aria-label={label}
            >
              <div className="between">
                <strong>
                  {label} · {draft.length}/{max}
                </strong>
                <button className="pc-close" aria-label="关闭选牌" onClick={() => set(null)}>
                  <X size={19} />
                </button>
              </div>
              <div className="pc-picked">
                {Array.from({ length: max }, (_, i) =>
                  draft[i] ? (
                    <button
                      aria-label={'移除 ' + draft[i]}
                      key={i}
                      onClick={() => set(draft.filter((_, j) => i !== j))}
                    >
                      <PlayingCard card={draft[i]} />
                    </button>
                  ) : (
                    <span key={i} className="pc-empty">
                      {i + 1}
                    </span>
                  ),
                )}
              </div>
              <div className="pc-deck">
                {deck.map((c) => {
                  const has = draft.includes(c)
                  return (
                    <button
                      key={c}
                      className={'pc-' + c[1]}
                      aria-label={c}
                      disabled={blocked.includes(c) || (!has && draft.length === max)}
                      aria-pressed={has}
                      onClick={() => set(has ? draft.filter((d) => d !== c) : [...draft, c])}
                    >
                      {c[0]}
                      {signs[c[1] as keyof typeof signs]}
                    </button>
                  )
                })}
              </div>
              <div className="pc-footer">
                <button className="secondary" onClick={() => set([])}>
                  清空
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    onChange(draft.join(' '))
                    set(null)
                  }}
                >
                  完成选牌
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
