// Settings page in the Zepp phone app (Profil > hodinky > Nastavení aplikací > SkolaOnHodinky).
//
// The password is written once to the `login` key. The side service swaps it
// for OAuth tokens and deletes it immediately; it is never shown again.
// Writes to settingsStorage re-render this page, so status updates live.

const BLUE = '#2f6fde'
const INK = '#1f1e1d'
const MUTED = '#6b6a68'
const LINE = '#e3e1dc'
const RED = '#c2410c'
const GREEN = '#15803d'

function readJson(storage, key) {
  try {
    const v = storage.getItem(key)
    return v ? JSON.parse(v) : null
  } catch (e) {
    return null
  }
}

function card(children, extra) {
  return View(
    {
      style: {
        background: '#ffffff',
        border: `1px solid ${LINE}`,
        borderRadius: '12px',
        padding: '16px',
        margin: '0 16px 16px',
        ...extra,
      },
    },
    children.filter(Boolean),
  )
}

function h(text) {
  return Text({ style: { fontSize: '15px', fontWeight: 'bold', color: INK } }, [text])
}

function p(text, style) {
  return Text({ paragraph: true, style: { fontSize: '14px', lineHeight: '20px', color: MUTED, ...style } }, [text])
}

function input(label, placeholder, onChange) {
  return View({ style: { marginTop: '12px' } }, [
    TextInput({
      label,
      placeholder,
      value: '',
      maxLength: 200,
      labelStyle: { fontSize: '15px', color: BLUE },
      subStyle: { border: `1px dashed ${BLUE}`, borderRadius: '8px', padding: '14px', textAlign: 'center' },
      onChange,
    }),
  ])
}

function button(label, onClick, primary) {
  return View({ style: { marginTop: '12px' } }, [
    Button({
      label,
      style: {
        fontSize: '14px',
        borderRadius: '8px',
        color: primary ? '#ffffff' : INK,
        background: primary ? BLUE : '#f1efea',
      },
      onClick,
    }),
  ])
}

AppSettingsPage({
  build({ settingsStorage: storage }) {
    const username = storage.getItem('username') || ''
    const auth = readJson(storage, 'auth')
    const profile = readJson(storage, 'profile')
    const student = storage.getItem('student') || ''
    const status = readJson(storage, 'status')
    const pending = !!storage.getItem('login')
    const loggedIn = !!(auth && auth.a)

    const setStatus = (ok, text) => storage.setItem('status', JSON.stringify({ ok, text, time: '' }))

    const account = loggedIn
      ? card(
          [
            h('Přihlášeno'),
            p(`${(profile && profile.name) || username}${username ? ' · ' + username : ''}`, { marginTop: '4px', color: INK }),
            p('Uložen je jen přístupový token, heslo ne.', { marginTop: '4px', fontSize: '12px' }),
            button('Odhlásit', () => {
              storage.removeItem('auth')
              storage.removeItem('profile')
              storage.removeItem('student')
              setStatus(true, 'Odhlášeno.')
            }),
          ],
          { borderLeft: `4px solid ${GREEN}` },
        )
      : card([
          h('Přihlášení do Škola OnLine'),
          p('Stejné jméno a heslo jako na skolaonline.cz. Heslo se použije jen jednou k získání tokenu a hned se smaže.', {
            marginTop: '4px',
          }),
          username ? p(`Uživatel: ${username}`, { marginTop: '8px', color: INK }) : null,
          input(username ? 'Změnit uživatelské jméno' : '1. Uživatelské jméno', 'jmeno.prijmeni', (val) => {
            const u = String(val || '').trim()
            if (u) storage.setItem('username', u)
          }),
          input('2. Heslo (přihlásí se hned)', 'heslo', (val) => {
            const pw = String(val || '')
            if (!pw) return
            const u = storage.getItem('username')
            if (!u) return setStatus(false, 'Nejdřív vyplňte uživatelské jméno.')
            storage.setItem('login', JSON.stringify({ u, p: pw }))
          }),
          pending ? p('Přihlašuji… Pokud se nic neděje, otevřete aplikaci na hodinkách.', { marginTop: '8px', color: BLUE }) : null,
        ])

    const students = profile && profile.students ? profile.students : []
    const picker =
      loggedIn && students.length > 1
        ? card([
            h('Čí rozvrh zobrazit'),
            ...students.map((s) =>
              s.id === student
                ? p(`✓ ${s.name}`, { marginTop: '12px', color: INK, fontWeight: 'bold' })
                : button(s.name, () => storage.setItem('student', s.id)),
            ),
          ])
        : null

    const statusCard = status
      ? card([
          h('Stav'),
          p(status.text, { marginTop: '4px', color: status.ok ? GREEN : RED }),
          status.time ? p(status.time, { fontSize: '12px' }) : null,
        ])
      : null

    return View({ style: { background: '#f7f6f3', minHeight: '100vh', paddingTop: '16px' } }, [
      View({ style: { margin: '0 16px 16px' } }, [
        Text({ style: { fontSize: '22px', fontWeight: 'bold', color: INK } }, ['SkolaOnHodinky']),
        p('Rozvrh ze Škola OnLine na hodinkách, včetně suplování a zrušených hodin.', { marginTop: '4px' }),
      ]),
      account,
      picker,
      statusCard,
      p('Neoficiální aplikace. Komunikuje jen se serverem aplikace.skolaonline.cz.', {
        margin: '0 16px 24px',
        fontSize: '12px',
        textAlign: 'center',
      }),
    ].filter(Boolean))
  },
})
