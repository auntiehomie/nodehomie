import test from 'node:test'
import assert from 'node:assert/strict'
import { activityRows, logSummary, peerReport, reasonSummary } from './peerActivity.js'

const report = {
  peers: [
    { peer_id: 'v1', joins: 1, drops: 0, reasons: {}, connected: true, events: [] },
    { peer_id: 'v2', joins: 3, drops: 3, reasons: { denied: 2 }, connected: false, uptime_percent: 40,
      events: [{ time: 't', label: 'Left peer list', detail: null }] },
    { peer_id: 'x', joins: 9, drops: 9, reasons: {}, connected: true, events: [] },
  ],
}

test('validators only by default, most trouble first', () => {
  const rows = activityRows(report, { names: { v1: 'a', v2: 'b' } })
  assert.deepEqual(rows.map(r => r.peer_id), ['v2', 'v1'])
})

test('all peers keeps validators on top and uses mesh roles', () => {
  const meshPeers = new Map([['x', { node_type: 'non-val' }]])
  const rows = activityRows(report, { names: { v1: 'a' }, expected: new Set(['v2']), meshPeers, validatorsOnly: false })
  assert.deepEqual(rows.map(r => [r.peer_id, r.validator]), [['v2', true], ['v1', true], ['x', false]])
})

test('summaries', () => {
  assert.equal(logSummary({ log_closed: 2, dial_failed: 1, log_connected: 4 }), '2 closed · 1 dial failed')
  assert.equal(reasonSummary({ timeout: 1, denied: 3 }), 'denied ×3, timeout ×1')
  const text = peerReport({ ...report.peers[1], name: 'b' }, 24)
  assert.match(text, /^b \(v2\) · last 24h · not connected · 3 joins · 3 drops · 40% in peer list\nt · Left peer list$/)
})
