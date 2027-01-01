import test from 'node:test'
import assert from 'node:assert/strict'
import { causeSummary, causeText, checkerStopped, resultText } from './apiChecks.js'

test('summarizes causes, most common first, and keeps unknown ones', () => {
  assert.equal(causeSummary({ NODE: 1, FUNNEL: 4, NEW: 2 }), 'Funnel ×4, NEW ×2, node ×1')
  assert.equal(causeText('NEW'), 'NEW')
})

test('lists only the probes that were recorded', () => {
  assert.equal(resultText({ node: '200', public: '502', notif_node: 'timeout' }),
    'node: ok · public: 502 · notifications on node: timeout')
})

test('notices when the checker stopped', () => {
  const now = Date.parse('2027-01-01T12:00:00Z')
  assert.equal(checkerStopped({ latest_sample: '2027-01-01T11:59:00+00:00' }, now), false)
  assert.equal(checkerStopped({ latest_sample: '2027-01-01T11:00:00+00:00' }, now), true)
  assert.equal(checkerStopped(null, now), false)
})
