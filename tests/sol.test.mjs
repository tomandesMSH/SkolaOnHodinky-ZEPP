import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  TOKEN_URL,
  TIMETABLE_URL,
  passwordGrant,
  refreshGrant,
  parseToken,
  tokenFresh,
  studentsFromUser,
  fetchRange,
  timetableUrl,
  stripTitles,
  compactTimetable,
  tokenError,
  KIND_NORMAL,
  KIND_SUBST,
  KIND_CANCEL,
  KIND_EVENT,
} from '../shared/sol.js'

// Shape of one /v1/timeTable schedule entry as the server returns it (names invented).
function hour(id, date, begin, end, subject, opts = {}) {
  return {
    scheduledHourId: id,
    beginTime: `${date}T${begin}:00`,
    endTime: `${date}T${end}:00`,
    hourType: { id: opts.type || 'ROZVRH', description: opts.typeDesc || 'Rozvrh' },
    hourKind: opts.kind ? { id: opts.kind[0], name: opts.kind[1], description: opts.kind[2] } : { id: '', name: '', description: '' },
    subject: subject ? { id: 'S1', abbrev: subject[0], name: subject[1], kind: 'p' } : null,
    rooms: [{ id: 'R1', abbrev: opts.room || '306', name: opts.roomName || 'Učebna 306' }],
    teachers: [{ id: 'T1', abbrev: 'Nvk', displayName: opts.teacher || 'Mgr. Jana Nováková' }],
    detailHours: [{ id: 'H1', name: opts.caption || '1.', order: 1 }],
    title: opts.title || null,
    description: opts.description || null,
  }
}

test('endpoints are the Škola OnLine API', () => {
  assert.equal(TOKEN_URL, 'https://aplikace.skolaonline.cz/solapi/api/connect/token')
  assert.equal(TIMETABLE_URL, 'https://aplikace.skolaonline.cz/solapi/api/v1/timeTable')
})

test('grant bodies are form-encoded', () => {
  assert.equal(
    passwordGrant('jan.novak', 'p&ss wörd'),
    'grant_type=password&client_id=test_client&scope=openid%20offline_access%20profile%20sol_api&username=jan.novak&password=p%26ss%20w%C3%B6rd',
  )
  assert.equal(refreshGrant('abc/+='), 'grant_type=refresh_token&client_id=test_client&refresh_token=abc%2F%2B%3D')
})

test('parseToken keeps the previous refresh token and computes expiry', () => {
  assert.equal(parseToken({}, 0), null)
  assert.deepEqual(parseToken({ access_token: 'A', refresh_token: 'R', expires_in: 3600 }, 1000), { a: 'A', r: 'R', exp: 3601000 })
  assert.deepEqual(parseToken({ access_token: 'B', expires_in: 60 }, 0, { r: 'OLD' }), { a: 'B', r: 'OLD', exp: 60000 })
  assert.equal(tokenFresh({ a: 'A', exp: 100000 }, 0), true)
  assert.equal(tokenFresh({ a: 'A', exp: 100000 }, 50000), false)
  assert.equal(tokenFresh(null, 0), false)
})

test('student account', () => {
  const u = { personID: 'C111', fullName: 'Matěj Novák', userType: 'student', class: { abbrev: 'VII.C' } }
  assert.deepEqual(studentsFromUser(u), { name: 'Matěj Novák', students: [{ id: 'C111', name: 'Matěj Novák (VII.C)' }] })
})

test('parent account lists children, never the parent id', () => {
  const u = {
    personID: 'C2940066',
    fullName: 'Jan Novák',
    userType: 'parent',
    children: [
      { id: 'C3203407', displayName: 'Matěj Novák', className: 'VII.C' },
      { id: 'C999', firstName: 'Anna', lastName: 'Nováková' },
    ],
  }
  const r = studentsFromUser(u)
  assert.deepEqual(r.students, [
    { id: 'C3203407', name: 'Matěj Novák (VII.C)' },
    { id: 'C999', name: 'Anna Nováková' },
  ])
})

test('fetch range is Monday this week to Sunday next week', () => {
  assert.deepEqual(fetchRange(new Date(2026, 11, 20, 10)), { from: '2026-12-14', to: '2026-12-27' }) // Sunday
  assert.deepEqual(fetchRange(new Date(2026, 11, 21, 7)), { from: '2026-12-21', to: '2027-01-03' }) // Monday
  assert.equal(
    timetableUrl('C111', { from: '2026-12-21', to: '2027-01-03' }),
    TIMETABLE_URL + '?StudentId=C111&DateFrom=2026-12-21T00%3A00%3A00&DateTo=2027-01-03T23%3A59%3A59',
  )
})

test('titles are stripped from teacher names', () => {
  assert.equal(stripTitles('Mgr. Jana Nováková'), 'Jana Nováková')
  assert.equal(stripTitles('Ing. Mgr. Petr Svoboda, Ph.D.'), 'Petr Svoboda')
  assert.equal(stripTitles('PaedDr. Eva Malá'), 'Eva Malá')
})

const D1 = '2026-12-21'
const D2 = '2026-12-22'
const PAYLOAD = {
  days: [
    {
      date: D2 + 'T00:00:00',
      schedules: [
        // Original lesson that is substituted, and the substitute at the same time.
        hour('C1', D2, '11:50', '12:35', ['Nj', 'Německý jazyk'], { type: 'SUPLOVANA', typeDesc: 'Suplovaná', teacher: 'Mgr. Adéla Dohnalová', caption: '5.' }),
        hour('C2', D2, '11:50', '12:35', ['Nj', 'Německý jazyk'], {
          type: 'SUPLOVANI',
          typeDesc: 'Suplování',
          kind: ['SUPLOVANI', 'Suplování', 'Suplování předmětu'],
          teacher: 'Mgr. Marta Chludilová',
          caption: '5.',
        }),
        // Substituted with nothing in its place: the lesson is off.
        hour('C3', D2, '12:45', '13:30', ['Tv', 'Tělesná výchova'], { type: 'SUPLOVANA', typeDesc: 'Suplovaná', caption: '6.' }),
      ],
    },
    {
      date: D1 + 'T00:00:00',
      schedules: [
        hour('C5', D1, '08:55', '09:40', ['M', 'Matematika'], { caption: '2.' }),
        hour('C4', D1, '08:00', '08:45', ['Č', 'Český jazyk a literatura'], { caption: '1.' }),
        hour('C6', D1, '10:00', '13:30', null, { type: 'SKOLNI_AKCE', typeDesc: 'Školní akce', title: 'Vánoční besídka', description: 'V tělocvičně' }),
        hour('C7', D1, '14:00', '14:45', ['Hv', 'Hudební výchova'], { kind: ['X', 'Odpadá', 'Hodina odpadá'] }),
        { beginTime: null, subject: { name: 'Bez času' } },
        'garbage',
      ],
    },
    { date: null, schedules: [] },
  ],
}

test('compactTimetable sorts days and lessons', () => {
  const out = compactTimetable(PAYLOAD)
  assert.deepEqual(out.days.map((d) => d.d), [D1, D2])
  assert.deepEqual(out.days[0].l.map((l) => l.s), ['08:00', '08:55', '10:00', '14:00'])
  const cz = out.days[0].l[0]
  assert.deepEqual(cz, { s: '08:00', e: '08:45', n: 'Český jazyk a literatura', a: 'Č', r: '306', t: 'Jana Nováková', k: KIND_NORMAL, R: 'Učebna 306', c: '1.' })
})

test('school event uses its title', () => {
  const ev = compactTimetable(PAYLOAD).days[0].l[2]
  assert.equal(ev.k, KIND_EVENT)
  assert.equal(ev.n, 'Vánoční besídka')
  assert.equal(ev.d, 'V tělocvičně')
})

test('cancel keywords mark a lesson as off', () => {
  const hv = compactTimetable(PAYLOAD).days[0].l[3]
  assert.equal(hv.k, KIND_CANCEL)
  assert.equal(hv.x, 'Hodina odpadá')
})

test('substitute replaces the original and remembers it', () => {
  const d2 = compactTimetable(PAYLOAD).days[1].l
  assert.equal(d2.length, 2)
  assert.equal(d2[0].k, KIND_SUBST)
  assert.equal(d2[0].t, 'Marta Chludilová')
  assert.equal(d2[0].x, 'Suplování předmětu')
  assert.equal(d2[0].o, 'Německý jazyk · Adéla Dohnalová')
  assert.equal(d2[1].k, KIND_CANCEL)
  assert.equal(d2[1].n, 'Tělesná výchova')
})

test('compactTimetable tolerates junk', () => {
  assert.deepEqual(compactTimetable(null), { days: [] })
  assert.deepEqual(compactTimetable({ days: 'x' }), { days: [] })
})

test('token errors are readable', () => {
  assert.equal(tokenError(400, { error: 'invalid_grant' }), 'Špatné jméno nebo heslo.')
  assert.equal(tokenError(500, null), 'Server Škola OnLine vrátil chybu (HTTP 500).')
})
