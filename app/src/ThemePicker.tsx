import { useState, useEffect, useLayoutEffect } from 'react'
import { Check, Palette, Moon, Sun, Coins } from 'lucide-react'
import {
  chooseTheme,
  fallback,
  parseAppearance,
  resolveTheme,
  themeKey,
  themeNames,
  themes,
  type Appearance,
} from './appearance'

function storedAppearance() {
  try {
    return parseAppearance(localStorage.getItem(themeKey))
  } catch {
    return fallback
  }
}
const media = window.matchMedia?.('(prefers-color-scheme: dark)')
export function useAppearance() {
  const [pref, set] = useState(storedAppearance)
  const [dark, system] = useState(!!media?.matches)
  const [volatile, unsaved] = useState(false)
  const selected = resolveTheme(pref, dark)
  useEffect(() => {
    const follow = () => system(!!media?.matches)
    const sync = (e: StorageEvent) => {
      if (e.key === themeKey || e.key === null) {
        set(parseAppearance(e.newValue))
        unsaved(false)
      }
    }
    follow()
    if (media?.addEventListener) media.addEventListener('change', follow)
    else media?.addListener?.(follow)
    window.addEventListener('storage', sync)
    return () => {
      if (media?.removeEventListener) media.removeEventListener('change', follow)
      else media?.removeListener?.(follow)
      window.removeEventListener('storage', sync)
    }
  }, [])
  useLayoutEffect(() => {
    const root = document.documentElement
    const change = root.dataset.theme && root.dataset.theme !== selected
    if (change && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      root.setAttribute('data-transition', '')
    }
    root.dataset.theme = selected
    const chrome = getComputedStyle(root).getPropertyValue('--surface').trim()
    if (chrome) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', chrome)
    const finish = () => root.removeAttribute('data-transition')
    const timer = window.setTimeout(finish, 290)
    return () => {
      window.clearTimeout(timer)
      finish()
    }
  }, [selected])
  function select(mode: Appearance['mode']) {
    const next = chooseTheme(pref, mode)
    set(next)
    try {
      localStorage.setItem(themeKey, JSON.stringify(next))
      unsaved(false)
    } catch {
      unsaved(true)
    }
  }
  return { pref, selected, select, volatile }
}

export function AppearanceCard({ pref, selected, select, volatile }: ReturnType<typeof useAppearance>) {
  const auto = pref.mode === 'system'
  const Icon = selected === 'jackpot' ? Coins : selected === 'night' ? Moon : Sun
  return (
    <section className="card appearance" aria-labelledby="appearance-title">
      <div className="between">
        <h3 id="appearance-title" className="row">
          <Palette size={20} />
          主题外观
        </h3>
        <span className="themeStatus" aria-live="polite" aria-atomic="true">
          <Icon size={15} />
          {themeNames[selected]}
        </span>
      </div>
      <div className="skins" role="group" aria-label="手动选择主题">
        {themes.map((id, i) => (
          <button
            key={id}
            className="skin"
            type="button"
            aria-label={themeNames[id]}
            aria-pressed={selected === id}
            onClick={() => select(id)}
          >
            <span className="sample" data-theme={id} aria-hidden="true">
              <span className="sampleNav">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="sampleHero">
                <i />
                <i />
              </span>
              <span className="samplePair">
                <i />
                <i />
              </span>
              <span className="sampleRow" />
              {selected === id && (
                <span className="selectedDot">
                  <Check size={15} />
                </span>
              )}
            </span>
            <span className="skinLabel">
              <span aria-hidden="true">C{i + 1}</span>
              {themeNames[id]}
            </span>
          </button>
        ))}
      </div>
      <div className="followRow">
        <div>
          <b>跟随系统</b>
          <small id="theme-detail">
            {auto
              ? '系统浅色时用' + themeNames[pref.day] + '，深色时用深夜蓝。点击上方皮肤可手动切换。'
              : '已固定为' + themeNames[selected] + '。开启后随系统深浅色切换。'}
          </small>
        </div>
        <button
          className="themeSwitch"
          type="button"
          role="switch"
          aria-checked={auto}
          aria-label="跟随系统"
          aria-describedby="theme-detail"
          onClick={() => select(auto ? selected : 'system')}
        >
          <span />
        </button>
      </div>
      {volatile && <small role="alert">浏览器限制了本地存储，本次选择仅在当前页面有效。</small>}
    </section>
  )
}
