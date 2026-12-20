// Watch-side timetable logic: what is on now, what is next, Czech labels.
// Pure functions (time is passed in), unit tested in Node.
import { KIND_NORMAL, KIND_SUBST, KIND_CANCEL, KIND_EVENT, KIND_CHANGE, ymd } from './sol.js'

export { KIND_NORMAL, KIND_SUBST, KIND_CANCEL, KIND_EVENT, KIND_CHANGE }

export const KIND_LABEL = {
  [KIND_SUBST]: 'Suplování',
  [KIND_CANCEL]: 'Odpadá',
  [KIND_EVENT]: 'Akce',
  [KIND_CHANGE]: 'Změna',
}

const DAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so']

export function todayKey(now) {
  return ymd(now)
}

// "08:55" -> minutes since midnight
export function toMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0
}

function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// Absolute time (epoch ms) of a lesson's start or end.
export function at(key, hhmm) {
  const d = keyToDate(key)
  const mins = toMin(hhmm)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(mins / 60), mins % 60).getTime()
}

export function dayLessons(data, key) {
  const days = (data && data.days) || []
  for (let i = 0; i < days.length; i++) if (days[i].d === key) return days[i].l || []
  return []
}

// Is this lesson actually taking place?
export function happens(l) {
  return l.k !== KIND_CANCEL
}

export function isChange(l) {
  return l.k !== KIND_NORMAL
}

// { today, current, next, nextKey } for the moment `now`.
// `current` and `next` skip cancelled lessons. `next` may be on a later day (nextKey).
export function snapshot(data, now) {
  const key = todayKey(now)
  const t = now.getTime()
  const today = dayLessons(data, key)
  let current = null
  let next = null
  let nextKey = null
  for (let i = 0; i < today.length; i++) {
    const l = today[i]
    if (!happens(l)) continue
    if (!current && at(key, l.s) <= t && t < at(key, l.e)) current = l
  }
  const days = (data && data.days) || []
  for (let i = 0; i < days.length && !next; i++) {
    const d = days[i]
    if (d.d < key) continue
    const ls = d.l || []
    for (let j = 0; j < ls.length; j++) {
      const l = ls[j]
      if (happens(l) && at(d.d, l.s) > t && l !== current) {
        next = l
        nextKey = d.d
        break
      }
    }
  }
  return { key, today, current, next, nextKey }
}

// Minutes from now until `ms`, rounded up so "za 1 min" shows until the bell.
export function minsUntil(ms, now) {
  return Math.max(0, Math.ceil((ms - now.getTime()) / 60000))
}

// 0 -> "teď", 5 -> "5 min", 80 -> "1 h 20 min", 1500 -> "25 h" (callers show the day instead)
export function durText(mins) {
  if (mins <= 0) return 'teď'
  if (mins < 60) return mins + ' min'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

// "Dnes", "Zítra", "po 22. 12."
export function dayLabel(key, now) {
  const today = keyToDate(todayKey(now))
  const d = keyToDate(key)
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000)
  if (diff === 0) return 'Dnes'
  if (diff === 1) return 'Zítra'
  return `${DAYS[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.`
}

// Strip a leading zero: "08:00" -> "8:00"
export function hm(hhmm) {
  return (hhmm || '').replace(/^0(\d)/, '$1')
}

// Czech plural for "změna".
export function changesText(n) {
  if (n === 1) return '1 změna'
  if (n >= 2 && n <= 4) return n + ' změny'
  return n + ' změn'
}

export function updatedText(at, now) {
  if (!at) return ''
  const mins = Math.floor((now.getTime() - at) / 60000)
  if (mins <= 0) return 'Aktualizováno teď'
  if (mins < 60) return `Aktualizováno před ${mins} min`
  const d = new Date(at)
  const same = ymd(d) === ymd(now)
  return `Aktualizováno ${same ? '' : d.getDate() + '. ' + (d.getMonth() + 1) + '. '}${d.getHours()}:${d.getMinutes() < 10 ? '0' : ''}${d.getMinutes()}`
}
