import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMeshMatrix, shortLabel } from './meshMatrix.js'

const topology = {
  nodes: [
    { self: { peer_id: 'B', name: 'node-b' }, peers: [{ peer_id: 'A', connected: true }, { peer_id: 'C', connected: true }] },
    { self: { peer_id: 'A' }, peers: [{ peer_id: 'B', connected: true }, { peer_id: 'C', connected: false }, { peer_id: 'X', connected: true }] },
    { self: { peer_id: 'C' }, peers: [] },
  ],
  unreachable: [{ peer_id: 'F', reason: 'dial_failed' }],
}

test('matrix puts the local node first and uses known names', () => {
  const m = buildMeshMatrix(topology, { knownNames: { A: 'me', B: 'schmidtiest', F: 'feli' }, localPeerId: 'A' })
  assert.deepEqual(m.nodes.map(n => n.name), ['me', '…C', 'schmidtiest', 'feli'])
  const [a, c, b, f] = m.nodes
  assert.equal(m.cell(a, a), 'self')
  assert.equal(m.cell(a, b), 'link')
  assert.equal(m.cell(a, c), 'none')
  assert.equal(m.cell(b, c), 'one-way')
  assert.equal(m.cell(f, a), 'unknown')
  assert.equal(f.reason, 'dial failed')
})

test('summaries count links either side reports and list who is missing', () => {
  const m = buildMeshMatrix(topology, { knownNames: { A: 'me', B: 'b', C: 'c', F: 'feli' }, localPeerId: 'A' })
  const byName = Object.fromEntries(m.summaries.map(s => [s.name, s]))
  assert.equal(byName.me.count, 1)
  assert.deepEqual(byName.me.missing, ['c'])
  assert.equal(byName.me.total, 2)
  assert.deepEqual(m.offline, ['feli'])
  assert.equal(byName.c.count, 1)
  assert.equal(byName.feli.count, 0)
  assert.equal(m.linkedPairs, 2)
  assert.equal(m.pairs, 3)
})

test('tolerates a missing crawl and trims long labels', () => {
  assert.equal(buildMeshMatrix(null).nodes.length, 0)
  assert.equal(shortLabel('cassie (haatz.quilibrium.com)'), 'cassie')
})
