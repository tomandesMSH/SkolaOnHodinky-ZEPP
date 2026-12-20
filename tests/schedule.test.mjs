import { test } from 'node:test'
import assert from 'node:assert/strict'
import { snapshot, durText, dayLabel, hm, changesText, minsUntil, at, updatedText, KIND_CANCEL, KIND_SUBST } from '../shared/schedule.js'

const L = (s, e, n, k = 0) => ({ s, e, n, a: '', r: '', t: '', k })
const DATA = {
  days: [
    { d: '2026-12-21', l: [L('08:00', '08:45', 'Čj'), L('08:55', '09:40', 'M', KIND_SUBST), L('10:00', '10:45', 'Tv', KIND_CANCEL), L('11:00', '11:45', 'Aj')] },
    { d: '2026-12-22', l: [L('08:00', '08:45', 'Fy')] },
  ],
}
const mon = (h, m) => new Date(2026, 11, 21, h, m)

test('during a lesson: current and next', () => {
  const s = snapshot(DATA, mon(8, 10))
  assert.equal(s.current.n, 'Čj')
  assert.equal(s.next.n, 'M')
  assert.equal(s.nextKey, '2026-12-21')
  assert.equal(s.today.length, 4)
})

test('cancelled lessons are skipped for next', () => {
  const s = snapshot(DATA, mon(9, 50))
  assert.equal(s.current, null)
  assert.equal(s.next.n, 'Aj')
})

test('after school the next lesson is tomorrow', () => {
  const s = snapshot(DATA, mon(15, 0))
  assert.equal(s.current, null)
  assert.equal(s.next.n, 'Fy')
  assert.equal(s.nextKey, '2026-12-22')
})

test('before data range / weekend with nothing', () => {
  const s = snapshot(DATA, new Date(2026, 11, 23, 8))
  assert.equal(s.today.length, 0)
  assert.equal(s.next, null)
  assert.equal(snapshot(null, mon(8, 0)).next, null)
})

test('lesson boundaries', () => {
  assert.equal(snapshot(DATA, mon(8, 0)).current.n, 'Čj')
  assert.equal(snapshot(DATA, mon(8, 45)).current, null)
  assert.equal(minsUntil(at('2026-12-21', '08:55'), new Date(2026, 11, 21, 8, 45, 30)), 10)
})

test('Czech labels', () => {
  assert.equal(durText(0), 'teď')
  assert.equal(durText(7), '7 min')
  assert.equal(durText(80), '1 h 20 min')
  assert.equal(durText(120), '2 h')
  assert.equal(dayLabel('2026-12-21', mon(8, 0)), 'Dnes')
  assert.equal(dayLabel('2026-12-22', mon(8, 0)), 'Zítra')
  assert.equal(dayLabel('2026-12-28', mon(8, 0)), 'po 28. 12.')
  assert.equal(hm('08:05'), '8:05')
  assert.equal(hm('12:05'), '12:05')
  assert.equal(changesText(1), '1 změna')
  assert.equal(changesText(3), '3 změny')
  assert.equal(changesText(5), '5 změn')
  assert.equal(updatedText(mon(8, 0).getTime(), mon(8, 0)), 'Aktualizováno teď')
  assert.equal(updatedText(mon(8, 0).getTime(), mon(8, 12)), 'Aktualizováno před 12 min')
  assert.equal(updatedText(mon(8, 5).getTime(), mon(10, 0)), 'Aktualizováno 8:05')
})
