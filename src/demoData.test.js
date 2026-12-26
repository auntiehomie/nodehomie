import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateStorageRunway, summarizeShards } from './health.js'
import { DEMO_SCENARIOS, demoHostHealth, demoStorageSamples } from './demoData.js'

test('demo scenarios show a healthy node and one that is catching up', () => {
  const { healthy, catchingUp } = DEMO_SCENARIOS
  assert.deepEqual(summarizeShards(healthy.shardInfos, healthy.trends).map(s => s.status), ['synced', 'synced'])
  assert.deepEqual(summarizeShards(catchingUp.shardInfos, catchingUp.trends).map(s => s.label), ['synced', 'catching up'])
})

test('demo storage outlook warns only when the disk is filling up', () => {
  const runway = name => calculateStorageRunway(
    demoStorageSamples(Date.now()), demoHostHealth(DEMO_SCENARIOS[name]).disks[0].free_bytes).daysRemaining
  assert.ok(runway('healthy') > 200)
  assert.ok(runway('catchingUp') < 30)
})
