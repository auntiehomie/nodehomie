import test from 'node:test'
import assert from 'node:assert/strict'
import { consensusId, meshReachable } from './validatorRoster.js'

const key = '0149adb8c10672b17a86fb0b9247433d12b7e22c1b888499d3be5cde5171c463'

test('meshReachable collects validators connected to crawled neighbours', () => {
  const topology = {
    nodes: [
      { self: { peer_id: 'me' }, peers: [{ peer_id: 'mine-only', connected: true }] },
      { self: { peer_id: 'neighbour' }, peers: [
        { peer_id: 'cassie', connected: true },
        { peer_id: 'stale', connected: false },
        { peer_id: 'keyed', connected: true, consensus_public_key: key },
      ] },
    ],
  }
  const ids = meshReachable(topology, 'me')
  assert.ok(ids.has('cassie'))
  assert.ok(ids.has(consensusId(key)))
  assert.ok(!ids.has('stale'))
  assert.ok(!ids.has('mine-only'))
})

test('meshReachable tolerates a missing crawl', () => {
  assert.equal(meshReachable(null, 'me').size, 0)
})
