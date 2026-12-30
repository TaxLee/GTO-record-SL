import { Coins } from 'lucide-react'
import { blank, money, type Rule } from './model'
import { ratePresets, blindPresets, convert, resolveStakes, type StakesDraft } from './stakes'

export function StakesFields({
  value: v,
  onChange,
  cap = null,
}: {
  cap?: Rule['cap']
  value: StakesDraft
  onChange: (value: StakesDraft) => void
}) {
  const patch = (fields: Partial<StakesDraft>) => onChange({ ...v, ...fields })
  const { rule: r, error } = resolveStakes(v, { ...blank, cap })
  const cash = convert(1000, r)
  const blind = r.bb && convert(r.bb, r)
  const hasBlinds = !!(v.small || v.big || v.legacy)
  return (
    <div className="stakes">
      <div className="st-block">
        <div className="between st-head">
          <span>
            筹码比例 <small>每 1 元兑换</small>
          </span>
          {v.custom || v.ch || v.yuan ? (
            <button type="button" onClick={() => patch({ ch: '', yuan: '', custom: false })}>
              清除比例
            </button>
          ) : (
            <small>人民币</small>
          )}
        </div>
        <div className="st-picks" role="group" aria-label="每元对应筹码分">
          {ratePresets.map(({ ch, yuan, label }) => (
            <button
              key={ch}
              type="button"
              aria-label={label}
              aria-pressed={!v.custom && v.ch === ch && v.yuan === yuan}
              onClick={() => patch({ ch, yuan, custom: false })}
            >
              {ch}分
            </button>
          ))}
          <button
            type="button"
            aria-pressed={!!v.custom}
            onClick={() => patch({ custom: true, ch: v.ch || '', yuan: v.yuan || '1' })}
          >
            自定义
          </button>
        </div>
        {v.custom ? (
          <div className="st-fields">
            <label>
              筹码（分）
              <input
                inputMode="numeric"
                aria-label="比例筹码分"
                value={v.ch}
                maxLength={14}
                onChange={(e) => patch({ ch: e.target.value })}
                placeholder="如 1000"
              />
            </label>
            <strong>=</strong>
            <label>
              现金（元）
              <input
                inputMode="decimal"
                aria-label="比例现金元"
                value={v.yuan}
                maxLength={17}
                onChange={(e) => patch({ yuan: e.target.value })}
                placeholder="如 50"
              />
            </label>
          </div>
        ) : null}
        <div className="st-summary" aria-live="polite">
          <Coins size={16} />
          {!r.rate
            ? '请选择 1 元对应的筹码分，或自定义比例'
            : (v.custom ? '' : '1 元 = ' + v.ch + ' 分 · ') +
              (Number.isFinite(cash)
                ? '1,000 分 ' + (1000 % (r.lot ?? 1) ? '≈ ' : '= ') + money(cash, false)
                : '示例金额过大')}
        </div>
        {r.lot && <small>按净筹码一次换算，四舍五入到人民币分。</small>}
      </div>
      <div className="st-block">
        <div className="between st-head">
          <span>
            本局盲注 <small>筹码分</small>
          </span>
          {hasBlinds ? (
            <button type="button" onClick={() => patch({ small: '', big: '', legacy: undefined })}>
              清除盲注
            </button>
          ) : (
            <small>选填</small>
          )}
        </div>
        <div className="st-picks" role="group" aria-label="常用盲注">
          {blindPresets.map(([a, b]) => (
            <button
              type="button"
              key={b}
              aria-pressed={v.small === String(a) && v.big === String(b)}
              onClick={() => patch({ small: String(a), big: String(b), legacy: undefined })}
            >
              {a}/{b}
            </button>
          ))}
        </div>
        {v.legacy && <small>保留原盲注「{v.legacy}」。填写下方数值可替换。</small>}
        <div className="st-fields">
          <label>
            小盲（SB）
            <input
              aria-label="小盲"
              inputMode="numeric"
              maxLength={14}
              placeholder="小盲分数"
              value={v.small}
              onChange={(e) => patch({ small: e.target.value, legacy: undefined })}
            />
          </label>
          <strong>/</strong>
          <label>
            大盲（BB）
            <input
              aria-label="大盲"
              inputMode="numeric"
              maxLength={14}
              placeholder="大盲分数"
              value={v.big}
              onChange={(e) => patch({ big: e.target.value, legacy: undefined })}
            />
          </label>
        </div>
        {r.bb && (
          <div className="st-bb" aria-live="polite">
            1 BB = {r.bb} 分
            {Number.isFinite(blind) && (r.bb % (r.lot ?? 1) ? ' ≈ ' : ' = ') + money(blind!, false)}
          </div>
        )}
      </div>
      {error && (
        <div className="neg st-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
