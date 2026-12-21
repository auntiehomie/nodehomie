import test from 'node:test'
import assert from 'node:assert/strict'
import { projectRecovery, recentBadDays, windowPercent } from './terminusUptime.js'

// homiehouse on the Terminus page, 21 Dec 2026 11:14 UTC.
const days = [
  { date: '2026-12-14', pct: 100, checks: 1440 },
  { date: '2026-12-15', pct: 29.1, checks: 1440 },
  { date: '2026-12-16', pct: 0, checks: 1440 },
  { date: '2026-12-17', pct: 0, checks: 1440 },
  { date: '2026-12-18', pct: 0, checks: 1440 },
  { date: '2026-12-19', pct: 0, checks: 1440 },
  { date: '2026-12-20', pct: 87.7, checks: 1440 },
  { date: '2026-12-21', pct: 100, checks: 675 },
]
const now = Date.parse('2026-12-21T11:14:31Z')

test('scores today plus the six days before, like Terminus', () => {
  assert.equal(windowPercent(days).toFixed(1), '25.3')
})

test('projects when the score crosses the target if every check passes', () => {
  const result = projectRecovery(days, 98, now)
  assert.equal(result.met, false)
  // Dec 20's 87.7% is still in the window on Dec 26; it takes ~3.5 h of that day.
  assert.equal(new Date(result.at).toISOString().slice(0, 13), '2026-12-26T03')
  assert.deepEqual(projectRecovery(days, 20, now), { met: true, at: now })
})

test('gives no estimate when the newest day is not today', () => {
  assert.equal(projectRecovery(days, 98, Date.parse('2026-12-23T00:00:00Z')), null)
})

test('lists recent bad days newest first', () => {
  assert.deepEqual(recentBadDays(days, 2).map(d => d.date), ['2026-12-20', '2026-12-19'])
})
