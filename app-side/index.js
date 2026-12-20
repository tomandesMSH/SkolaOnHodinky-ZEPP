// Side Service (runs in the Zepp phone app).
//
// - Login: the Settings App writes { u, p } to the `login` key. This service
//   exchanges it for OAuth tokens and deletes the password right away, so only
//   tokens are kept (`auth` = { a, r, exp }).
// - Timetable: the watch asks with `tt.get`; this service refreshes the access
//   token when needed, downloads this week and next, and answers with a compact
//   payload (see shared/sol.js).
//
// The only host this service ever talks to is aplikace.skolaonline.cz.
import { BaseSideService } from '@zeppos/zml/base-side'
import {
  TOKEN_URL,
  USER_URL,
  passwordGrant,
  refreshGrant,
  parseToken,
  tokenFresh,
  studentsFromUser,
  fetchRange,
  timetableUrl,
  compactTimetable,
  tokenError,
} from '../shared/sol.js'

const K_LOGIN = 'login' // pending { u, p } from the settings page; deleted after use
const K_USERNAME = 'username'
const K_AUTH = 'auth' // { a, r, exp }
const K_PROFILE = 'profile' // { name, students: [{ id, name }] }
const K_STUDENT = 'student' // selected student id
const K_STATUS = 'status' // { ok, text, time } shown in settings

// Errors carry a flag instead of a subclass (safer across JS engines).
function flagged(message, flag) {
  const e = new Error(message)
  e[flag] = true
  return e
}

function readJson(settings, key) {
  try {
    const v = settings.getItem(key)
    return v ? JSON.parse(v) : null
  } catch (e) {
    return null
  }
}

function parseBody(body) {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body)
    } catch (e) {
      return null
    }
  }
  return body
}

function timeLabel() {
  const d = new Date()
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getHours()}:${d.getMinutes() < 10 ? '0' : ''}${d.getMinutes()}`
}

AppSideService(
  BaseSideService({
    onInit() {
      // Settings may have been changed while this service was not running.
      this.processLogin()
    },

    onSettingsChange({ key, newValue }) {
      if (key === K_LOGIN && newValue) this.processLogin()
    },

    onRequest(req, res) {
      if (req.method !== 'tt.get') return
      this.getTimetable().then((data) => res(null, data))
    },

    setStatus(ok, text) {
      this.settings.setItem(K_STATUS, JSON.stringify({ ok, text, time: timeLabel() }))
    },

    async send(opts) {
      try {
        return await this.fetch(opts)
      } catch (e) {
        throw flagged('Telefon není připojen k internetu.', 'net')
      }
    },

    async post(body) {
      const resp = await this.send({
        url: TOKEN_URL,
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
        timeout: 20000,
      })
      return { status: resp.status, body: parseBody(resp.body) }
    },

    // ---------- login ----------

    async processLogin() {
      if (this.loginBusy) return
      const pending = readJson(this.settings, K_LOGIN)
      if (!pending) return
      // Forget the password before anything else can fail.
      this.settings.removeItem(K_LOGIN)
      if (!pending.u || !pending.p) return this.setStatus(false, 'Vyplňte jméno i heslo.')

      this.loginBusy = true
      try {
        const r = await this.post(passwordGrant(pending.u, pending.p))
        const auth = r.status === 200 ? parseToken(r.body, Date.now()) : null
        if (!auth) return this.setStatus(false, r.status === 200 ? 'Neočekávaná odpověď serveru.' : tokenError(r.status, r.body))

        this.settings.setItem(K_USERNAME, pending.u)
        this.settings.setItem(K_AUTH, JSON.stringify(auth))
        this.settings.removeItem(K_PROFILE)
        this.settings.removeItem(K_STUDENT)
        await this.loadProfile()
        this.setStatus(true, 'Přihlášeno. Otevřete aplikaci na hodinkách.')
      } catch (e) {
        this.setStatus(false, (e && e.message) || 'Přihlášení selhalo.')
      } finally {
        this.loginBusy = false
      }
    },

    // ---------- tokens ----------

    logout(message) {
      this.settings.removeItem(K_AUTH)
      this.setStatus(false, message)
      throw flagged(message, 'auth')
    },

    async accessToken(force) {
      const auth = readJson(this.settings, K_AUTH)
      if (!auth || !auth.a) throw flagged('Přihlaste se v nastavení aplikace v telefonu (Zepp).', 'auth')
      if (!force && tokenFresh(auth, Date.now(), 60000)) return auth.a
      if (!auth.r) this.logout('Přihlášení vypršelo. Přihlaste se znovu v telefonu.')

      const r = await this.post(refreshGrant(auth.r))
      const next = r.status === 200 ? parseToken(r.body, Date.now(), auth) : null
      if (next) {
        this.settings.setItem(K_AUTH, JSON.stringify(next))
        return next.a
      }
      if (r.status === 400 || r.status === 401) this.logout('Přihlášení vypršelo. Přihlaste se znovu v telefonu.')
      throw new Error(`Obnovení přihlášení selhalo (HTTP ${r.status}).`)
    },

    // GET with bearer token; one forced refresh on 401.
    async apiGet(url) {
      let token = await this.accessToken(false)
      for (let attempt = 0; attempt < 2; attempt++) {
        const resp = await this.send({
          url,
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 20000,
        })
        if (resp.status === 401 && attempt === 0) {
          token = await this.accessToken(true)
          continue
        }
        if (resp.status === 401) this.logout('Přihlášení vypršelo. Přihlaste se znovu v telefonu.')
        if (resp.status === 403) throw new Error('Škola OnLine odepřela přístup k rozvrhu (403).')
        if (resp.status < 200 || resp.status >= 300) throw new Error(`Server Škola OnLine vrátil chybu (HTTP ${resp.status}).`)
        const body = parseBody(resp.body)
        if (!body || typeof body !== 'object') throw new Error('Neočekávaná odpověď serveru.')
        return body
      }
    },

    async loadProfile() {
      const profile = studentsFromUser(await this.apiGet(USER_URL))
      this.settings.setItem(K_PROFILE, JSON.stringify(profile))
      const current = this.settings.getItem(K_STUDENT)
      if (!profile.students.some((s) => s.id === current)) {
        if (profile.students[0]) this.settings.setItem(K_STUDENT, profile.students[0].id)
        else this.settings.removeItem(K_STUDENT)
      }
      return profile
    },

    // ---------- timetable ----------

    async getTimetable() {
      try {
        let profile = readJson(this.settings, K_PROFILE)
        if (!profile || !profile.students || !profile.students.length) profile = await this.loadProfile()
        const studentId = this.settings.getItem(K_STUDENT)
        const student = profile.students.find((s) => s.id === studentId)
        if (!student) return { ok: false, error: 'student', message: 'K účtu není přiřazen žádný žák.' }

        const payload = await this.apiGet(timetableUrl(student.id, fetchRange(new Date())))
        const tt = compactTimetable(payload)
        this.setStatus(true, 'Rozvrh načten.')
        return { ok: true, v: 1, who: student.name, days: tt.days, fetchedAt: Date.now() }
      } catch (e) {
        const auth = !!(e && e.auth)
        const net = !!(e && e.net)
        const text = (e && e.message) || 'Neznámá chyba.'
        if (!auth) this.setStatus(false, text)
        return { ok: false, error: auth ? 'auth' : net ? 'network' : 'http', message: text }
      }
    },
  }),
)
