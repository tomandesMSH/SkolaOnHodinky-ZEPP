// Shared layout and widget helpers for the watch pages (round + square screens).
import { createWidget, deleteWidget, widget, prop, align, text_style, event } from '@zos/ui'
import { getDeviceInfo, SCREEN_SHAPE_ROUND } from '@zos/device'
import { onGesture, offGesture, GESTURE_DOWN } from '@zos/interaction'
import { getScrollTop } from '@zos/page'
import { KIND_SUBST, KIND_CANCEL, KIND_EVENT, KIND_CHANGE } from '../shared/schedule.js'

const info = getDeviceInfo()
export const W = info.width
export const H = info.height
export const ROUND = info.screenShape === SCREEN_SHAPE_ROUND

// Everything is designed for a 480px screen and scaled.
const S = W / 480
export const px = (n) => Math.round(n * S)

// Round screens lose their corners: keep content inside a narrower column and start lower.
export const X = Math.round(ROUND ? W * 0.12 : W * 0.05)
export const CW = W - 2 * X
export const TOP = ROUND ? Math.round(H * 0.12) : px(20)
export const BOTTOM_PAD = ROUND ? Math.round(H * 0.2) : px(30)

export const C = {
  bg: 0x000000,
  card: 0x1c1c1e,
  press: 0x2c2c2e,
  line: 0x2c2c2e,
  text: 0xffffff,
  dim: 0x8e8e93,
  now: 0x30d158, // current lesson
  subst: 0xff9f0a, // suplování
  cancel: 0xff453a, // odpadá
  event: 0x0a84ff, // školní akce
  change: 0xffd60a, // other change
  err: 0xff6b5a,
}

export function kindColor(k) {
  if (k === KIND_SUBST) return C.subst
  if (k === KIND_CANCEL) return C.cancel
  if (k === KIND_EVENT) return C.event
  if (k === KIND_CHANGE) return C.change
  return null
}

export function text(opts) {
  return createWidget(widget.TEXT, {
    color: C.text,
    text_size: px(30),
    align_h: align.LEFT,
    align_v: align.CENTER_V,
    text_style: text_style.ELLIPSIS,
    ...opts,
  })
}

export function rect(opts) {
  return createWidget(widget.FILL_RECT, { color: C.bg, radius: 0, ...opts })
}

export function divider(y) {
  return rect({ x: X, y, w: CW, h: Math.max(1, px(2)), color: C.line })
}

// Tappable area: a background that lights up while pressed, plus child widgets.
export function tappable(bg, children, onTap, baseColor) {
  const base = baseColor == null ? C.bg : baseColor
  const all = [bg, ...children]
  all.forEach((wd) => {
    wd.addEventListener(event.CLICK_DOWN, () => bg.setProperty(prop.COLOR, C.press))
    wd.addEventListener(event.CLICK_UP, () => {
      bg.setProperty(prop.COLOR, base)
      onTap()
    })
  })
}

// Small coloured tag ("Suplování", "Odpadá"). Returns { w, widgets }.
export function tagWidth(label, h) {
  return px(16) + label.length * Math.round(h * 0.42)
}

export function tag(x, y, label, color, h) {
  const th = h || px(34)
  const w = tagWidth(label, th)
  const r = rect({ x, y, w, h: th, radius: Math.round(th / 2), color })
  const t = text({ x, y, w, h: th, text: label, color: 0x000000, text_size: Math.round(th * 0.62), align_h: align.CENTER_H })
  return { w, widgets: [r, t] }
}

// Outlined pill button. Returns both widgets so callers can track them.
export function button(y, label, onTap) {
  const w = px(220)
  const h = px(72)
  const lw = Math.max(1, px(2))
  const x = Math.round((W - w) / 2)
  const outline = createWidget(widget.STROKE_RECT, { x, y, w, h, radius: h / 2, line_width: lw, color: C.line })
  const btn = createWidget(widget.BUTTON, {
    x: x + lw,
    y: y + lw,
    w: w - 2 * lw,
    h: h - 2 * lw,
    radius: h / 2 - lw,
    text: label,
    text_size: px(30),
    color: C.text,
    normal_color: C.bg,
    press_color: C.press,
    click_func: onTap,
  })
  return [outline, btn]
}

// Keeps track of widgets that are rebuilt on every render.
export function widgetBag() {
  let list = []
  return {
    add(...ws) {
      ws.forEach((w) => w && list.push(w))
      return ws[0]
    },
    clear() {
      list.forEach((w) => deleteWidget(w))
      list = []
    },
  }
}

// "Pull to refresh": a downward swipe while the page is scrolled to the top.
export function onPullDown(cb) {
  onGesture({
    callback: (e) => {
      if (e === GESTURE_DOWN && (getScrollTop() || 0) <= 0) {
        cb()
        return true
      }
      return false
    },
  })
  return () => offGesture()
}

export function parseParams(p) {
  if (!p) return {}
  if (typeof p === 'object') return p
  try {
    return JSON.parse(p)
  } catch (e) {
    return {}
  }
}

export const ERR_NO_PHONE = 'Telefon není dostupný. Otevřete aplikaci Zepp a zkontrolujte Bluetooth.'
