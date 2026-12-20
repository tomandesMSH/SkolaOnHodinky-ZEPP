// Škola OnLine API helpers. Pure functions only: no network, no Zepp APIs,
// so they run in the side service and in the Node unit tests.
//
// The API is the one used by the official Škola OnLine mobile apps
// (SOL API 1.0, spec: https://aplikace.skolaonline.cz/solapi/swagger/v1/swagger.json).
// It is not a public API: parse leniently and never crash on unknown fields.

export const API_BASE = 'https://aplikace.skolaonline.cz/solapi/api'
export const TOKEN_URL = API_BASE + '/connect/token'
export const USER_URL = API_BASE + '/v1/user'
export const TIMETABLE_URL = API_BASE + '/v1/timeTable'

// Client ID and scope sent by the official mobile apps.
export const CLIENT_ID = 'test_client'
export const SCOPE = 'openid offline_access profile sol_api'

// Lesson kinds in the compact payload.
export const KIND_NORMAL = 0
export const KIND_SUBST = 1 // substitute lesson (suplování)
export const KIND_CANCEL = 2 // lesson that is not taking place (odpadá)
export const KIND_EVENT = 3 // school event (školní akce)
export const KIND_CHANGE = 4 // other change (e.g. moved, different room)

const CANCEL_WORDS = ['odpad', 'zrušen', 'zrusen', 'nekoná', 'nekona', 'volno']

// ---------- auth ----------

export function formBody(fields) {
  return Object.keys(fields)
    .filter((k) => fields[k] != null)
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(String(fields[k])))
    .join('&')
}

export function passwordGrant(username, password) {
  return formBody({ grant_type: 'password', client_id: CLIENT_ID, scope: SCOPE, username, password })
}

export function refreshGrant(refreshToken) {
  return formBody({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: refreshToken })
}

// Token endpoint JSON -> stored auth { a, r, exp } (exp = epoch ms), or null.
export function parseToken(body, now, previous) {
  if (!body || typeof body !== 'object' || typeof body.access_token !== 'string' || !body.access_token) return null
  const secs = Number(body.expires_in)
  return {
    a: body.access_token,
    r: body.refresh_token || (previous && previous.r) || null,
    exp: now + (Number.isFinite(secs) && secs > 0 ? secs : 3600) * 1000,
  }
}

// Access token still usable for at least `marginMs`?
export function tokenFresh(auth, now, marginMs) {
  return !!(auth && auth.a && auth.exp && now + (marginMs || 60000) < auth.exp)
}

// ---------- user ----------

// /v1/user -> { name, students: [{ id, name }] }.
// A parent account lists its children; the parent's own personID is refused by /v1/timeTable.
export function studentsFromUser(user) {
  if (!user || typeof user !== 'object') return { name: '', students: [] }
  const name = str(user.fullName) || str(user.displayName) || ''
  const children = Array.isArray(user.children) ? user.children : []
  const isParent = str(user.userType).toLowerCase() === 'parent' || children.length > 0
  if (isParent) {
    const students = children
      .filter((c) => c && str(c.id))
      .map((c) => {
        const n = str(c.displayName) || [str(c.firstName), str(c.lastName)].filter(Boolean).join(' ') || 'Žák'
        return { id: str(c.id), name: c.className ? `${n} (${str(c.className)})` : n }
      })
    return { name, students }
  }
  const id = str(user.personID)
  if (!id) return { name, students: [] }
  const cls = user.class && (str(user.class.abbrev) || str(user.class.name))
  return { name, students: [{ id, name: cls ? `${name} (${cls})` : name }] }
}

// ---------- dates ----------

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

export function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Monday of this week through Sunday of next week (local time), so the
// "next lesson" is known on Friday afternoon and over the weekend too.
export function fetchRange(now) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const back = (d.getDay() + 6) % 7 // days since Monday
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back)
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 13)
  return { from: ymd(from), to: ymd(to) }
}

export function timetableUrl(studentId, range) {
  return (
    TIMETABLE_URL +
    '?' +
    formBody({ StudentId: studentId, DateFrom: range.from + 'T00:00:00', DateTo: range.to + 'T23:59:59' })
  )
}

// "2026-09-07T08:55:00" / "08:55:00" -> "08:55"
function clock(v) {
  const m = /(?:T|^)(\d{1,2}):(\d{2})/.exec(str(v))
  return m ? pad(Number(m[1])) + ':' + m[2] : null
}

function dateOf(v) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(str(v))
  return m ? m[1] : null
}

// ---------- timetable ----------

function str(v) {
  return typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim()
}

function first(obj, ...keys) {
  if (!obj || typeof obj !== 'object') return ''
  for (const k of keys) {
    const v = str(obj[k])
    if (v) return v
  }
  return ''
}

const TITLE = /^(mgr|mga|bc|bca|ing|ing\.\s*arch|phdr|rndr|paeddr|mudr|judr|thdr|thlic|dr|doc|prof|ph\.?d|csc|drsc|dis|mba|ll\.?m|th\.?d)\.?,?$/i

// "Mgr. Jana Nováková, Ph.D." -> "Jana Nováková"
export function stripTitles(name) {
  return str(name)
    .split(/\s+/)
    .filter((t) => t && !TITLE.test(t))
    .join(' ')
    .replace(/,\s*$/, '')
}

function hourType(s) {
  return first(s.hourType, 'id').toUpperCase()
}

function changeText(s) {
  const kind = first(s.hourKind, 'description', 'name')
  if (kind) return kind
  if (hourType(s) && hourType(s) !== 'ROZVRH') return first(s.hourType, 'description', 'displayName')
  return ''
}

function isCancelled(s, change) {
  if (s.isCanceled === true || s.isCancelled === true) return true
  const hay = change.toLowerCase()
  return CANCEL_WORDS.some((w) => hay.indexOf(w) !== -1)
}

function teacherOf(s) {
  const t = Array.isArray(s.teachers) ? s.teachers.filter(Boolean) : []
  return t.map((x) => stripTitles(first(x, 'displayName')) || [str(x.name), str(x.surname)].filter(Boolean).join(' ') || str(x.abbrev)).filter(Boolean).join(', ')
}

function roomOf(s) {
  const r = Array.isArray(s.rooms) ? s.rooms.filter(Boolean) : []
  return {
    short: r.map((x) => first(x, 'abbrev', 'name')).filter(Boolean).join(', '),
    long: r.map((x) => first(x, 'name', 'abbrev')).filter(Boolean).join(', '),
  }
}

// One schedule entry -> compact lesson, or null if it has no usable time.
function lessonOf(s) {
  const b = clock(s.beginTime)
  if (!b) return null
  const e = clock(s.endTime) || b
  const type = hourType(s)
  const change = changeText(s)
  const room = roomOf(s)
  const subjName = first(s.subject, 'name', 'abbrev')
  let kind = KIND_NORMAL
  if (type === 'SUPLOVANI') kind = KIND_SUBST
  else if (type === 'SUPLOVANA') kind = KIND_CANCEL
  else if (type === 'SKOLNI_AKCE') kind = KIND_EVENT
  else if (type && type !== 'ROZVRH') kind = KIND_CHANGE
  if (kind !== KIND_SUBST && isCancelled(s, change)) kind = KIND_CANCEL

  const caption = Array.isArray(s.detailHours) && s.detailHours[0] ? first(s.detailHours[0], 'name') : ''
  const l = {
    s: b,
    e,
    n: subjName || str(s.title) || first(s.hourType, 'description') || change || 'Hodina',
    a: first(s.subject, 'abbrev'),
    r: room.short,
    t: teacherOf(s),
    k: kind,
  }
  if (room.long && room.long !== room.short) l.R = room.long
  if (caption) l.c = caption
  if (kind !== KIND_NORMAL && change) l.x = change
  const desc = str(s.description)
  if (desc && kind === KIND_EVENT) l.d = desc.slice(0, 200)
  return l
}

// /v1/timeTable -> { days: [{ d: 'YYYY-MM-DD', l: [lesson…] }] }, sorted.
//
// A substituted lesson (SUPLOVANA) and its substitute (SUPLOVANI) come back at
// the same time. The original is dropped and remembered on the substitute
// (o = what it replaced). A SUPLOVANA with no substitute means the lesson is off.
export function compactTimetable(payload) {
  const out = []
  const days = payload && Array.isArray(payload.days) ? payload.days : []
  for (const day of days) {
    if (!day || typeof day !== 'object') continue
    const d = dateOf(day.date)
    if (!d) continue
    const raw = Array.isArray(day.schedules) ? day.schedules : []
    let lessons = raw.map((s) => (s && typeof s === 'object' ? lessonOf(s) : null)).filter(Boolean)

    const subs = lessons.filter((l) => l.k === KIND_SUBST)
    lessons = lessons.filter((l) => {
      if (l.k !== KIND_CANCEL || l.x === undefined ? l.k !== KIND_CANCEL : false) return true
      if (l.k !== KIND_CANCEL) return true
      const sub = subs.find((x) => x.s === l.s && x.e === l.e)
      if (!sub) return true
      if (!sub.o) sub.o = [l.n, l.t].filter(Boolean).join(' · ')
      return false
    })
    lessons.sort((x, y) => (x.s < y.s ? -1 : x.s > y.s ? 1 : x.e < y.e ? -1 : x.e > y.e ? 1 : 0))
    const existing = out.find((x) => x.d === d)
    if (existing) existing.l = existing.l.concat(lessons).sort((x, y) => (x.s < y.s ? -1 : x.s > y.s ? 1 : 0))
    else out.push({ d, l: lessons })
  }
  out.sort((x, y) => (x.d < y.d ? -1 : 1))
  return { days: out }
}

// Readable message for a failed token request.
export function tokenError(status, body) {
  const err = body && typeof body === 'object' ? str(body.error) : ''
  if (status === 400 || status === 401) {
    if (err === 'invalid_grant' || err === 'invalid_client' || !err) return 'Špatné jméno nebo heslo.'
    return 'Přihlášení odmítnuto (' + err + ').'
  }
  if (status === 429) return 'Příliš mnoho pokusů. Zkuste to později.'
  return 'Server Škola OnLine vrátil chybu (HTTP ' + status + ').'
}
