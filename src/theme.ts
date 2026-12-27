// Light or dark for the whole app. The stylesheet is written dark; the light one is made from it here by turning
// its greys over. Colours with a hue (the orange, clip colours) stay, and so does everything drawn on the video.
import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

const COLOUR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\([^)]*\)|\b(?:white|black)\b/gi

// A grey keeps its see-through amount and swaps dark for light.
export function flip(colour: string): string {
  let parts: number[]
  if (colour[0] === '#') {
    const hex = colour.length < 6 ? [...colour.slice(1)].map((c) => c + c).join('') : colour.slice(1)
    parts = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
    if (hex.length === 8) parts.push(parseInt(hex.slice(6), 16) / 255)
  } else if (colour.startsWith('rgb')) parts = colour.match(/[\d.]+/g)!.map(Number)
  else parts = colour.toLowerCase() === 'white' ? [255, 255, 255] : [0, 0, 0]
  const [r, g, b, a = 1] = parts
  const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)]
  if (high - low > 40) return colour
  // Near black becomes near white; dark panels are squeezed closer to white than text is to black.
  const shift = 252 - high * (high < 80 ? 0.55 : 0.93) - low
  const [R, G, B] = [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v + shift))))
  return a === 1 ? `rgb(${R}, ${G}, ${B})` : `rgba(${R}, ${G}, ${B}, ${a})`
}

// Rules that sit on the video, or are light themes of their own, are kept as they are.
const KEEP = /\.studio|\.intro|onvideo|\.caption\b|\.frame\b|\.art\b|demo-|\.cropper|\.mask|\.winbar|\.clip\b|\.word\b|\.playhead|\.head\b|drop-ghost|drag-pile/

const split = (selector: string) => selector.split(/,(?![^(]*\))/).map((s) => s.trim())
// :where() adds no weight, so the rules keep winning over each other exactly as they did.
const prefix = (selector: string) => split(selector).map((s) => (s.startsWith(':root') ? `:root:where(.light)${s.slice(5)}` : s === 'html' ? 'html:where(.light)' : `:where(html.light) ${s}`)).join(', ')

// Every colour in every rule is said again for the light theme, changed or not, so that the order in which
// rules win stays the same.
function lighten(rules: CSSRuleList): string {
  return [...rules].map((rule) => {
    if (rule instanceof CSSGroupingRule && !(rule instanceof CSSStyleRule)) {
      const inner = lighten(rule.cssRules)
      return inner && `${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${inner}}`
    }
    if (!(rule instanceof CSSStyleRule)) return ''
    const keep = KEEP.test(rule.selectorText)
    // White on a coloured button stays white.
    const coloured = /background[^;]*(var\(--accent\)|gradient)/.test(rule.style.cssText)
    const said = rule.style.cssText.split(/;(?![^(]*\))/).map((d) => d.trim()).filter((d) => /^(--|color:|background|border|outline|box-shadow|fill|stroke|accent-color|caret-color)/.test(d))
      .map((d) => (keep || d.startsWith('box-shadow') || (coloured && d.startsWith('color:')) ? d : d.replace(COLOUR, flip)))
    return said.length ? `${prefix(rule.selectorText)} { ${said.join('; ')}; }` : ''
  }).join('\n')
}

let made: HTMLStyleElement | undefined
function apply(theme: Theme) {
  if (theme === 'light' && !made) {
    const css = [...document.styleSheets].map((s) => lighten(s.cssRules)).join('\n')
    made = document.head.appendChild(document.createElement('style'))
    made.textContent = `${css}\nhtml.light { color-scheme: light; }`
  }
  document.documentElement.classList.toggle('light', theme === 'light')
  void window.api.theme(theme)
}

const read = (): Theme => (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light')
export function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme)
  apply(theme)
  dispatchEvent(new Event('theme'))
}
export const startTheme = () => apply(read())
export function useTheme() {
  const [theme, set] = useState(read)
  useEffect(() => {
    const changed = () => set(read())
    addEventListener('theme', changed)
    return () => removeEventListener('theme', changed)
  }, [])
  return theme
}
