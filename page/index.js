// Main screen: current lesson, next lesson, today's list with changes highlighted.
// The last timetable is cached in LocalStorage, so the screen works offline.
import { BasePage } from '@zeppos/zml/base-page'
import { setStatusBarVisible, align, text_style } from '@zos/ui'
import { push } from '@zos/router'
import { LocalStorage } from '@zos/storage'
import { X, CW, W, TOP, BOTTOM_PAD, C, px, text, rect, divider, tappable, tag, tagWidth, button, widgetBag, onPullDown, kindColor, ERR_NO_PHONE } from '../utils/ui'
import {
  snapshot,
  at,
  minsUntil,
  durText,
  dayLabel,
  hm,
  changesText,
  updatedText,
  isChange,
  KIND_LABEL,
  KIND_CANCEL,
} from '../shared/schedule.js'

let storage = null
try {
  storage = new LocalStorage()
} catch (e) {
  storage = null
}
const CACHE_KEY = 'tt'
const AUTO_REFRESH_MIN = 30 // refetch while the screen stays open

function loadCache() {
  try {
    const d = JSON.parse((storage && storage.getItem(CACHE_KEY, '')) || 'null')
    return d && d.v === 1 ? d : null
  } catch (e) {
    return null
  }
}

function detail(l) {
  return [l.r, l.t].filter(Boolean).join(' · ')
}

Page(
  BasePage({
    state: { data: null, busy: false, status: '', isError: false, timer: null, lastMinute: -1 },

    build() {
      setStatusBarVisible(false)
      this.bag = widgetBag()
      this.state.data = loadCache()
      this.render()
      this.offPull = onPullDown(() => this.refresh())
      this.refresh()
      this.state.timer = setInterval(() => this.tick(), 15 * 1000)
    },

    onDestroy() {
      if (this.state.timer) clearInterval(this.state.timer)
      if (this.offPull) this.offPull()
      if (this.bag) this.bag.clear()
    },

    tick() {
      const d = this.state.data
      if (d && Date.now() - d.fetchedAt >= AUTO_REFRESH_MIN * 60000) return this.refresh()
      const m = new Date().getMinutes()
      if (m !== this.state.lastMinute) this.render()
    },

    refresh() {
      if (this.state.busy) return
      this.state.busy = true
      this.state.status = 'Načítám…'
      this.state.isError = false
      this.render()
      this.request({ method: 'tt.get' }, { timeout: 45000 })
        .then((res) => {
          if (res && res.ok) {
            this.state.data = res
            if (storage) storage.setItem(CACHE_KEY, JSON.stringify(res))
            this.state.status = ''
          } else {
            this.state.status = (res && res.message) || 'Něco se pokazilo.'
            this.state.isError = true
          }
        })
        .catch(() => {
          this.state.status = this.state.data ? 'Offline: zobrazuji uložený rozvrh.' : ERR_NO_PHONE
          this.state.isError = true
        })
        .finally(() => {
          this.state.busy = false
          this.render()
        })
    },

    openLesson(key, l) {
      push({ url: 'page/lesson', params: JSON.stringify({ key, l }) })
    },

    // Big card for the current or next lesson.
    lessonCard(y, label, labelColor, l, key, sub) {
      const bag = this.bag
      const h = px(170)
      const bg = bag.add(rect({ x: X, y, w: CW, h, radius: px(20), color: C.card }))
      const pad = px(18)
      const iw = CW - 2 * pad
      const kids = []
      kids.push(bag.add(text({ x: X + pad, y: y + px(10), w: iw, h: px(34), text: label, text_size: px(24), color: labelColor })))
      const col = kindColor(l.k)
      if (col != null) {
        const th = px(30)
        const label = KIND_LABEL[l.k]
        tag(X + CW - pad - tagWidth(label, th), y + px(12), label, col, th).widgets.forEach((w) => bag.add(w))
      }
      kids.push(bag.add(text({ x: X + pad, y: y + px(46), w: iw, h: px(52), text: l.n, text_size: px(40) })))
      kids.push(bag.add(text({ x: X + pad, y: y + px(98), w: iw, h: px(32), text: detail(l) || ' ', text_size: px(24), color: C.dim })))
      kids.push(bag.add(text({ x: X + pad, y: y + px(130), w: iw, h: px(32), text: sub, text_size: px(24), color: C.text })))
      tappable(bg, kids, () => this.openLesson(key, l), C.card)
      return y + h + px(14)
    },

    // Never leave a black screen: show the error instead.
    render() {
      try {
        this.draw()
      } catch (e) {
        this.bag.clear()
        this.bag.add(text({ x: X, y: TOP, w: CW, h: px(300), text: 'Chyba: ' + (e && e.message ? e.message : e), text_size: px(24), color: C.err, text_style: text_style.WRAP }))
      }
    },

    draw() {
      const bag = this.bag
      bag.clear()
      const now = new Date()
      this.state.lastMinute = now.getMinutes()
      const data = this.state.data
      let y = TOP

      if (!data) {
        bag.add(text({ x: X, y, w: CW, h: px(44), text: 'Rozvrh', text_size: px(30), color: C.dim, align_h: align.CENTER_H }))
        y += px(60)
        const msg = this.state.status && this.state.status !== 'Načítám…' ? this.state.status : 'Načítám rozvrh…'
        bag.add(
          text({
            x: X,
            y,
            w: CW,
            h: px(200),
            text: msg,
            text_size: px(26),
            color: this.state.isError ? C.err : C.dim,
            align_h: align.CENTER_H,
            text_style: text_style.WRAP,
          }),
        )
        y += px(220)
        if (!this.state.busy) bag.add(...button(y, 'Zkusit znovu', () => this.refresh()))
        return
      }

      const s = snapshot(data, now)
      const changes = s.today.filter(isChange).length

      // Header: "Dnes · po 21. 12." and the number of changes.
      const head = dayLabel(s.key, now) + ' · ' + now.getDate() + '. ' + (now.getMonth() + 1) + '.'
      bag.add(text({ x: X, y, w: CW, h: px(38), text: head, text_size: px(26), color: C.dim, align_h: align.CENTER_H }))
      y += px(40)
      if (changes) {
        bag.add(text({ x: X, y, w: CW, h: px(34), text: changesText(changes) + ' v rozvrhu', text_size: px(24), color: C.subst, align_h: align.CENTER_H }))
        y += px(38)
      }
      y += px(6)

      if (s.current) {
        const left = minsUntil(at(s.key, s.current.e), now)
        y = this.lessonCard(y, 'TEĎ · ' + hm(s.current.s) + '–' + hm(s.current.e), C.now, s.current, s.key, 'Končí za ' + durText(left))
      }
      if (s.next) {
        const start = at(s.nextKey, s.next.s)
        const mins = minsUntil(start, now)
        const when = s.nextKey === s.key ? 'Začíná za ' + durText(mins) : dayLabel(s.nextKey, now) + ' v ' + hm(s.next.s)
        const label = s.current ? 'DALŠÍ' : s.nextKey === s.key ? 'DALŠÍ · přestávka' : 'DALŠÍ HODINA'
        y = this.lessonCard(y, label + ' · ' + hm(s.next.s), C.dim, s.next, s.nextKey, when)
      } else if (!s.current) {
        bag.add(text({ x: X, y, w: CW, h: px(60), text: 'Žádná další hodina', text_size: px(30), color: C.dim, align_h: align.CENTER_H }))
        y += px(70)
      }

      // Today's list.
      y += px(6)
      bag.add(text({ x: X, y, w: CW, h: px(36), text: 'Dnešní rozvrh', text_size: px(24), color: C.dim }))
      y += px(40)
      bag.add(divider(y - px(2)))
      if (!s.today.length) {
        bag.add(text({ x: X, y: y + px(8), w: CW, h: px(50), text: 'Dnes nemáš vyučování', text_size: px(28), color: C.dim }))
        y += px(66)
      }
      const rowH = px(78)
      s.today.forEach((l) => {
        const isNow = l === s.current
        const col = kindColor(l.k)
        const off = l.k === KIND_CANCEL
        const bg = bag.add(rect({ x: X, y, w: CW, h: rowH, color: C.bg }))
        const kids = []
        if (col != null || isNow) kids.push(bag.add(rect({ x: X, y: y + px(10), w: px(6), h: rowH - px(20), radius: px(3), color: isNow ? C.now : col })))
        const tx = X + px(16)
        kids.push(bag.add(text({ x: tx, y: y + px(4), w: px(86), h: px(40), text: hm(l.s), text_size: px(26), color: isNow ? C.now : C.dim })))
        const nx = tx + px(90)
        const nw = CW - (nx - X)
        kids.push(bag.add(text({ x: nx, y: y + px(4), w: nw, h: px(40), text: l.n, text_size: px(30), color: off ? C.dim : C.text })))
        const sub = off ? 'Odpadá' + (l.r ? ' · ' + l.r : '') : col != null ? KIND_LABEL[l.k] + (detail(l) ? ' · ' + detail(l) : '') : detail(l)
        kids.push(bag.add(text({ x: nx, y: y + px(42), w: nw, h: px(30), text: sub || ' ', text_size: px(22), color: col != null ? col : C.dim })))
        if (off) kids.push(bag.add(rect({ x: nx, y: y + px(24), w: Math.min(nw, px(15.5) * l.n.length), h: Math.max(1, px(2)), color: C.dim })))
        tappable(bg, kids, () => this.openLesson(s.key, l))
        y += rowH
        bag.add(divider(y - px(1)))
      })

      // Status + refresh.
      y += px(16)
      const status = this.state.status || updatedText(data.fetchedAt, now)
      bag.add(
        text({
          x: X,
          y,
          w: CW,
          h: px(64),
          text: status,
          text_size: px(22),
          color: this.state.isError ? C.err : C.dim,
          align_h: align.CENTER_H,
          text_style: text_style.WRAP,
        }),
      )
      y += px(72)
      if (data.who) {
        bag.add(text({ x: X, y, w: CW, h: px(30), text: data.who, text_size: px(20), color: C.dim, align_h: align.CENTER_H }))
        y += px(38)
      }
      if (!this.state.busy) bag.add(...button(y, 'Obnovit', () => this.refresh()))
      y += px(72) + BOTTOM_PAD
      // Spacer so the page can scroll past the button on round screens.
      bag.add(rect({ x: 0, y, w: W, h: 1, color: C.bg }))
    },
  }),
)
