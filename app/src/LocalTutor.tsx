import { useState, useEffect } from 'react'
import { Sparkles } from 'lucide-react'

type Api<T> = { availability: (options: object) => Promise<string>; create: (options: object) => Promise<T> }
type Model = { prompt: (s: string, args: { signal: AbortSignal }) => Promise<string>; destroy: () => void }
type Translator = { translate: (s: string) => Promise<string>; destroy: () => void }
type Device = { LanguageModel?: Api<Model>; Translator?: Api<Translator> }
const unavailable = '当前浏览器没有可用的端侧模型。可使用本机课程和逐手讲解，或在下方复制提问。'
export async function localTutor(platform: Device, context: string, signal: AbortSignal) {
  const lm = platform.LanguageModel
  const options = {
    expectedInputs: [{ type: 'text', languages: ['en'] }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
  }
  if (!lm || (await lm.availability(options)) !== 'available') throw Error(unavailable)
  signal.throwIfAborted()
  const model = await lm.create(options)
  let answer = ''
  try {
    signal.throwIfAborted()
    answer = await model.prompt(
      'Act as a poker study tutor. Use only the following post-session data. Explain one concept and ask one Socratic follow-up question. Keep the answer under 90 English words. Do not invent cards, inferred ranges, EVs or solver frequencies. Never infer playing ability from quiz scores. No live advice. Data: ' +
        context,
      { signal },
    )
  } finally {
    model.destroy()
  }
  signal.throwIfAborted()
  const tr = platform.Translator,
    pair = { sourceLanguage: 'en', targetLanguage: 'zh' }
  if (tr)
    try {
      if ((await tr.availability(pair)) === 'available') {
        const translator = await tr.create(pair)
        try {
          return await translator.translate(answer)
        } finally {
          translator.destroy()
        }
      }
    } catch {
      /* English fallback when no translation pack is available. */
    }
  return answer
}
export function LocalTutor({ context }: { context: string }) {
  const [answer, show] = useState(''),
    [error, warn] = useState(''),
    [busy, set] = useState(false)
  const [ctrl] = useState(() => new AbortController())
  useEffect(() => () => ctrl.abort(), [ctrl])
  async function run() {
    set(true)
    warn('')
    show('')
    try {
      const reply = await localTutor(window as Device, context, ctrl.signal)
      if (!ctrl.signal.aborted) show(reply)
    } catch (e) {
      if (!ctrl.signal.aborted)
        warn((e as Error).message === unavailable ? unavailable : '端侧推理未完成，可重试或复制下方提问。')
    } finally {
      if (!ctrl.signal.aborted) set(false)
    }
  }
  return (
    <section className="card stack">
      <div className="between">
        <h3>本机 AI 教练</h3>
        <button disabled={busy} className="secondary" onClick={run}>
          <Sparkles size={17} />
          {busy ? '思考中…' : answer ? '再问一次' : '生成复盘提示'}
        </button>
      </div>
      <small>
        仅调用浏览器已安装的端侧模型，无需密钥。没有本地翻译包时显示英文。模型答复供讨论，数值请用实验室复核。
      </small>
      {(answer || error) && (
        <p role="status" className="sl-info">
          {answer || error}
        </p>
      )}
    </section>
  )
}
