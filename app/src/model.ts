export type Rule = {
  id: string
  name: string
  // Price in integer CNY cents for a lot of chips. Version 1 priced one chip.
  rate: number | null
  lot?: number
  sb?: number
  bb?: number
  cap: 12000 | 0 | null
  blinds?: string
  players?: string[]
  buy?: number
  add?: number
  used?: number
}
export type Buy = { id: string; at: number; chips: number }
export type Player = { id: string; name: string; buys: Buy[]; out: number | null; outAt?: number }
export type HandAction = {
  street: number
  seat: number
  kind: 'blind' | 'check' | 'bet' | 'call' | 'raise' | 'fold' | 'allin' | 'return'
  amount: number
}
export type Hand = {
  study?: { sb: number; bb: number; cap: 0 | 12000 }
  timeline?: { stacks: (number | null)[]; actions: HandAction[] }
  id: string
  board: string
  note: string
  rows: { name: string; pos: string; cards: string; streets: (number | null)[] }[]
}
export type Session = {
  id: string
  date: string
  created: number
  title: string
  note: string
  minutes?: number
  count?: number
  rule: Rule
  quick?: number
  chips?: number
  players?: Player[]
  me?: string
  closed?: boolean
  hands: Hand[]
}
export type Data = { studies?: Hand[]; sessions: Session[]; templates: Rule[] }
export type Props = {
  data: Data
  ledgerVersion: number
  save: (s: Session, message?: string) => Promise<boolean>
  remove: (target: string | ReadonlySet<string>) => void
  setTemplates: (t: Rule[], message?: string) => Promise<boolean>
  open: (s: Session) => void
  edit: (s: Session) => void
  start: (rule?: Rule, existing?: Session) => void
  hands: (s: Session) => void
  back: () => void
  notify: (s: string) => void
  undo: () => void
}
export const uid = () => crypto.randomUUID()
export function today(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const blank: Rule = { id: 'unknown', name: '未记录', rate: null, cap: null }
export const presets: Rule[] = ([50, 100] as const).flatMap((rate) =>
  ([0, 12000] as const).map((cap) => ({
    id: rate + '-' + cap,
    rate,
    cap,
    name: (rate === 50 ? '5 毛' : '1 元') + ' · ' + (cap ? '12000 封顶' : '无上限'),
  })),
)
export function money(n: number, sign = true) {
  const signText = n < 0 ? '−' : n > 0 && sign ? '+' : ''
  const absolute = Math.abs(n)
  if (Number.isSafeInteger(absolute)) {
    const whole = Math.trunc(absolute / 100)
    return signText + '¥' + whole.toLocaleString('zh-CN') + '.' + String(absolute % 100).padStart(2, '0')
  }
  return (
    signText +
    '¥' +
    (absolute / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  )
}
