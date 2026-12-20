// Lesson detail: full subject, time, room, teacher and what changed.
import { BasePage } from '@zeppos/zml/base-page'
import { setStatusBarVisible, align, text_style } from '@zos/ui'
import { X, CW, W, TOP, BOTTOM_PAD, C, px, text, rect, tag, kindColor, parseParams } from '../utils/ui'
import { dayLabel, hm, KIND_LABEL } from '../shared/schedule.js'

Page(
  BasePage({
    build(params) {
      setStatusBarVisible(false)
      const { key, l } = parseParams(params)
      if (!l) return
      const now = new Date()
      let y = TOP

      const when = (key ? dayLabel(key, now) + ' · ' : '') + hm(l.s) + '–' + hm(l.e) + (l.c ? ' · ' + l.c + ' hod.' : '')
      text({ x: X, y, w: CW, h: px(36), text: when, text_size: px(24), color: C.dim, align_h: align.CENTER_H })
      y += px(44)

      const col = kindColor(l.k)
      if (col != null) {
        const th = px(36)
        const t = tag(0, y, KIND_LABEL[l.k], col, th)
        // Centre the tag.
        const x = Math.round((W - t.w) / 2)
        t.widgets.forEach((wd) => wd.setProperty && wd.setProperty(0, 0))
        t.widgets[0].x = x
        rect({ x, y, w: t.w, h: th, radius: Math.round(th / 2), color: col })
        text({ x, y, w: t.w, h: th, text: KIND_LABEL[l.k], color: 0x000000, text_size: Math.round(th * 0.62), align_h: align.CENTER_H })
        y += th + px(12)
      }

      text({
        x: X,
        y,
        w: CW,
        h: px(110),
        text: l.n,
        text_size: px(38),
        align_h: align.CENTER_H,
        text_style: text_style.WRAP,
        color: col === C.cancel ? C.dim : C.text,
      })
      y += px(118)

      const rows = [
        ['Učebna', l.R || l.r],
        ['Vyučující', l.t],
        ['Změna', l.x],
        ['Místo', l.o],
        ['Popis', l.d],
      ].filter((r) => r[1])

      rows.forEach(([label, value]) => {
        text({ x: X, y, w: CW, h: px(30), text: label, text_size: px(22), color: C.dim })
        y += px(32)
        const lines = Math.min(4, Math.max(1, Math.ceil((value.length * px(15)) / CW)))
        const h = lines * px(38)
        text({ x: X, y, w: CW, h, text: value, text_size: px(28), text_style: text_style.WRAP })
        y += h + px(14)
      })

      rect({ x: 0, y: y + BOTTOM_PAD, w: W, h: 1, color: C.bg })
    },
  }),
)
